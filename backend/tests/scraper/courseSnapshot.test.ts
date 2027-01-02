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

const variant = (base: ReturnType<typeof parseSnapshot>[number], data: Record<string, unknown>) =>
  ({ ...base, data: { ...base.data, ...data } }) as typeof base;

test("較早學期系所＋課名＋教師相同時沿用舊課並改為新學期；無對應的課新增", () => {
  const parsed = parseSnapshot(snapshotFixture(["100001", "100002"]), "115-2");
  const plan = buildCourseImportPlan(parsed, [{ ...parsed[0].data, id: 1, semester: "114-2", cour_no: "099999", class_name: "資工二" }], "115-2");
  assert.deepEqual(plan.map(item => item.action), ["carry", "create"]);
  assert.equal(plan[0].existing?.id, 1);
  assert.deepEqual(plan[0].changedFields.sort(), ["class_name", "cour_no", "semester"]);
});

test("合授教師比對時忽略頓號，沿用後改存頓號格式；不沿用目標學期之後的課", () => {
  const [base] = parseSnapshot(snapshotFixture(), "115-2");
  const course = variant(base, { instructor: "甲老師、乙老師" });
  const glued = { ...course.data, id: 3, semester: "114-1", instructor: "甲老師乙老師" };
  const carried = buildCourseImportPlan([course], [glued], "115-2")[0];
  assert.equal(carried.action, "carry");
  assert.ok(carried.changedFields.includes("instructor"));
  assert.equal(buildCourseImportPlan([course], [{ ...glued, semester: "116-1" }], "115-2")[0].action, "create");
});

test("同名多班只依開課班級配對，舊課優先取最近學期，配不到的新增並保留其餘舊課", () => {
  const [base] = parseSnapshot(snapshotFixture(), "115-2");
  const first = variant(base, { class_name: "資工一" });
  const second = variant(base, { cour_no: "100002", class_name: "資工二" });
  const plan = buildCourseImportPlan([first, second], [
    { ...base.data, id: 1, semester: "113-2", class_name: "資工一" },
    { ...base.data, id: 2, semester: "114-2", class_name: "資工一" },
    { ...base.data, id: 3, semester: "114-2", class_name: "資工三" },
  ], "115-2");
  assert.deepEqual(plan.map(item => [item.action, item.existing?.id]), [["carry", 2], ["create", undefined]]);
  // 一對一時不看開課班級，與舊爬蟲相同直接沿用。
  const single = buildCourseImportPlan([first], [{ ...base.data, id: 4, semester: "114-2", class_name: "資工三" }], "115-2");
  assert.deepEqual([single[0].action, single[0].existing?.id], ["carry", 4]);
});

test("目標學期已有同識別碼的課時更新該課，不再從舊學期沿用", () => {
  const [base] = parseSnapshot(snapshotFixture(), "115-2");
  const plan = buildCourseImportPlan([base], [{ ...base.data, id: 1, semester: "114-2" }, { ...base.data, id: 2, course_room: "B202" }], "115-2");
  assert.deepEqual([plan[0].action, plan[0].existing?.id, plan[0].changedFields], ["update", 2, ["course_room"]]);
});

test("既有缺少欄位時只從同學期網址恢復識別，重複或無法識別立即拒絕", () => {
  const parsed = parseSnapshot(snapshotFixture(), "115-2");
  const existing = { ...parsed[0].data, id: 7, cour_no: null, course_dep_code: null, grades: "[1]" };
  assert.equal(buildCourseImportPlan(parsed, [existing], "115-2")[0].existing?.id, 7);
  assert.throws(() => buildCourseImportPlan(parsed, [existing, { ...existing, id: 8 }], "115-2"), /重複/);
  assert.throws(() => buildCourseImportPlan(parsed, [{ ...existing, course_url: "" }], "115-2"), /缺少識別碼/);
});

test("目標學期的 EWANT 課沒有開課代碼時略過比對，不擋下 eCourse 匯入", () => {
  const parsed = parseSnapshot(snapshotFixture(), "115-2");
  const ewant = { id: 3, semester: "115-2", department: "校外遠距(EWANT)", course_name: "基因與社會行為", instructor: "無教師", cour_no: null, course_dep_code: null };
  const plan = buildCourseImportPlan(parsed, [ewant], "115-2");
  assert.deepEqual([plan[0].action, plan[0].existing], ["create", undefined]);
});
