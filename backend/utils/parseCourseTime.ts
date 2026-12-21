const PERIOD_ORDER = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "A", "B", "C", "D", "E", "F", "G"] as const;
const PERIOD_ORDER_MAP: Record<string, number> = PERIOD_ORDER.reduce<Record<string, number>>((acc, period, index) => {
  acc[period] = index + 1;
  return acc;
}, {});

const DAY_MAP: Record<string, number> = {
  "一": 1,
  "二": 2,
  "三": 3,
  "四": 4,
  "五": 5,
  "六": 6,
  "日": 7,
};

const ENGLISH_DAY_MAP: Record<string, keyof typeof DAY_MAP> = {
  MON: "一",
  MONDAY: "一",
  TUE: "二",
  TUES: "二",
  TUESDAY: "二",
  WED: "三",
  WEDNESDAY: "三",
  THU: "四",
  THUR: "四",
  THURS: "四",
  THURSDAY: "四",
  FRI: "五",
  FRIDAY: "五",
  SAT: "六",
  SATURDAY: "六",
  SUN: "日",
  SUNDAY: "日",
};

interface CourseScheduleParsed {
  day: number;         // 星期幾（數字 1~7 -> 存進DB用）
  startPeriod: string; // 節次字串（可能是數字或字母）
  span: number;        // 節數長度
}

const PERIOD_SEPARATOR_PATTERN = /[、，,/\-~]/;
const PERIOD_LIST_PATTERN = /^[1-9A-G](?:[、，,/\-~][1-9A-G])*/i;

const extractLeadingPeriodTokens = (sectionAfterMarker: string): string[] => {
  const source = sectionAfterMarker.trim().toUpperCase();
  const periodListMatch = source.match(PERIOD_LIST_PATTERN);
  if (!periodListMatch) return [];

  const expanded = periodListMatch[0].replace(/([1-9A-G])[-~]([1-9A-G])/g, (range, first: string, last: string) => {
    const start = PERIOD_ORDER_MAP[first];
    const end = PERIOD_ORDER_MAP[last];
    return end >= start ? PERIOD_ORDER.slice(start - 1, end).join("、") : range;
  });
  const tokens = expanded.split(PERIOD_SEPARATOR_PATTERN);

  return tokens.filter((token, index, arr) => index === 0 || token !== arr[index - 1]);
};

const normalizeChineseCourseTime = (courseTime: string): string => {
  const chunks = courseTime.split(/(?=星期[一二三四五六日])/);
  const normalizedChunks: string[] = [];

  for (const chunk of chunks) {
    const normalizedChunk = chunk.replace(/\s+/g, "");
    const dayMatch = normalizedChunk.match(/星期([一二三四五六日])/);
    if (!dayMatch) continue;

    // 中文星期決定日期，完整節次優先取自明確的 Period 欄位，不解析前方的英文星期。
    const fullPeriodMatch = normalizedChunk.match(/Period([1-9A-G](?:[、，,/\-~][1-9A-G])*)/i);
    const sectionAfterMarker = fullPeriodMatch?.[1]
      ?? (normalizedChunk.includes("節次") ? normalizedChunk.split("節次")[1] : "");
    const periodTokens = extractLeadingPeriodTokens(sectionAfterMarker);
    if (periodTokens.length === 0) continue;

    normalizedChunks.push(`星期${dayMatch[1]}，節次${periodTokens.join("、")}`);
  }

  return normalizedChunks.join("；");
};

const normalizeEnglishCourseTime = (courseTime: string): string => {
  const normalizedText = courseTime.replace(/\s+/g, "");
  const pattern = /(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tues|Tue|Wed|Thurs|Thur|Thu|Fri|Sat|Sun),?Period([1-9A-G](?:[、，,/\-~][1-9A-G])*)/gi;
  const normalizedChunks: string[] = [];

  for (const match of normalizedText.matchAll(pattern)) {
    const day = ENGLISH_DAY_MAP[match[1].toUpperCase()];
    if (!day) continue;

    const periodTokens = extractLeadingPeriodTokens(match[2]);
    if (periodTokens.length === 0) continue;

    normalizedChunks.push(`星期${day}，節次${periodTokens.join("、")}`);
  }

  return normalizedChunks.join("；");
};

export const normalizeCourseTime = (courseTime?: string): string => {
  if (!courseTime) return "";

  const chineseCourseTime = normalizeChineseCourseTime(courseTime);
  if (chineseCourseTime) return chineseCourseTime;

  const englishCourseTime = normalizeEnglishCourseTime(courseTime);
  if (englishCourseTime) return englishCourseTime;

  return "";
};

export const parseCourseTime = (courseTime?: string): CourseScheduleParsed[] => {
  const normalizedCourseTime = normalizeCourseTime(courseTime);
  if (!normalizedCourseTime) return [];

  // 支援多天（用全形或半形分號分隔）
  const chunks = normalizedCourseTime
    .split(/[；;]/)
    .map((c) => c.trim())
    .filter(Boolean);

  const schedules: CourseScheduleParsed[] = [];

  // 格式：「星期X，節次6、7、A...」
  chunks.forEach((chunk) => {
    const match = chunk.match(/^星期([一二三四五六日])，節次([1-9A-G](?:、[1-9A-G])*)$/i);
    if (!match) return;

    const day = DAY_MAP[match[1]];
    if (!day) return;

    const periods = match[2]
      .split("、")
      .map((p) => p.trim().toUpperCase())
      .filter((p) => Boolean(PERIOD_ORDER_MAP[p]));

    if (periods.length === 0) return;

    const ordered = [...new Set(periods)].sort((a, b) => PERIOD_ORDER_MAP[a] - PERIOD_ORDER_MAP[b]);
    let group: CourseScheduleParsed | undefined;
    for (const period of ordered) {
      if (group && PERIOD_ORDER_MAP[period] === PERIOD_ORDER_MAP[group.startPeriod] + group.span) {
        group.span++;
      } else {
        group = { day, startPeriod: period, span: 1 };
        schedules.push(group);
      }
    }
  });

  return schedules;
};
