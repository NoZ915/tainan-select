export const readApiRateLimitConfig = (environment: NodeJS.ProcessEnv = process.env) => {
  const mode = environment.API_RATE_LIMIT_MODE ?? "off";
  if (mode !== "off" && mode !== "enforce") throw new Error("API_RATE_LIMIT_MODE 必須為 off 或 enforce");
  const readPositiveInteger = (name: string, fallback: number, max: number): number => {
    const value = environment[name] ?? String(fallback);
    const parsed = Number(value);
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
      throw new Error(`${name} 必須為 1 至 ${max} 的整數`);
    }
    return parsed;
  };
  if (mode === "enforce") {
    if (environment.API_RATE_LIMIT_TOPOLOGY !== "direct-single-process") {
      throw new Error("API_RATE_LIMIT_TOPOLOGY 須確認為 direct-single-process；代理或多程序部署尚未支援");
    }
    if (Number(environment.TRUST_PROXY_HOPS ?? "0") !== 0) {
      throw new Error("API_RATE_LIMIT_MODE=enforce 暫不支援 TRUST_PROXY_HOPS；須先完成 #123 可信來源整合");
    }
  }
  // 候選值僅經本機合成負載驗證；正式啟用前須另核對拓樸與實際負載。
  return {
    mode,
    windowMs: readPositiveInteger("API_RATE_LIMIT_WINDOW_MS", 60_000, 3_600_000),
    maxKeys: readPositiveInteger("API_RATE_LIMIT_MAX_KEYS", 20_000, 100_000),
    globalMax: readPositiveInteger("API_RATE_LIMIT_GLOBAL_MAX", 6_000, 1_000_000),
    sourceMax: readPositiveInteger("API_RATE_LIMIT_SOURCE_MAX", 600, 1_000_000),
    accountMax: readPositiveInteger("API_RATE_LIMIT_ACCOUNT_MAX", 240, 1_000_000),
    readMax: readPositiveInteger("API_RATE_LIMIT_READ_MAX", 240, 1_000_000),
    searchMax: readPositiveInteger("API_RATE_LIMIT_SEARCH_MAX", 120, 1_000_000),
    writeMax: readPositiveInteger("API_RATE_LIMIT_WRITE_MAX", 60, 1_000_000),
    expensiveMax: readPositiveInteger("API_RATE_LIMIT_EXPENSIVE_MAX", 6, 1_000_000),
  };
};

export type ApiRateLimitConfig = ReturnType<typeof readApiRateLimitConfig>;
