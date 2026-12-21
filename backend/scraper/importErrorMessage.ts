const fileErrorReasons: Record<string, string> = {
  ENOENT: "檔案或目錄不存在",
  EEXIST: "檔案已存在，請換檔名",
  EACCES: "沒有檔案權限",
  EPERM: "沒有檔案權限",
  EISDIR: "路徑是目錄，不是檔案",
};

// 檔案錯誤帶 path，可直接指出路徑；MySQL 與連線錯誤可能含主機、帳號或 SQL 參數，只輸出錯誤代碼。
export const formatImportError = (error: unknown) => {
  const { code, path } = (error ?? {}) as { code?: unknown; path?: unknown };
  if (typeof code === "string" && typeof path === "string") {
    return `匯入失敗：${path}，${fileErrorReasons[code] ?? `檔案操作失敗（${code}）`}`;
  }
  if (typeof code === "string") return `匯入失敗（${code}），請檢查連線、schema 與權限；不輸出敏感錯誤內容`;
  return error instanceof Error ? error.message : "匯入失敗";
};
