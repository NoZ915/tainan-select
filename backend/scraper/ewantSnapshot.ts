import * as cheerio from "cheerio";
import { detailClient } from "./httpClient";
import { releaseOutputFiles, reserveOutputFiles } from "./fetchCourseSnapshot";
import { semesterOrder, toPlanItem, type StoredCourse } from "./courseImportPlan";
import { EWANT_DEPARTMENT, isEwantDepartment } from "../utils/courseSchedule";

// 學校教務系統「校外遠距(EWANT)」課程查詢 API 回傳的單筆資料（僅列出使用的欄位）。
export type EwantItem = Record<string, string> & {
  Result: string; sYear: string; Sec: string; SelCourNo: string; CourName: string;
  TeaNo1: string; TeaName1: string; TeaName: string; TeaEmail: string; AlPt: string; Credit: string;
};
export type EwantSnapshot = { version: 1; source: "ewant"; semester: string; fetchedAt: string; items: EwantItem[] };

const BASE_URL = "https://academics.nutn.edu.tw";
const PAGE_URL = `${BASE_URL}/Course/Qry/cos`;
const API_URL = `${BASE_URL}/Course/api/Query/GetCourse`;
const EWANT_SEARCH_URL =
  "https://www.ewant.org/admin/tool/mooccourse/allcourses.php?filter=4&schoolid=0&categoryid=0&course_filter=3&search=";
// 舊資料的教師可能是佔位名稱，比對時視同任何教師（沿用舊爬蟲規則）。
const PLACEHOLDER_INSTRUCTORS = ["EWANT教師", "無教師"];

const formatSemesterFromApi = (item: EwantItem) => {
  const year = (item.sYear || "").replace(/\D/g, "");
  const sec = (item.Sec || "").replace(/\D/g, "");
  return year.length >= 3 && sec ? `${year.slice(0, 3)}-${sec}` : "";
};

const buildInstructorName = (item: EwantItem) => {
  const name = (item.TeaName1 || item.TeaName || "").trim();
  return !name || name === "無" ? "無教師" : name;
};

const buildInstructorUrl = (item: EwantItem) => {
  const teacherNo = (item.TeaNo1 || "").trim();
  const teacherName = (item.TeaName1 || "").trim();
  const teacherEmail = (item.TeaEmail || "").trim();
  const teacherApl = (item.AlPt || "").trim();
  if (!teacherNo || !teacherName) return undefined;
  if (teacherApl === "1" && teacherEmail) {
    return `https://gaweb.nutn.edu.tw/faculty/teaData.aspx?id=${teacherEmail.split("@")[0]}`;
  }
  return `${BASE_URL}/Course/Qry/TeaInfo?id=${teacherNo}&ap=${teacherApl}`;
};

// 每次重新取得查詢頁的 csrf token 與 cookie，再以學期代碼（例如 115-2 → 1152）查詢。
export const fetchEwantItems = async (semester: string) => {
  if (!/^\d{3}-[12]$/.test(semester)) throw new Error("請指定學期，例如 115-2");
  const page = await detailClient.get<string>(PAGE_URL, { headers: { Referer: PAGE_URL } });
  const cookie = page.headers["set-cookie"]?.map(value => value.split(";")[0]).join("; ");
  const csrfToken = String(cheerio.load(page.data)("#ctl00_hv_token").val() ?? "");
  if (!csrfToken) throw new Error("無法從查詢頁取得 csrf token (#ctl00_hv_token)，學校網站可能改版");
  const payload = { acs: semester.replace("-", ""), kw: "", dc: "", gr: "", ch: "", ot: "DIS_1", ge: "A", ta: "ZZS101", we: "", ki: "6", ll: "zh-TW" };
  const response = await detailClient.post<EwantItem[]>(API_URL, payload, {
    headers: { Accept: "*/*", "Content-Type": "application/json; charset=utf-8", Origin: BASE_URL, Referer: PAGE_URL,
      "X-CSRF-Token": csrfToken, ...(cookie ? { Cookie: cookie } : {}) },
  });
  if (!Array.isArray(response.data)) throw new Error("EWANT 查詢未回傳課程陣列，學校網站可能改版");
  return response.data;
};

export const parseEwantItem = (item: EwantItem, semester: string) => {
  const courseName = (item.CourName || "").trim();
  if (formatSemesterFromApi(item) !== semester) throw new Error(`${courseName || item.SelCourNo}：學期與指定學期 ${semester} 不符`);
  if (!courseName) throw new Error(`選課代號 ${item.SelCourNo}：缺少課程名稱`);
  if (!/^\d+$/.test((item.Credit || "").trim())) throw new Error(`${courseName}：學分不是整數（${item.Credit}），需先確認資料格式`);
  const instructorUrl = buildInstructorUrl(item);
  const data = {
    semester, academy: "其他", department: EWANT_DEPARTMENT, course_name: courseName,
    instructor: buildInstructorName(item),
    // 沒有教師資料時不帶此欄，沿用課程保留原值（與舊爬蟲相同）。
    ...(instructorUrl ? { instructor_url: instructorUrl } : {}),
    course_room: "遠距", course_url: `${EWANT_SEARCH_URL}${encodeURIComponent(courseName)}`,
    credit_hours: Number(item.Credit), course_type: "選修",
  };
  const lengths = { course_name: 255, instructor: 100, instructor_url: 255 };
  for (const [field, max] of Object.entries(lengths)) {
    if (String(data[field as keyof typeof data] ?? "").length > max) throw new Error(`${courseName}：${field} 超過資料庫長度`);
  }
  // EWANT 為遠距課程，不排入時段。
  return { data, schedules: [] };
};

export type ParsedEwantCourse = ReturnType<typeof parseEwantItem>;

// 只取 Result=00 的資料（其他為查詢訊息，與舊爬蟲相同）；同一課名＋教師重複出現時拒絕，避免兩筆寫到同一門課。
export const parseEwantSnapshot = (snapshot: EwantSnapshot, expectedSemester: string): ParsedEwantCourse[] => {
  if (snapshot.version !== 1 || snapshot.source !== "ewant" || !/^\d{3}-[12]$/.test(expectedSemester)
    || snapshot.semester !== expectedSemester || !Array.isArray(snapshot.items)) throw new Error("EWANT 快照格式或指定學期不符");
  const courses = snapshot.items.filter(item => item?.Result === "00").map(item => parseEwantItem(item, expectedSemester));
  if (!courses.length) throw new Error(`學校未列出 ${expectedSemester} 的 EWANT 課程`);
  const keys = new Set<string>();
  for (const course of courses) {
    const key = JSON.stringify([course.data.course_name, course.data.instructor]);
    if (keys.has(key)) throw new Error(`EWANT 快照中課程重複：${course.data.course_name}（${course.data.instructor}）`);
    keys.add(key);
  }
  return courses;
};

export const fetchEwantSnapshot = async (semester: string, output: string) => {
  const files = await reserveOutputFiles([output]);
  let saved = false;
  try {
    const items = await fetchEwantItems(semester);
    const snapshot: EwantSnapshot = { version: 1, source: "ewant", semester, fetchedAt: new Date().toISOString(), items };
    await files[0].handle.writeFile(JSON.stringify(snapshot));
    saved = true;
    const courses = parseEwantSnapshot(snapshot, semester);
    console.log(JSON.stringify({ semester, returned: items.length, total: courses.length,
      noInstructor: courses.filter(course => course.data.instructor === "無教師").length, output }));
  } finally {
    // 尚未寫入快照就失敗時移除佔位檔；已保存的快照留作診斷。
    await releaseOutputFiles(files, !saved);
  }
};

// 沿用舊 EWANT 爬蟲的比對：系所＋課名相同，且教師相同或舊資料為佔位教師，即視為同一門課。
// 目標學期已有的課更新；否則沿用較早學期最近的一門（保留評論、收藏、瀏覽等統計）；都沒有則新增。
export const buildEwantImportPlan = (courses: ParsedEwantCourse[], existing: StoredCourse[], semester: string) => {
  const target = semesterOrder(semester);
  if (target === null || !courses.length || courses.some(course => course.data.semester !== semester)) throw new Error("匯入資料學期不符或為空");
  const candidates = existing
    .filter(row => isEwantDepartment(String(row.department ?? "")) && (semesterOrder(row.semester) ?? Infinity) <= target)
    .sort((a, b) => semesterOrder(b.semester)! - semesterOrder(a.semester)! || b.id - a.id);
  const used = new Set<number>();
  const matched = new Map<number, StoredCourse>();
  // 先配目標學期，再配較早學期；各自先配精確教師再配佔位教師，避免重新同步時跳過目標學期的原課。
  const pair = (rows: StoredCourse[], accepts: (course: ParsedEwantCourse, instructor: string) => boolean) => courses.forEach((course, index) => {
    if (matched.has(index)) return;
    const row = rows.find(candidate => !used.has(candidate.id) && candidate.course_name === course.data.course_name
      && accepts(course, String(candidate.instructor ?? "")));
    if (!row) return;
    used.add(row.id);
    matched.set(index, row);
  });
  const current = candidates.filter(row => row.semester === semester);
  const earlier = candidates.filter(row => row.semester !== semester);
  for (const rows of [current, earlier]) {
    pair(rows, (course, instructor) => instructor === course.data.instructor);
    pair(rows, (_, instructor) => PLACEHOLDER_INSTRUCTORS.includes(instructor));
  }
  return courses.map((course, index) => {
    const row = matched.get(index);
    return toPlanItem(course, row, !!row && row.semester !== semester);
  });
};
