import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { DataTypes, QueryTypes, Sequelize } from "sequelize";

const require = createRequire(import.meta.url);
const migration = require("../../migrations/20261211090000-add-source-to-course-views.js");
const socketPath = process.env.COURSE_VIEW_TEST_MYSQL_SOCKET;

test("隔離 MySQL：來源 migration 可重跑，保留歷史列數及計數，查詢政策可排除爬蟲", {
  skip: !socketPath && "需明確指定 COURSE_VIEW_TEST_MYSQL_SOCKET，預設不連資料庫",
}, async () => {
  assert.match(socketPath!, /^\/private\/tmp\/tainan-121-[\w/-]+\.sock$/);
  const schema = `tainan_121_${process.pid}_${Date.now()}`;
  const options = { dialect: "mysql" as const, dialectOptions: { socketPath }, logging: false as const };
  const admin = new Sequelize("mysql", "root", "", options);
  let db: Sequelize | undefined;
  try {
    await admin.query(`CREATE DATABASE \`${schema}\``);
    db = new Sequelize(schema, "root", "", options);
    const qi = db.getQueryInterface();
    await qi.createTable("Courses", { id: { type: DataTypes.INTEGER, primaryKey: true }, view_count: DataTypes.INTEGER });
    await qi.createTable("CourseViews", {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      course_id: DataTypes.INTEGER, client_id: DataTypes.STRING(36), viewed_at: DataTypes.DATE,
    });
    await db.query("INSERT INTO Courses VALUES (12, 7)");
    await db.query("INSERT INTO CourseViews (course_id, client_id, viewed_at) VALUES (12, 'historical-synthetic-client', NOW())");
    // 模擬 MySQL DDL 部分完成後重跑。
    await qi.addColumn("CourseViews", "source_category", { type: DataTypes.STRING(20), allowNull: false, defaultValue: "unknown" });
    await migration.up(qi, DataTypes);
    await migration.up(qi, DataTypes);
    const rows = await db.query<Record<string, unknown>>("SELECT * FROM CourseViews", { type: QueryTypes.SELECT });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].source_category, "unknown");
    assert.equal(rows[0].source_reason, "no_evidence");
    assert.equal(rows[0].source_crawler, null);
    assert.equal(rows[0].source_version, null);
    assert.equal(rows[0].source_checked_at, null);
    const [count] = await db.query<{ view_count: number }>("SELECT view_count FROM Courses WHERE id=12", { type: QueryTypes.SELECT });
    assert.equal(count.view_count, 7);
    // 舊版程式只寫既有欄位仍相容；新版本可寫爬蟲證據。
    await db.query("INSERT INTO CourseViews (course_id) VALUES (12)");
    await db.query("INSERT INTO CourseViews (course_id, source_category, source_crawler, source_reason, source_version, source_checked_at) VALUES (12, 'verified_bot', 'googlebot', 'fcrdns_match', 'fcrdns-v1', NOW()), (12, 'claimed_bot', 'bingbot', 'dns_timeout', 'fcrdns-v1', NOW())");
    const included = await db.query("SELECT id FROM CourseViews WHERE source_category <> 'verified_bot'", { type: QueryTypes.SELECT });
    assert.equal(included.length, 3);
    const conservative = await db.query("SELECT id FROM CourseViews WHERE source_category = 'unknown'", { type: QueryTypes.SELECT });
    assert.equal(conservative.length, 2);
    await migration.down(qi);
    await migration.down(qi);
    assert.equal((await db.query("SELECT id FROM CourseViews", { type: QueryTypes.SELECT })).length, 4);
    const [after] = await db.query<{ view_count: number }>("SELECT view_count FROM Courses WHERE id=12", { type: QueryTypes.SELECT });
    assert.equal(after.view_count, 7);
    assert.equal((await qi.describeTable("CourseViews")).source_category, undefined);
  } finally {
    await db?.close();
    await admin.query(`DROP DATABASE IF EXISTS \`${schema}\``);
    await admin.close();
  }
});
