import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { formatImportError } from "../../scraper/importErrorMessage";

const captureError = async (action: () => Promise<unknown>) => {
  try {
    await action();
  } catch (error) {
    return error;
  }
  throw new Error("預期會失敗");
};

test("檔案已存在或不存在時，訊息指出路徑與原因", async () => {
  const directory = await mkdtemp(join(tmpdir(), "tainan-import-error-"));
  try {
    const report = join(directory, "report.json");
    await writeFile(report, "{}");
    const existing = await captureError(() => writeFile(report, "{}", { flag: "wx" }));
    assert.equal(formatImportError(existing), `匯入失敗：${report}，檔案已存在，請換檔名`);
    const missing = join(directory, "missing.json");
    const notFound = await captureError(() => import("node:fs/promises").then(fs => fs.readFile(missing)));
    assert.equal(formatImportError(notFound), `匯入失敗：${missing}，檔案或目錄不存在`);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("MySQL 與連線錯誤只輸出錯誤代碼，不帶主機、帳號或 SQL 內容", () => {
  const accessDenied = Object.assign(new Error("Access denied for user 'secret-user'@'10.0.0.8' (using password: YES)"), {
    code: "ER_ACCESS_DENIED_ERROR", errno: 1045, sqlState: "28000", sqlMessage: "Access denied for user 'secret-user'@'10.0.0.8'",
  });
  const refused = Object.assign(new Error("connect ECONNREFUSED 10.0.0.8:3306"), {
    code: "ECONNREFUSED", errno: -61, syscall: "connect", address: "10.0.0.8", port: 3306,
  });
  for (const [error, code] of [[accessDenied, "ER_ACCESS_DENIED_ERROR"], [refused, "ECONNREFUSED"]] as const) {
    const message = formatImportError(error);
    assert.equal(message, `匯入失敗（${code}），請檢查連線、schema 與權限；不輸出敏感錯誤內容`);
    assert.doesNotMatch(message, /secret-user|10\.0\.0\.8|3306/);
  }
});

test("一般錯誤沿用原訊息", () => {
  assert.equal(formatImportError(new Error("連線檔 DB_NAME 與指定資料庫不符")), "連線檔 DB_NAME 與指定資料庫不符");
  assert.equal(formatImportError("非 Error"), "匯入失敗");
});

test("匯入指令遇到不存在的快照時指出快照路徑，不連線資料庫", () => {
  const snapshot = join(tmpdir(), `tainan-missing-snapshot-${process.pid}.json`);
  const result = spawnSync(process.execPath, ["--import", "tsx", "scraper/importCourseSnapshot.ts", "--snapshot", snapshot,
    "--semester", "115-2", "--env-file", ".env.example", "--target", "local", "--expect-database", "x",
    "--report", join(tmpdir(), `tainan-unused-report-${process.pid}.json`)], {
    cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8", timeout: 30_000,
  });
  assert.equal(result.status, 1);
  assert.equal(result.stderr.trim(), `匯入失敗：${snapshot}，檔案或目錄不存在`);
});
