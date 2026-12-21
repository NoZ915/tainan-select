import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { mkdtemp, readFile, rm, stat, writeFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import axios from "axios";
import { detailClient } from "../../scraper/httpClient";
import { fetchCourseSnapshot } from "../../scraper/fetchCourseSnapshot";
import { detailHtml, listHtml } from "./fixtures";

const directories: string[] = [];
const tempDirectory = async () => {
  const directory = await mkdtemp(join(tmpdir(), "tainan-fetch-test-"));
  directories.push(directory);
  return directory;
};
const exists = (path: string) => access(path).then(() => true, () => false);

afterEach(async () => {
  mock.restoreAll();
  await Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true })));
});

// 模擬學校網站：首頁提供學期選單，查詢回傳列表，詳情回傳對應頁面。
const mockSchoolSite = () => ({
  get: mock.method(axios, "get", async () => ({
    data: `<form><select name="Drop_syear_term"><option value="1152">115-2</option></select></form>`,
    headers: {},
  })),
  post: mock.method(axios, "post", async () => ({ data: listHtml("115-2", ["100001"]), headers: {} })),
  detail: mock.method(detailClient, "get", async () => ({ data: detailHtml("100001", "115-2") })),
});

test("輸出檔已存在時，在連線學校前失敗並指出路徑，不覆寫既有檔案", async () => {
  const site = mockSchoolSite();
  const output = join(await tempDirectory(), "snapshot.json");
  await writeFile(output, "既有內容");
  await assert.rejects(fetchCourseSnapshot("115-2", output), error =>
    error instanceof Error && error.message.includes(output) && error.message.includes("檔案已存在"));
  assert.equal(site.get.mock.callCount(), 0);
  assert.equal(site.post.mock.callCount(), 0);
  assert.equal(await readFile(output, "utf8"), "既有內容");
  assert.equal(await exists(`${output}.report.json`), false);
});

test("報告檔已存在時同樣提早失敗，並移除已佔位的快照檔", async () => {
  const site = mockSchoolSite();
  const output = join(await tempDirectory(), "snapshot.json");
  await writeFile(`${output}.report.json`, "既有報告");
  await assert.rejects(fetchCourseSnapshot("115-2", output), error =>
    error instanceof Error && error.message.includes(`${output}.report.json`) && error.message.includes("檔案已存在"));
  assert.equal(site.get.mock.callCount(), 0);
  assert.equal(await exists(output), false);
  assert.equal(await readFile(`${output}.report.json`, "utf8"), "既有報告");
});

test("輸出目錄不存在時提早失敗", async () => {
  const site = mockSchoolSite();
  const output = join(await tempDirectory(), "missing", "snapshot.json");
  await assert.rejects(fetchCourseSnapshot("115-2", output), error =>
    error instanceof Error && error.message.includes(output) && error.message.includes("所在目錄不存在"));
  assert.equal(site.get.mock.callCount(), 0);
});

test("抓取中途失敗時移除空的佔位檔，讓同一路徑可以重跑", async () => {
  mock.method(axios, "get", async () => { throw new Error("學校網站無回應"); });
  const output = join(await tempDirectory(), "snapshot.json");
  await assert.rejects(fetchCourseSnapshot("115-2", output), /學校網站無回應/);
  assert.equal(await exists(output), false);
  assert.equal(await exists(`${output}.report.json`), false);
});

test("路徑可用時照常保存快照與報告，權限為 600", async () => {
  const site = mockSchoolSite();
  mock.method(console, "log", () => undefined);
  const output = join(await tempDirectory(), "snapshot.json");
  await fetchCourseSnapshot("115-2", output);
  assert.equal(site.detail.mock.callCount(), 1);
  const snapshot = JSON.parse(await readFile(output, "utf8"));
  assert.equal(snapshot.semester, "115-2");
  assert.equal(snapshot.details.length, 1);
  assert.deepEqual(JSON.parse(await readFile(`${output}.report.json`, "utf8")), { semester: "115-2", total: 1, errors: [] });
  assert.equal((await stat(output)).mode & 0o777, 0o600);
  assert.equal((await stat(`${output}.report.json`)).mode & 0o777, 0o600);
});

test("詳情有錯誤時仍保留快照與報告供診斷", async () => {
  mockSchoolSite();
  mock.method(detailClient, "get", async () => { throw Object.assign(new Error("詳情頁 404"), { code: "ERR_BAD_REQUEST" }); });
  mock.method(console, "log", () => undefined);
  const output = join(await tempDirectory(), "snapshot.json");
  await assert.rejects(fetchCourseSnapshot("115-2", output), /快照已保存供診斷/);
  assert.equal(await exists(output), true);
  assert.equal(JSON.parse(await readFile(`${output}.report.json`, "utf8")).errors.length, 1);
});
