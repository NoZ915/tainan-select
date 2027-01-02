import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { parse as parseEnv } from "dotenv";
import mysql, { type RowDataPacket } from "mysql2/promise";
import { parseSnapshot, type CourseSnapshot, type ParsedCourse } from "./courseSnapshot";
import { buildCourseImportPlan, fingerprint, type CourseImportPlanItem, type ImportCourse, type StoredCourse } from "./courseImportPlan";
import { buildEwantImportPlan, parseEwantSnapshot, type EwantSnapshot, type ParsedEwantCourse } from "./ewantSnapshot";
import { formatImportError } from "./importErrorMessage";
import { isEwantDepartment } from "../utils/courseSchedule";

const jsonFields = new Set(["grades", "graduate_levels"]);
const dbValue = (field: string, value: unknown): string | number | null => {
  if (value === null || value === undefined) return null;
  if (jsonFields.has(field)) return JSON.stringify(value);
  if (typeof value === "string" || typeof value === "number") return value;
  throw new Error(`不支援的欄位值：${field}`);
};
const summarize = (plan: CourseImportPlanItem[]) => ({
  create: plan.filter(item => item.action === "create").length,
  carry: plan.filter(item => item.action === "carry").length,
  update: plan.filter(item => item.action === "update").length,
  unchanged: plan.filter(item => item.action === "unchanged").length,
});

try {
  const { values } = parseArgs({ options: {
    snapshot: { type: "string" }, semester: { type: "string" }, "env-file": { type: "string" },
    target: { type: "string" }, "expect-database": { type: "string" },
    apply: { type: "boolean", default: false }, report: { type: "string" },
    source: { type: "string", default: "ecourse" },
  }, strict: true });
  if (!values.snapshot || !values.semester || !values["env-file"] || !values["expect-database"] || !values.report
    || !["local", "production"].includes(values.target ?? "") || !["ecourse", "ewant"].includes(values.source ?? "")) {
    throw new Error("必填：--snapshot 路徑 --semester 115-2 --env-file 連線檔 --target local|production --expect-database 資料庫名 --report 報告路徑；EWANT 快照另加 --source ewant；預設僅預覽，--apply 才寫入");
  }
  const ewant = values.source === "ewant";
  const bytes = await readFile(values.snapshot, "utf8");
  const snapshot = JSON.parse(bytes) as CourseSnapshot | EwantSnapshot;
  // 驗證所有原始資料後才建立資料庫連線。
  const courses: ImportCourse[] = ewant ? parseEwantSnapshot(snapshot as EwantSnapshot, values.semester) : parseSnapshot(snapshot as CourseSnapshot, values.semester);
  const buildPlan = (rows: StoredCourse[]): CourseImportPlanItem[] => ewant
    ? buildEwantImportPlan(courses as ParsedEwantCourse[], rows, values.semester!)
    : buildCourseImportPlan(courses as ParsedCourse[], rows, values.semester!);
  // 本次來源負責的課程：目標學期中屬於該來源者（EWANT 以系所區分）；同學期的另一來源也算範圍外。
  const ownsRow = (row: StoredCourse) => row.semester === values.semester && isEwantDepartment(String(row.department ?? "")) === ewant;
  const env = parseEnv(await readFile(values["env-file"]));
  for (const key of ["DB_HOST", "DB_PORT", "DB_USERNAME", "DB_PASSWORD", "DB_NAME"]) {
    // 本機 MySQL 允許空密碼；production 一律要求密碼。
    if (key === "DB_PASSWORD" && values.target === "local" && env[key] !== undefined) continue;
    if (!env[key]?.trim()) throw new Error(`指定連線檔缺少 ${key}，不套用其他 .env 或程序環境值`);
  }
  if (env.DB_NAME !== values["expect-database"]) throw new Error("連線檔 DB_NAME 與指定資料庫不符");
  if (values.target === "local" && !["127.0.0.1", "localhost", "::1"].includes(env.DB_HOST)) throw new Error("local 只允許 loopback DB");
  if (!/^\d+$/.test(env.DB_PORT) || Number(env.DB_PORT) < 1 || Number(env.DB_PORT) > 65535) throw new Error("DB_PORT 無效");
  const connection = await mysql.createConnection({ host: env.DB_HOST, port: Number(env.DB_PORT), user: env.DB_USERNAME,
    password: env.DB_PASSWORD, database: env.DB_NAME, connectTimeout: 5000 });
  let transaction = false;
  let locked = false;
  const lock = `course-import:${fingerprint(env.DB_NAME).slice(0, 40)}`;
  try {
    const [identity] = await connection.query<RowDataPacket[]>("SELECT DATABASE() AS db, @@lower_case_table_names AS lowerCase");
    // macOS 預設 lower_case_table_names=2，DATABASE() 會回傳小寫名稱；只有不分大小寫的伺服器才放寬比對。
    const sameDatabase = Number(identity[0].lowerCase) === 0
      ? identity[0].db === values["expect-database"]
      : String(identity[0].db).toLowerCase() === values["expect-database"]!.toLowerCase();
    if (!sameDatabase) throw new Error("實際連線資料庫不符");
    const [engineRows] = await connection.query<RowDataPacket[]>("SELECT TABLE_NAME, ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('Courses', 'CourseSchedules')");
    if (engineRows.length !== 2 || engineRows.some(row => row.ENGINE !== "InnoDB")) throw new Error("課程與時段表必須存在且使用 InnoDB 交易");
    const [lockRows] = await connection.query<RowDataPacket[]>("SELECT GET_LOCK(?, 0) AS acquired", [lock]);
    if (lockRows[0].acquired !== 1) throw new Error("同資料庫已有課程匯入執行中");
    locked = true;
    await connection.beginTransaction();
    transaction = true;
    const [rows] = await connection.query<RowDataPacket[]>("SELECT * FROM Courses ORDER BY id FOR UPDATE");
    const [schedules] = await connection.query<RowDataPacket[]>("SELECT * FROM CourseSchedules ORDER BY id FOR UPDATE");
    const existing = rows as StoredCourse[];
    const plan = buildPlan(existing);
    // 沿用的舊課會改成目標學期，其餘學期及另一來源的課程與時段必須完全不變。
    const carriedIds = new Set(plan.filter(item => item.action === "carry").map(item => item.existing!.id));
    const outsideIds = new Set(existing.filter(row => !ownsRow(row) && !carriedIds.has(row.id)).map(row => row.id));
    const outsideBefore = fingerprint({ courses: existing.filter(row => outsideIds.has(row.id)), schedules: schedules.filter(row => outsideIds.has(row.course_id)) });
    const report = { source: values.source, semester: values.semester, target: values.target, database: env.DB_NAME, snapshotSha256: fingerprint(bytes),
      fetchedAt: snapshot.fetchedAt, checkedAt: new Date().toISOString(), total: courses.length, ...summarize(plan),
      changes: plan.filter(item => item.action !== "unchanged").map(item => ({ id: item.existing?.id, name: item.course.data.course_name,
        cour_no: item.course.data.cour_no, department: item.course.data.department, action: item.action,
        ...(item.action === "carry" ? { fromSemester: item.existing!.semester } : {}), fields: item.changedFields })),
      outsideBefore, applied: false, scheduleRepairs: 0 };
    if (!values.apply) {
      await connection.rollback(); transaction = false;
      await writeFile(values.report, JSON.stringify(report, null, 2), { mode: 0o600, flag: "wx" });
      console.log(JSON.stringify({ ...summarize(plan), total: courses.length, applied: false, report: values.report }));
    } else {
      // 寫入前留存完整課程與時段前像；檔案在 repo 外，由操作紀錄追蹤。
      await writeFile(`${values.report}.before.json`, JSON.stringify({ database: env.DB_NAME, courses: rows, schedules }), { mode: 0o600, flag: "wx" });
      // 先保留報告路徑，避免交易提交後才發現覆蓋檔案或路徑不存在。
      await writeFile(values.report, JSON.stringify(report, null, 2), { mode: 0o600, flag: "wx" });
      for (const item of plan) {
        const data = item.course.data;
        let id = item.existing?.id;
        if (item.action === "create") {
          const fields = Object.keys(data);
          const [result] = await connection.execute<mysql.ResultSetHeader>(`INSERT INTO Courses (${fields.map(field => `\`${field}\``).join(",")}, created_at, updated_at, interests_count, view_count, review_count, dcard_related_post_count) VALUES (${fields.map(() => "?").join(",")}, NOW(), NOW(), 0, 0, 0, 0)`, fields.map(field => dbValue(field, data[field as keyof typeof data])));
          id = result.insertId;
        } else if (item.action === "update" || item.action === "carry") {
          const fields = item.changedFields;
          await connection.execute(`UPDATE Courses SET ${fields.map(field => `\`${field}\` = ?`).join(",")}, updated_at = NOW() WHERE id = ? AND semester = ?`,
            [...fields.map(field => dbValue(field, data[field as keyof typeof data])), id!, item.existing!.semester]);
        }
        if (id === undefined) throw new Error("無法確認匯入課程 ID");
        const current = schedules.filter(row => row.course_id === id).map(row => ({ day: row.day, startPeriod: row.start_period, span: row.span }));
        const sortSchedules = (items: typeof current) => [...items].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
        if (JSON.stringify(sortSchedules(current)) !== JSON.stringify(sortSchedules(item.course.schedules))) {
          report.scheduleRepairs++;
          await connection.execute("DELETE FROM CourseSchedules WHERE course_id = ?", [id]);
          for (const schedule of item.course.schedules) {
            await connection.execute("INSERT INTO CourseSchedules (course_id, day, start_period, span, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())", [id, schedule.day, schedule.startPeriod, schedule.span]);
          }
        }
      }
      const [after] = await connection.query<RowDataPacket[]>("SELECT * FROM Courses ORDER BY id");
      const [afterSchedules] = await connection.query<RowDataPacket[]>("SELECT * FROM CourseSchedules ORDER BY id");
      const outsideAfter = fingerprint({ courses: after.filter(row => outsideIds.has(row.id)), schedules: afterSchedules.filter(row => outsideIds.has(row.course_id)) });
      if (outsideBefore !== outsideAfter) throw new Error("其他學期資料改變，回滾本次交易");
      // 沿用或更新的課只允許改課程資料欄位；統計、建立時間等其他欄位一律不得變動。
      const afterById = new Map(after.map(row => [row.id, row]));
      for (const item of plan.filter(entry => entry.existing)) {
        const dataFields = new Set([...Object.keys(item.course.data), "updated_at"]);
        const afterRow = afterById.get(item.existing!.id);
        if (!afterRow || Object.keys(item.existing!).some(field => !dataFields.has(field) && JSON.stringify(afterRow[field]) !== JSON.stringify(item.existing![field]))) {
          throw new Error(`課程 ${item.existing!.id} 的統計或非課程欄位改變，回滾`);
        }
      }
      const finalPlan = buildPlan(after as StoredCourse[]);
      if (finalPlan.some(item => item.action !== "unchanged")) throw new Error("寫入後課程欄位與快照不符，回滾");
      await connection.commit(); transaction = false;
      await writeFile(values.report, JSON.stringify({ ...report, applied: true, outsideAfter, verified: true }, null, 2), { mode: 0o600 });
      console.log(JSON.stringify({ ...summarize(plan), applied: true, outsideUnchanged: true, scheduleRepairs: report.scheduleRepairs, report: values.report }));
    }
  } finally {
    if (transaction) await connection.rollback();
    if (locked) await connection.query("SELECT RELEASE_LOCK(?)", [lock]);
    await connection.end();
  }
} catch (error) {
  // 不輸出驅動程式的連線內容、SQL 參數或憑證。
  console.error(formatImportError(error));
  process.exitCode = 1;
}
