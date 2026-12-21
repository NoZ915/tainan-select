import assert from "node:assert/strict";
import test from "node:test";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { parse } from "dotenv";
import mysql, { type RowDataPacket } from "mysql2/promise";
import { snapshotFixture } from "./fixtures";
import { parseSnapshot } from "../../scraper/courseSnapshot";

const envFile = process.env.SCRAPER_TEST_ENV_FILE;
test("隔離 MySQL：預覽不寫入、整批回滾、跨學期保留、重跑不變及更新保留統計", {
  skip: envFile ? false : "需明確提供 SCRAPER_TEST_ENV_FILE，且 DB_NAME 以 _scraper_test 結尾，預設不連資料庫",
}, async () => {
  const env = parse(await readFile(envFile!));
  assert.ok(["127.0.0.1", "localhost"].includes(env.DB_HOST));
  assert.match(env.DB_NAME, /_scraper_test$/);
  const connection = await mysql.createConnection({ host: env.DB_HOST, port: Number(env.DB_PORT), user: env.DB_USERNAME, password: env.DB_PASSWORD, database: env.DB_NAME });
  const directory = await mkdtemp(join(tmpdir(), "tainan-import-test-"));
  const snapshot = snapshotFixture(["100001", "100002"]);
  const snapshotPath = join(directory, "snapshot.json");
  await writeFile(snapshotPath, JSON.stringify(snapshot));
  let step = 0;
  const run = (apply = false, extra: string[] = []) => {
    const report = join(directory, `report-${step++}.json`);
    const result = spawnSync(process.execPath, ["--import", "tsx", "scraper/importCourseSnapshot.ts", "--snapshot", snapshotPath,
      "--semester", "115-2", "--env-file", envFile!, "--target", "local", "--expect-database", env.DB_NAME,
      "--report", report, ...(apply ? ["--apply"] : []), ...extra], {
      cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8", timeout: 30_000,
    });
    return { result, report };
  };
  const dump = async () => {
    const [courses] = await connection.query("SELECT * FROM Courses ORDER BY id");
    const [schedules] = await connection.query("SELECT * FROM CourseSchedules ORDER BY id");
    return JSON.stringify({ courses, schedules });
  };
  try {
    await connection.query("DELETE FROM CourseSchedules");
    await connection.query("DELETE FROM Courses");
    const course = parseSnapshot(snapshot, "115-2")[0].data;
    await connection.execute("INSERT INTO Courses (course_name, department, instructor, credit_hours, semester, cour_no, course_dep_code, interests_count, view_count, review_count, dcard_related_post_count) VALUES (?, ?, ?, 3, '114-2', ?, ?, 9, 8, 7, 6)",
      [course.course_name, course.department, course.instructor, course.cour_no, course.course_dep_code]);
    const before = await dump();
    const preview = run();
    assert.equal(preview.result.status, 0, preview.result.stderr);
    assert.equal(await dump(), before);
    assert.equal(JSON.parse(await readFile(preview.report, "utf8")).create, 2);
    assert.notEqual(run(false, ["--expect-database", "wrong"]).result.status, 0);
    assert.equal(await dump(), before);

    // 第二筆插入失敗時，第一筆也必須回滾。
    await connection.query("ALTER TABLE Courses ADD CONSTRAINT scraper_test_failure CHECK (NOT (semester = '115-2' AND cour_no = '100002'))");
    assert.notEqual(run(true).result.status, 0);
    assert.equal(await dump(), before);
    await connection.query("ALTER TABLE Courses DROP CHECK scraper_test_failure");
    const first = run(true);
    assert.equal(first.result.status, 0, first.result.stderr);
    const after = await dump();
    const repeat = run(true);
    assert.equal(repeat.result.status, 0, repeat.result.stderr);
    assert.equal(await dump(), after);
    const repeatReport = JSON.parse(await readFile(repeat.report, "utf8"));
    assert.deepEqual([repeatReport.create, repeatReport.update, repeatReport.unchanged, repeatReport.scheduleRepairs], [0, 0, 2, 0]);

    await connection.query("UPDATE Courses SET course_room = 'old', interests_count=11, view_count=12, review_count=13, dcard_related_post_count=14 WHERE semester='115-2'");
    assert.equal(run(true).result.status, 0);
    const [rows] = await connection.query<RowDataPacket[]>("SELECT course_room, interests_count, view_count, review_count, dcard_related_post_count FROM Courses WHERE semester='115-2'");
    assert.ok(rows.every(row => row.course_room === "A101" && row.interests_count === 11 && row.view_count === 12 && row.review_count === 13 && row.dcard_related_post_count === 14));
    const [old] = await connection.query<RowDataPacket[]>("SELECT interests_count, view_count, review_count, dcard_related_post_count FROM Courses WHERE semester='114-2'");
    assert.deepEqual(Object.values(old[0]), [9, 8, 7, 6]);
  } finally {
    const [constraints] = await connection.query<RowDataPacket[]>("SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND CONSTRAINT_NAME='scraper_test_failure'");
    if (constraints.length) await connection.query("ALTER TABLE Courses DROP CHECK scraper_test_failure");
    await connection.end();
    await rm(directory, { recursive: true, force: true });
  }
});
