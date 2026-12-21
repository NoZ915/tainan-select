import { parseArgs } from "node:util";
import { fetchEwantSnapshot } from "./ewantSnapshot";

try {
  const { values } = parseArgs({ options: { semester: { type: "string" }, output: { type: "string" } }, strict: true });
  if (!values.semester || !values.output) throw new Error("用法：npm run scrape:ewant -- --semester 115-2 --output <快照路徑>（僅抓取，不寫 DB）");
  await fetchEwantSnapshot(values.semester, values.output);
} catch (error) {
  console.error(error instanceof Error ? error.message : "EWANT 課程擷取失敗");
  process.exitCode = 1;
}
