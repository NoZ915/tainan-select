import axios from "axios";
import * as cheerio from "cheerio";
import pLimit from "p-limit";
import { open, unlink, type FileHandle } from "node:fs/promises";
import { getWithRetry } from "./httpClient";
import { parseCourseListPage } from "./parseCourseList";
import { parseCourseDetail, parseSnapshot, validateCourseUrl, type CourseSnapshot } from "./courseSnapshot";

const listUrl = "https://ecourse.nutn.edu.tw/public/tea_preview_list.aspx";

// 每次重新取得 Web Forms 隱藏欄位與當次 cookie，不保存瀏覽器工作階段。
export const fetchCourseList = async (semester: string) => {
  if (!/^\d{3}-[12]$/.test(semester)) throw new Error("請指定學期，例如 115-2");
  const first = await axios.get<string>(listUrl, { timeout: 30_000 });
  const $ = cheerio.load(first.data);
  const option = $("select[name=Drop_syear_term] option").filter((_, element) => $(element).text().trim() === semester);
  if (option.length !== 1) throw new Error(`學校未提供學期 ${semester}`);
  const form = new URLSearchParams();
  $("form input[type=hidden][name], form input[type=text][name]").each((_, element) => {
    form.set($(element).attr("name")!, $(element).attr("value") ?? "");
  });
  $("form select[name]").each((_, element) => {
    form.set($(element).attr("name")!, String($(element).val() ?? ""));
  });
  form.set("Drop_syear_term", option.attr("value")!);
  form.set("CheckBox11", "on");
  form.set("CheckBox99", "on");
  form.set("Button2", "查詢");
  const cookie = first.headers["set-cookie"]?.map(value => value.split(";")[0]).join("; ");
  const response = await axios.post<string>(listUrl, form, {
    timeout: 30_000,
    headers: { "Content-Type": "application/x-www-form-urlencoded", Referer: listUrl, ...(cookie ? { Cookie: cookie } : {}) },
  });
  const courses = parseCourseListPage(response.data);
  if (!courses.length || courses.some(course => course.semester !== semester)) throw new Error("查詢未回傳指定學期的課程");
  courses.forEach(course => validateCourseUrl(course.courseURL, semester));
  return { html: response.data, courses };
};

// 連線學校前先以 wx 佔住輸出檔，路徑不可用時立即失敗，避免抓完整學期才發現無法保存。
export const reserveOutputFiles = async (paths: string[]) => {
  const files: { path: string; handle: FileHandle }[] = [];
  for (const path of paths) {
    try {
      files.push({ path, handle: await open(path, "wx", 0o600) });
    } catch (error) {
      await releaseOutputFiles(files, true);
      const code = (error as { code?: string }).code;
      const reason = code === "EEXIST" ? "檔案已存在" : code === "ENOENT" ? "所在目錄不存在" : `無法建立（${code ?? "未知錯誤"}）`;
      throw new Error(`輸出路徑不可用：${path}，${reason}；請換檔名或確認目錄後重跑，尚未連線學校網站`);
    }
  }
  return files;
};

export const releaseOutputFiles = async (files: { path: string; handle: FileHandle }[], remove: boolean) => {
  for (const file of files) {
    await file.handle.close();
    if (remove) await unlink(file.path).catch(() => undefined);
  }
};

export const fetchCourseSnapshot = async (semester: string, output: string) => {
  const reportPath = `${output}.report.json`;
  const files = await reserveOutputFiles([output, reportPath]);
  const [snapshotFile, reportFile] = files;
  let saved = false;
  try {
    const list = await fetchCourseList(semester);
    console.log(`指定學期 ${semester}，列表共 ${list.courses.length} 門；開始擷取詳情，不連線 DB`);
    const limit = pLimit(4);
    let completed = 0;
    const errors: { url: string; message: string }[] = [];
    const details = await Promise.all(list.courses.map(course => limit(async () => {
      let html = "";
      try {
        html = String((await getWithRetry(course.courseURL)).data);
        parseCourseDetail(course, html);
      } catch (error) {
        errors.push({ url: course.courseURL, message: error instanceof Error ? error.message : "擷取失敗" });
      }
      completed++;
      if (completed % 100 === 0 || completed === list.courses.length) console.log(`已處理 ${completed}/${list.courses.length}，錯誤 ${errors.length}`);
      return { url: course.courseURL, html };
    })));
    const snapshot: CourseSnapshot = { version: 1, semester, fetchedAt: new Date().toISOString(), listHtml: list.html, details };
    await snapshotFile.handle.writeFile(JSON.stringify(snapshot));
    await reportFile.handle.writeFile(JSON.stringify({ semester, total: details.length, errors }, null, 2));
    saved = true;
    if (errors.length) throw new Error(`快照已保存供診斷，但有 ${errors.length} 筆錯誤；禁止匯入，詳見 ${reportPath}`);
    const parsed = parseSnapshot(snapshot, semester);
    console.log(JSON.stringify({ semester, total: parsed.length, noTime: parsed.filter(course => !course.data.course_time).length,
      noRoom: parsed.filter(course => !course.data.course_room).length, schedules: parsed.reduce((count, course) => count + course.schedules.length, 0), output }));
  } finally {
    // 尚未寫入快照就失敗時移除佔位檔，避免留下空檔擋住下次重跑。
    await releaseOutputFiles(files, !saved);
  }
};
