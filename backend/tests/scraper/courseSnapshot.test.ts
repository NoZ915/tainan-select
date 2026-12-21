import assert from "node:assert/strict";
import test from "node:test";
import { parseCourseListPage } from "../../scraper/parseCourseList";
import { parseSnapshot } from "../../scraper/courseSnapshot";
import { buildCourseImportPlan } from "../../scraper/courseImportPlan";
import { snapshotFixture, listHtml } from "./fixtures";

test("列表與詳情一致才產生匯入資料，保留未完成大綱課程", () => {
  const [course] = parseSnapshot(snapshotFixture(), "115-2");
  assert.equal(course.data.class_name, "資工一");
  assert.deepEqual(course.schedules, [{ day: 1, startPeriod: "1", span: 3 }]);
  assert.equal(course.data.credit_hours, 3);
});

test("列表欄位新增或順序改變時拒絕，不靜默忽略課程", () => {
  assert.throws(() => parseCourseListPage(listHtml().replace("<td>理工學院</td>", "<td>新增</td><td>理工學院</td>")), /欄數/);
  assert.throws(() => parseCourseListPage(listHtml().replace("<td>開課學院</td><td>開課系所</td>", "<td>開課系所</td><td>開課學院</td>")), /欄名或順序/);
});

test("共同授課教師以頓號分隔，列表換行與詳情頓號一致", () => {
  const snapshot = snapshotFixture();
  snapshot.listHtml = snapshot.listHtml.replace("<td>測試教師</td>", "<td>測試教師<br>另一教師</td>");
  snapshot.details[0].html = snapshot.details[0].html.replace(">測試教師<", ">測試教師、另一教師<");
  assert.equal(parseSnapshot(snapshot, "115-2")[0].data.instructor, "測試教師、另一教師");
});

test("錯學期、錯詳情、欄位位移、遺失識別碼、漏抓及重複均拒絕", () => {
  assert.throws(() => parseSnapshot(snapshotFixture(), "114-2"));
  for (const [before, after] of [["115 學年度", "114 學年度"], [">100001<", ">999999<"],
    ["上課教室", "上課時間"], ["星期一，節次1、2、3<br>Mon, Period 1、2、3", "奇怪新格式"],
    ["必修 Required", "未知類型"], ["<span id=\"Label11\">A101</span>", ""]]) {
    const snapshot = snapshotFixture();
    snapshot.details[0].html = snapshot.details[0].html.replace(before, after);
    assert.throws(() => parseSnapshot(snapshot, "115-2"), `${before} 必須拒絕`);
  }
  const missing = snapshotFixture(); missing.details = [];
  assert.throws(() => parseSnapshot(missing, "115-2"));
  const noIdentity = snapshotFixture(); noIdentity.listHtml = noIdentity.listHtml.replace("course_dep_code=3500", "other=3500");
  assert.throws(() => parseSnapshot(noIdentity, "115-2"));
  assert.throws(() => parseSnapshot(snapshotFixture(["100001", "100001"]), "115-2"));
});

test("學期為比對鍵的一部分，名稱相同也不更新舊課；同學期不同班次各自建立", () => {
  const parsed = parseSnapshot(snapshotFixture(["100001", "100002"]), "115-2");
  const plan = buildCourseImportPlan(parsed, [{ ...parsed[0].data, id: 1, semester: "114-2" }], "115-2");
  assert.deepEqual(plan.map(item => item.action), ["create", "create"]);
});

test("既有缺少欄位時只從同學期網址恢復識別，重複或無法識別立即拒絕", () => {
  const parsed = parseSnapshot(snapshotFixture(), "115-2");
  const existing = { ...parsed[0].data, id: 7, cour_no: null, course_dep_code: null, grades: "[1]" };
  assert.equal(buildCourseImportPlan(parsed, [existing], "115-2")[0].existing?.id, 7);
  assert.throws(() => buildCourseImportPlan(parsed, [existing, { ...existing, id: 8 }], "115-2"), /重複/);
  assert.throws(() => buildCourseImportPlan(parsed, [{ ...existing, course_url: "" }], "115-2"), /缺少識別碼/);
});
