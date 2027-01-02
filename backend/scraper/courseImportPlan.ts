import { createHash } from "node:crypto";
import { courseKey, type ParsedCourse } from "./courseSnapshot";
import { parseCourseIdentityFromUrl } from "../utils/courseIdentity";
import { isEwantDepartment } from "../utils/courseSchedule";

export type StoredCourse = Record<string, unknown> & {
  id: number; semester: string; cour_no?: string | null; course_dep_code?: string | null; course_url?: string;
};
export type CourseImportAction = "create" | "carry" | "update" | "unchanged";
// 各來源（eCourse、EWANT）解析後的共同格式：data 為要寫入 Courses 的欄位，schedules 為上課時段。
export type ImportCourse = {
  data: Record<string, unknown> & { semester: string; department: string; course_name: string; cour_no?: string | null };
  schedules: ParsedCourse["schedules"];
};
const comparable = (value: unknown): string => {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") {
    try { return JSON.stringify(JSON.parse(value)); } catch { return value; }
  }
  return JSON.stringify(value ?? null);
};
export const fingerprint = (rows: unknown) => createHash("sha256").update(JSON.stringify(rows)).digest("hex");

// 沿用舊爬蟲的跨學期比對：系所＋課名＋教師相同即視為同一門課。
// 合授教師舊資料是名字直接相連（例如「甲乙」），新資料以頓號分隔，比對時忽略頓號。
export const carryKey = (course: Record<string, unknown>) =>
  JSON.stringify([course.department ?? "", course.course_name ?? "", String(course.instructor ?? "").replace(/、/g, "")]);
export const semesterOrder = (semester: string) => /^\d{3}-[12]$/.test(semester) ? Number(semester.replace("-", "")) : null;

export const buildCourseImportPlan = (courses: ParsedCourse[], existing: StoredCourse[], semester: string) => {
  const target = semesterOrder(semester);
  if (target === null || !courses.length || courses.some(course => course.data.semester !== semester)) throw new Error("匯入資料學期不符或為空");
  const byKey = new Map<string, StoredCourse>();
  // 同學期的 EWANT 課由 EWANT 匯入負責，沒有開課代碼，不納入 eCourse 的識別比對。
  for (const row of existing.filter(course => course.semester === semester && !isEwantDepartment(String(course.department ?? "")))) {
    const identity = row.cour_no && row.course_dep_code ? row : parseCourseIdentityFromUrl(row.course_url);
    if (!identity) throw new Error(`目標學期既有課程 ${row.id} 缺少識別碼，先處理後再匯入`);
    const key = courseKey({ semester, ...identity });
    if (byKey.has(key)) throw new Error(`資料庫存在重複識別碼：${key}`);
    byKey.set(key, row);
  }
  const seen = new Set<string>();
  const matched = courses.map(course => {
    const key = courseKey(course.data);
    if (seen.has(key)) throw new Error(`快照存在重複識別碼：${key}`);
    seen.add(key);
    return byKey.get(key);
  });

  // 目標學期找不到的課，沿用較早學期中系所＋課名＋教師相同的舊課（保留評論、收藏、瀏覽等統計）。
  // 一對一直接沿用；同名多班時只配對開課班級相同者，舊課優先取最近學期，配不到的新增。
  const candidates = new Map<string, StoredCourse[]>();
  for (const row of existing) {
    const order = semesterOrder(row.semester);
    if (order === null || order >= target) continue;
    const key = carryKey(row);
    candidates.set(key, [...(candidates.get(key) ?? []), row]);
  }
  const pending = new Map<string, number[]>();
  courses.forEach((course, index) => {
    if (matched[index]) return;
    const key = carryKey(course.data);
    pending.set(key, [...(pending.get(key) ?? []), index]);
  });
  const carried = new Map<number, StoredCourse>();
  for (const [key, indexes] of pending) {
    const rows = [...(candidates.get(key) ?? [])]
      .sort((a, b) => semesterOrder(b.semester)! - semesterOrder(a.semester)! || b.id - a.id);
    if (!rows.length) continue;
    if (indexes.length === 1 && rows.length === 1) {
      carried.set(indexes[0], rows[0]);
      continue;
    }
    const used = new Set<number>();
    for (const index of indexes) {
      const className = courses[index].data.class_name;
      const row = className ? rows.find(candidate => !used.has(candidate.id) && candidate.class_name === className) : undefined;
      if (!row) continue;
      used.add(row.id);
      carried.set(index, row);
    }
  }

  return courses.map((course, index) => toPlanItem(course, matched[index] ?? carried.get(index), carried.has(index)));
};

export const toPlanItem = <T extends ImportCourse>(course: T, row: StoredCourse | undefined, carry: boolean) => {
  const changedFields = row ? Object.entries(course.data).filter(([field, value]) => comparable(row[field]) !== comparable(value)).map(([field]) => field) : [];
  const action: CourseImportAction = !row ? "create" : carry ? "carry" : changedFields.length ? "update" : "unchanged";
  return { course, existing: row, changedFields, action };
};
export type CourseImportPlanItem = ReturnType<typeof toPlanItem<ImportCourse>>;
