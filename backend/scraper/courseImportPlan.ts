import { createHash } from "node:crypto";
import { courseKey, type ParsedCourse } from "./courseSnapshot";
import { parseCourseIdentityFromUrl } from "../utils/courseIdentity";

export type StoredCourse = Record<string, unknown> & {
  id: number; semester: string; cour_no?: string | null; course_dep_code?: string | null; course_url?: string;
};
const comparable = (value: unknown): string => {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") {
    try { return JSON.stringify(JSON.parse(value)); } catch { return value; }
  }
  return JSON.stringify(value ?? null);
};
export const fingerprint = (rows: unknown) => createHash("sha256").update(JSON.stringify(rows)).digest("hex");

export const buildCourseImportPlan = (courses: ParsedCourse[], existing: StoredCourse[], semester: string) => {
  if (!courses.length || courses.some(course => course.data.semester !== semester)) throw new Error("匯入資料學期不符或為空");
  const byKey = new Map<string, StoredCourse>();
  for (const row of existing.filter(course => course.semester === semester)) {
    const identity = row.cour_no && row.course_dep_code ? row : parseCourseIdentityFromUrl(row.course_url);
    if (!identity) throw new Error(`目標學期既有課程 ${row.id} 缺少識別碼，先處理後再匯入`);
    const key = courseKey({ semester, ...identity });
    if (byKey.has(key)) throw new Error(`資料庫存在重複識別碼：${key}`);
    byKey.set(key, row);
  }
  const seen = new Set<string>();
  return courses.map(course => {
    const key = courseKey(course.data);
    if (seen.has(key)) throw new Error(`快照存在重複識別碼：${key}`);
    seen.add(key);
    const row = byKey.get(key);
    const changedFields = row ? Object.entries(course.data).filter(([field, value]) => comparable(row[field]) !== comparable(value)).map(([field]) => field) : [];
    return { course, existing: row, changedFields, action: row ? (changedFields.length ? "update" : "unchanged") : "create" };
  });
};
