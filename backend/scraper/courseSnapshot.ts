import * as cheerio from "cheerio";
import { parseCourseListPage, type CourseListItem } from "./parseCourseList";
import { parseCourseIdentityFromUrl } from "../utils/courseIdentity";
import { normalizeCourseTime, parseCourseTime } from "../utils/parseCourseTime";
import { normalizeCourseType } from "../utils/normalizeCourseType";
import { extractClassName, parseGradesFromClassName, parseGraduateLevelsFromClassName } from "../utils/parseCourseClass";

export type CourseSnapshot = {
  version: 1;
  semester: string;
  fetchedAt: string;
  listHtml: string;
  details: { url: string; html: string }[];
};

const compact = (text: string) => text.replace(/\s+/g, "");
export const semesterFromText = (text: string): string => {
  const match = text.match(/(\d{3})\s*學年度\s*第\s*([12])\s*學期/);
  if (!match) throw new Error("無法確認來源學期");
  return `${match[1]}-${match[2]}`;
};

export const validateCourseUrl = (url: string, semester: string) => {
  const parsed = new URL(url);
  const [year, term] = semester.split("-");
  const identity = parseCourseIdentityFromUrl(url);
  if (parsed.origin !== "https://ecourse.nutn.edu.tw" || parsed.pathname !== "/public/tea_preview_detail.aspx"
    || parsed.searchParams.get("syear") !== year || parsed.searchParams.get("term") !== term
    || !identity || !/^\d+$/.test(identity.cour_no) || !/^\d+$/.test(identity.course_dep_code)) {
    throw new Error(`課程網址或學期不符：${url}`);
  }
  return identity;
};

export const parseCourseDetail = (course: CourseListItem, html: string) => {
  const identity = validateCourseUrl(course.courseURL, course.semester);
  const $ = cheerio.load(html);
  const read = (id: string, label: string) => {
    const element = $(`#${id}`);
    if (element.length !== 1 || !compact(element.closest("td").prev("td").text()).includes(label)) {
      throw new Error(`${course.courseName}：${id} 欄位標籤改變或遺失`);
    }
    const copy = element.clone();
    copy.find("br").replaceWith("\n");
    return copy.text().trim();
  };
  if (semesterFromText(read("Label1", "開課年度學期")) !== course.semester
    || compact(read("Label2", "課程電腦代號")) !== identity.cour_no
    || compact(read("Label3", "課程名稱")) !== compact(course.courseName)
    || compact(read("Label4", "授課老師")) !== compact(course.instructor)) {
    throw new Error(`${course.courseName}：列表與詳情的學期、代碼、課名或教師不一致`);
  }
  const credit = read("Label14", "學分數/時數");
  if (!/^\d+$/.test(course.creditHours) || Number(credit) !== Number(course.creditHours)) {
    throw new Error(`${course.courseName}：學分不一致或非整數，需先確認資料格式`);
  }
  const rawTime = read("Label10", "上課時間");
  const courseTime = normalizeCourseTime(rawTime);
  if (rawTime && !courseTime && !/^(未定|未排|另訂|另行公告|無|TBA)$/i.test(compact(rawTime))) {
    throw new Error(`${course.courseName}：無法解析上課時間 ${rawTime}`);
  }
  const className = extractClassName(read("Label5", "開課班級"));
  const courseType = normalizeCourseType(read("Label16", "必(選)修"));
  if (!["必修", "選修", "必選修"].includes(courseType)) throw new Error(`${course.courseName}：未知必選修類型`);
  const data = {
    semester: course.semester, academy: course.academy, department: course.department,
    course_name: course.courseName, instructor: course.instructor, instructor_url: course.instructorURL,
    course_url: course.courseURL, ...identity, credit_hours: Number(course.creditHours),
    course_time: courseTime, course_room: read("Label11", "上課教室"), course_type: courseType,
    class_name: className, grades: className ? parseGradesFromClassName(className) : null,
    graduate_levels: className ? parseGraduateLevelsFromClassName(className) : null,
  };
  const lengths = { department: 100, academy: 100, course_name: 255, instructor: 100, instructor_url: 255,
    course_room: 50, course_time: 100, class_name: 100, cour_no: 20, course_dep_code: 20 };
  for (const [field, max] of Object.entries(lengths)) {
    if (String(data[field as keyof typeof data] ?? "").length > max) throw new Error(`${course.courseName}：${field} 超過資料庫長度`);
  }
  return { data, schedules: parseCourseTime(courseTime), rawTime };
};

export type ParsedCourse = ReturnType<typeof parseCourseDetail>;
export const courseKey = (course: { semester: string; cour_no?: string | null; course_dep_code?: string | null }) =>
  `${course.semester}:${course.course_dep_code}:${course.cour_no}`;

export const parseSnapshot = (snapshot: CourseSnapshot, expectedSemester: string): ParsedCourse[] => {
  if (snapshot.version !== 1 || !/^\d{3}-[12]$/.test(expectedSemester) || snapshot.semester !== expectedSemester
    || typeof snapshot.listHtml !== "string" || !Array.isArray(snapshot.details)) throw new Error("快照格式或指定學期不符");
  const list = parseCourseListPage(snapshot.listHtml);
  if (!list.length || list.some(course => course.semester !== expectedSemester) || list.length !== snapshot.details.length) {
    throw new Error("快照列表與詳情數量或學期不符");
  }
  const details = new Map(snapshot.details.map(detail => [detail.url, detail.html]));
  if (details.size !== list.length) throw new Error("快照含重複課程網址");
  const keys = new Set<string>();
  return list.map(course => {
    const html = details.get(course.courseURL);
    if (typeof html !== "string") throw new Error("缺少課程詳情");
    const parsed = parseCourseDetail(course, html);
    const key = courseKey(parsed.data);
    if (keys.has(key)) throw new Error(`重複的開課識別碼：${key}`);
    keys.add(key);
    return parsed;
  });
};
