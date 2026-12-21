import { parseArgs } from "node:util";
import { fetchCourseSnapshot } from "./fetchCourseSnapshot";

try {
  const { values } = parseArgs({ options: { semester: { type: "string" }, output: { type: "string" } }, strict: true });
  if (!values.semester || !values.output) throw new Error("用法：npm run scrape -- --semester 115-2 --output /private/tmp/courses-115-2.json（僅抓取，不寫 DB）");
  await fetchCourseSnapshot(values.semester, values.output);
} catch (error) {
  console.error(error instanceof Error ? error.message : "課程擷取失敗");
  process.exitCode = 1;
}
