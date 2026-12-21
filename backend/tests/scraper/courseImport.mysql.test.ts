import assert from "node:assert/strict";
import test from "node:test";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { parse } from "dotenv";
import mysql, { type RowDataPacket } from "mysql2/promise";
import { ewantItem, ewantSnapshotFixture, snapshotFixture } from "./fixtures";
import { parseSnapshot } from "../../scraper/courseSnapshot";

const envFile = process.env.SCRAPER_TEST_ENV_FILE;
test("隔離 MySQL：預覽不寫入、整批回滾、沿用舊課保留統計、無關舊課不變、重跑不變", {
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
    const insertOld = "INSERT INTO Courses (course_name, department, instructor, credit_hours, semester, cour_no, course_dep_code, interests_count, view_count, review_count, dcard_related_post_count) VALUES (?, ?, ?, 3, '114-2', ?, ?, ?, ?, ?, ?)";
    // 同系所、課名、教師的舊課應被沿用；不同課名的舊課必須完全不變。
    const [carriedRow] = await connection.execute<mysql.ResultSetHeader>(insertOld, [course.course_name, course.department, course.instructor, "099999", course.course_dep_code, 9, 8, 7, 6]);
    await connection.execute(insertOld, ["無關舊課", course.department, course.instructor, "099998", course.course_dep_code, 1, 2, 3, 4]);
    const before = await dump();
    const preview = run();
    assert.equal(preview.result.status, 0, preview.result.stderr);
    assert.equal(await dump(), before);
    const previewReport = JSON.parse(await readFile(preview.report, "utf8"));
    assert.deepEqual([previewReport.create, previewReport.carry], [1, 1]);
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
    const [carried] = await connection.query<RowDataPacket[]>("SELECT semester, cour_no, interests_count, view_count, review_count, dcard_related_post_count FROM Courses WHERE id = ?", [carriedRow.insertId]);
    assert.deepEqual(Object.values(carried[0]), ["115-2", course.cour_no, 9, 8, 7, 6]);
    const repeat = run(true);
    assert.equal(repeat.result.status, 0, repeat.result.stderr);
    assert.equal(await dump(), after);
    const repeatReport = JSON.parse(await readFile(repeat.report, "utf8"));
    assert.deepEqual([repeatReport.create, repeatReport.update, repeatReport.unchanged, repeatReport.scheduleRepairs], [0, 0, 2, 0]);

    await connection.query("UPDATE Courses SET course_room = 'old', interests_count=11, view_count=12, review_count=13, dcard_related_post_count=14 WHERE semester='115-2'");
    assert.equal(run(true).result.status, 0);
    const [rows] = await connection.query<RowDataPacket[]>("SELECT course_room, interests_count, view_count, review_count, dcard_related_post_count FROM Courses WHERE semester='115-2'");
    assert.ok(rows.every(row => row.course_room === "A101" && row.interests_count === 11 && row.view_count === 12 && row.review_count === 13 && row.dcard_related_post_count === 14));
    const [old] = await connection.query<RowDataPacket[]>("SELECT course_name, interests_count, view_count, review_count, dcard_related_post_count FROM Courses WHERE semester='114-2'");
    assert.deepEqual(old.map(row => Object.values(row)), [["無關舊課", 1, 2, 3, 4]]);
  } finally {
    const [constraints] = await connection.query<RowDataPacket[]>("SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND CONSTRAINT_NAME='scraper_test_failure'");
    if (constraints.length) await connection.query("ALTER TABLE Courses DROP CHECK scraper_test_failure");
    await connection.end();
    await rm(directory, { recursive: true, force: true });
  }
});

test("隔離 MySQL：EWANT 預覽不寫入、沿用舊課保留統計、同學期 eCourse 課不變，之後 eCourse 重新匯入不受影響", {
  skip: envFile ? false : "需明確提供 SCRAPER_TEST_ENV_FILE，且 DB_NAME 以 _scraper_test 結尾，預設不連資料庫",
}, async () => {
  const env = parse(await readFile(envFile!));
  assert.ok(["127.0.0.1", "localhost"].includes(env.DB_HOST));
  assert.match(env.DB_NAME, /_scraper_test$/);
  const connection = await mysql.createConnection({ host: env.DB_HOST, port: Number(env.DB_PORT), user: env.DB_USERNAME, password: env.DB_PASSWORD, database: env.DB_NAME });
  const directory = await mkdtemp(join(tmpdir(), "tainan-ewant-import-test-"));
  const ewantPath = join(directory, "ewant.json");
  const ecoursePath = join(directory, "ecourse.json");
  await writeFile(ewantPath, JSON.stringify(ewantSnapshotFixture([ewantItem("沿用課"), ewantItem("新課")])));
  await writeFile(ecoursePath, JSON.stringify(snapshotFixture(["100001"])));
  let step = 0;
  const run = (snapshotPath: string, apply: boolean, source: string[]) => {
    const report = join(directory, `report-${step++}.json`);
    const result = spawnSync(process.execPath, ["--import", "tsx", "scraper/importCourseSnapshot.ts", "--snapshot", snapshotPath,
      "--semester", "115-2", "--env-file", envFile!, "--target", "local", "--expect-database", env.DB_NAME,
      "--report", report, ...source, ...(apply ? ["--apply"] : [])], {
      cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8", timeout: 30_000,
    });
    return { result, report: () => readFile(report, "utf8").then(text => JSON.parse(text)) };
  };
  const ewant = (apply = false) => run(ewantPath, apply, ["--source", "ewant"]);
  const dump = async () => {
    const [courses] = await connection.query("SELECT * FROM Courses ORDER BY id");
    const [schedules] = await connection.query("SELECT * FROM CourseSchedules ORDER BY id");
    return JSON.stringify({ courses, schedules });
  };
  try {
    await connection.query("DELETE FROM CourseSchedules");
    await connection.query("DELETE FROM Courses");
    // 先匯入同學期 eCourse 課，確認 EWANT 匯入不會動到它。
    assert.equal(run(ecoursePath, true, []).result.status, 0);
    const [[ecourse]] = await connection.query<RowDataPacket[]>("SELECT * FROM Courses");
    const insertEwant = "INSERT INTO Courses (course_name, department, academy, instructor, credit_hours, semester, course_room, course_type, interests_count, view_count, review_count, dcard_related_post_count) VALUES (?, '校外遠距(EWANT)', '其他', 'EWANT教師', 2, '115-1', '遠距', '選修', ?, ?, ?, ?)";
    const [carriedRow] = await connection.execute<mysql.ResultSetHeader>(insertEwant, ["沿用課", 9, 8, 7, 6]);
    await connection.execute(insertEwant, ["無關舊課", 1, 2, 3, 4]);
    const before = await dump();
    const preview = ewant();
    assert.equal(preview.result.status, 0, preview.result.stderr);
    assert.equal(await dump(), before);
    const previewReport = await preview.report();
    assert.deepEqual([previewReport.source, previewReport.create, previewReport.carry], ["ewant", 1, 1]);

    const first = ewant(true);
    assert.equal(first.result.status, 0, first.result.stderr);
    const [carried] = await connection.query<RowDataPacket[]>("SELECT semester, instructor, interests_count, view_count, review_count, dcard_related_post_count FROM Courses WHERE id = ?", [carriedRow.insertId]);
    assert.deepEqual(Object.values(carried[0]), ["115-2", "無教師", 9, 8, 7, 6]);
    const [old] = await connection.query<RowDataPacket[]>("SELECT course_name, semester, interests_count FROM Courses WHERE semester = '115-1'");
    assert.deepEqual(old.map(row => Object.values(row)), [["無關舊課", "115-1", 1]]);
    const [[ecourseAfter]] = await connection.query<RowDataPacket[]>("SELECT * FROM Courses WHERE id = ?", [ecourse.id]);
    assert.deepEqual(ecourseAfter, ecourse);

    const after = await dump();
    const repeat = ewant(true);
    assert.equal(repeat.result.status, 0, repeat.result.stderr);
    assert.equal(await dump(), after);
    const repeatReport = await repeat.report();
    assert.deepEqual([repeatReport.create, repeatReport.carry, repeatReport.update, repeatReport.unchanged], [0, 0, 0, 2]);

    // 同學期已有沒有開課代碼的 EWANT 課時，eCourse 重新匯入仍可執行且不改動 EWANT 課。
    const ecourseRepeat = run(ecoursePath, true, []);
    assert.equal(ecourseRepeat.result.status, 0, ecourseRepeat.result.stderr);
    assert.equal(await dump(), after);
  } finally {
    await connection.end();
    await rm(directory, { recursive: true, force: true });
  }
});
