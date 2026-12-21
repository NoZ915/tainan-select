import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { detailClient } from "../../scraper/httpClient";
import { buildEwantImportPlan, fetchEwantSnapshot, parseEwantSnapshot } from "../../scraper/ewantSnapshot";
import { ewantItem, ewantSnapshotFixture } from "./fixtures";

const EWANT = "校外遠距(EWANT)";
const directories: string[] = [];
afterEach(async () => {
  mock.restoreAll();
  await Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true })));
});

test("只取 Result=00 的課程，無教師時存「無教師」且不帶教師網址，課程網址為 EWANT 搜尋", () => {
  const snapshot = ewantSnapshotFixture([ewantItem("基因與社會行為"), { ...ewantItem("查詢訊息"), Result: "99" }]);
  const [course, ...rest] = parseEwantSnapshot(snapshot, "115-2");
  assert.equal(rest.length, 0);
  assert.deepEqual(course.data, {
    semester: "115-2", academy: "其他", department: EWANT, course_name: "基因與社會行為", instructor: "無教師",
    course_room: "遠距", course_url: `https://www.ewant.org/admin/tool/mooccourse/allcourses.php?filter=4&schoolid=0&categoryid=0&course_filter=3&search=${encodeURIComponent("基因與社會行為")}`,
    credit_hours: 2, course_type: "選修",
  });
  assert.deepEqual(course.schedules, []);
});

test("有教師編號時保留教師名稱與網址（專任教師連到 gaweb）", () => {
  const [course] = parseEwantSnapshot(ewantSnapshotFixture([{ ...ewantItem("英文寫作"), TeaNo1: "T01", TeaName1: "王小明", AlPt: "1", TeaEmail: "wang@mail.nutn.edu.tw" }]), "115-2");
  assert.equal(course.data.instructor, "王小明");
  assert.equal(course.data.instructor_url, "https://gaweb.nutn.edu.tw/faculty/teaData.aspx?id=wang");
});

test("學期不符、學分非整數、課名空白、課程重複、全數無效或格式不符時拒絕", () => {
  assert.throws(() => parseEwantSnapshot(ewantSnapshotFixture([{ ...ewantItem("甲"), Sec: "1" }]), "115-2"), /學期/);
  assert.throws(() => parseEwantSnapshot(ewantSnapshotFixture([{ ...ewantItem("甲"), Credit: "" }]), "115-2"), /學分/);
  assert.throws(() => parseEwantSnapshot(ewantSnapshotFixture([ewantItem(" ")]), "115-2"), /課程名稱/);
  assert.throws(() => parseEwantSnapshot(ewantSnapshotFixture([ewantItem("甲"), ewantItem("甲")]), "115-2"), /重複/);
  assert.throws(() => parseEwantSnapshot(ewantSnapshotFixture([{ ...ewantItem("甲"), Result: "99" }]), "115-2"), /未列出/);
  assert.throws(() => parseEwantSnapshot(ewantSnapshotFixture([ewantItem("甲")]), "115-1"), /格式或指定學期/);
  assert.throws(() => parseEwantSnapshot({ ...ewantSnapshotFixture([ewantItem("甲")]), source: "ecourse" } as never, "115-2"), /格式或指定學期/);
});

const stored = (id: number, semester: string, course_name: string, extra: Record<string, unknown> = {}) => ({
  id, semester, course_name, department: EWANT, instructor: "無教師", ...extra,
});

test("沿用較早學期同名 EWANT 課（含佔位教師），優先取最近學期；不沿用之後學期、他系或其他教師的課", () => {
  const courses = parseEwantSnapshot(ewantSnapshotFixture(["沿用", "佔位", "之後", "他系", "他師"].map(name => ewantItem(name))), "115-2");
  const plan = buildEwantImportPlan(courses, [
    stored(1, "114-2", "沿用"), stored(2, "115-1", "沿用"),
    stored(3, "114-2", "佔位", { instructor: "EWANT教師" }),
    stored(4, "116-1", "之後"),
    stored(5, "115-1", "他系", { department: "資訊工程學系" }),
    stored(6, "115-1", "他師", { instructor: "王小明" }),
  ], "115-2");
  assert.deepEqual(plan.map(item => [item.action, item.existing?.id]), [
    ["carry", 2], ["carry", 3], ["create", undefined], ["create", undefined], ["create", undefined],
  ]);
  assert.ok(plan[1].changedFields.includes("instructor"));
});

test("目標學期已有同名課時更新該課而不再沿用；內容相同則不變", () => {
  const [course] = parseEwantSnapshot(ewantSnapshotFixture([ewantItem("基因與社會行為")]), "115-2");
  const same = { ...course.data, id: 9 };
  assert.deepEqual(buildEwantImportPlan([course], [stored(1, "115-1", "基因與社會行為"), same], "115-2").map(item => [item.action, item.existing?.id]), [["unchanged", 9]]);
  const plan = buildEwantImportPlan([course], [{ ...same, credit_hours: 3 }], "115-2");
  assert.deepEqual([plan[0].action, plan[0].changedFields], ["update", ["credit_hours"]]);
});

test("一門舊課只沿用給一筆：同名不同教師的兩筆不會寫到同一門舊課", () => {
  const courses = parseEwantSnapshot(ewantSnapshotFixture([
    { ...ewantItem("英文寫作"), TeaNo1: "T01", TeaName1: "王小明" }, { ...ewantItem("英文寫作"), TeaNo1: "T02", TeaName1: "李小華" },
  ]), "115-2");
  const plan = buildEwantImportPlan(courses, [stored(1, "115-1", "英文寫作")], "115-2");
  assert.deepEqual(plan.map(item => [item.action, item.existing?.id]), [["carry", 1], ["create", undefined]]);
});

test("抓取時以指定學期代碼查詢並帶 csrf token；輸出檔已存在時在連線前失敗", async () => {
  const directory = await mkdtemp(join(tmpdir(), "tainan-ewant-test-"));
  directories.push(directory);
  const get = mock.method(detailClient, "get", async () => ({
    data: `<input id="ctl00_hv_token" value="token-1">`, headers: { "set-cookie": ["sid=abc; path=/"] },
  }));
  const post = mock.method(detailClient, "post", async () => ({ data: [ewantItem("基因與社會行為")] }));
  const existing = join(directory, "exists.json");
  await writeFile(existing, "既有內容");
  await assert.rejects(fetchEwantSnapshot("115-2", existing), /檔案已存在/);
  assert.equal(get.mock.callCount(), 0);

  const output = join(directory, "ewant.json");
  await fetchEwantSnapshot("115-2", output);
  const [, payload, config] = post.mock.calls[0].arguments as [string, { acs: string }, { headers: Record<string, string> }];
  assert.equal(payload.acs, "1152");
  assert.equal(config.headers["X-CSRF-Token"], "token-1");
  assert.equal(config.headers.Cookie, "sid=abc");
  const snapshot = JSON.parse(await readFile(output, "utf8"));
  assert.deepEqual([snapshot.source, snapshot.semester, snapshot.items.length], ["ewant", "115-2", 1]);
});

test("查詢頁沒有 csrf token 時失敗並移除空的佔位檔", async () => {
  const directory = await mkdtemp(join(tmpdir(), "tainan-ewant-test-"));
  directories.push(directory);
  mock.method(detailClient, "get", async () => ({ data: "<html></html>", headers: {} }));
  const output = join(directory, "ewant.json");
  await assert.rejects(fetchEwantSnapshot("115-2", output), /csrf token/);
  await assert.rejects(access(output));
});

test("同名課同時有精確教師與佔位教師的舊課時，優先沿用教師相同的那門", () => {
  const courses = parseEwantSnapshot(ewantSnapshotFixture([{ ...ewantItem("英文寫作"), TeaNo1: "T01", TeaName1: "王小明" }]), "115-2");
  const plan = buildEwantImportPlan(courses, [
    stored(5, "115-1", "英文寫作", { instructor: "王小明", review_count: 12 }), stored(6, "115-1", "英文寫作", { instructor: "EWANT教師" }),
  ], "115-2");
  assert.deepEqual(plan.map(item => [item.action, item.existing?.id]), [["carry", 5]]);
});

test("快照同名課一筆有教師、一筆無教師時，套用後以同一快照重建計畫全部不變", () => {
  const courses = parseEwantSnapshot(ewantSnapshotFixture([
    { ...ewantItem("英文寫作"), TeaNo1: "T01", TeaName1: "王小明" }, ewantItem("英文寫作"),
  ]), "115-2");
  const plan = buildEwantImportPlan(courses, [stored(1, "115-1", "英文寫作")], "115-2");
  // 舊課是「無教師」，第一輪就與快照中同為「無教師」的那筆精確配對；有教師的那筆新增。
  assert.deepEqual(plan.map(item => [item.action, item.existing?.id]), [["create", undefined], ["carry", 1]]);
  const applied = [{ ...courses[0].data, id: 2 }, { ...courses[1].data, id: 1 }];
  assert.deepEqual(buildEwantImportPlan(courses, applied, "115-2").map(item => [item.action, item.existing?.id]), [["unchanged", 2], ["unchanged", 1]]);
});

test("目標學期佔位教師優先於較早學期精確教師，重新同步時更新原課", () => {
  const courses = parseEwantSnapshot(ewantSnapshotFixture([{ ...ewantItem("英文寫作"), TeaNo1: "T01", TeaName1: "王小明" }]), "115-2");
  const earlier = stored(3, "114-2", "英文寫作", { instructor: "王小明" });
  const current = stored(9, "115-2", "英文寫作", { review_count: 12 });
  const plan = buildEwantImportPlan(courses, [earlier, current], "115-2");
  assert.deepEqual(plan.map(item => [item.action, item.existing?.id]), [["update", 9]]);
  assert.equal(plan[0].existing?.review_count, 12);
  const applied = [earlier, { ...current, ...courses[0].data }];
  assert.deepEqual(buildEwantImportPlan(courses, applied, "115-2").map(item => [item.action, item.existing?.id]), [["unchanged", 9]]);
});
