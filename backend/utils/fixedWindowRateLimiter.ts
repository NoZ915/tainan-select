type RateLimitWindow = {
  count: number;
  windowStartedAt: number;
};

type FixedWindowRateLimiterOptions = {
  windowMs: number;
  maxRequests: number;
  maxSources: number;
};

export type RateLimitDecision = {
  limited: boolean;
  retryAfterSeconds: number;
  reason?: "quota" | "capacity";
};

// 同一 store 共用時間窗長度；只清理到期項目，不淘汰仍有效的額度。
export const createFixedWindowRateLimitStore = ({ windowMs, maxKeys }: {
  windowMs: number;
  maxKeys: number;
}) => {
  for (const value of [windowMs, maxKeys]) {
    if (!Number.isSafeInteger(value) || value <= 0) throw new Error("限流設定必須為正整數");
  }
  const windowsBySource = new Map<string, RateLimitWindow>();
  const retryAfter = (window: RateLimitWindow, now: number) =>
    Math.max(1, Math.ceil((window.windowStartedAt + windowMs - now) / 1000));

  return (source: string, maxRequests: number, now = performance.now()): RateLimitDecision => {
    if (!Number.isSafeInteger(maxRequests) || maxRequests <= 0) throw new Error("限額必須為正整數");
    // 使用單調時鐘；Map 依建立時間排序，避免每次請求掃描整張表。
    for (const [key, window] of windowsBySource) {
      if (now - window.windowStartedAt < windowMs) break;
      windowsBySource.delete(key);
    }
    const existingWindow = windowsBySource.get(source);
    if (!existingWindow) {
      if (windowsBySource.size >= maxKeys) {
        return {
          limited: true, reason: "capacity",
          retryAfterSeconds: retryAfter(windowsBySource.values().next().value!, now),
        };
      }
      windowsBySource.set(source, { count: 1, windowStartedAt: now });
      return { limited: false, retryAfterSeconds: 0 };
    }
    if (existingWindow.count >= maxRequests) {
      return { limited: true, reason: "quota", retryAfterSeconds: retryAfter(existingWindow, now) };
    }
    existingWindow.count += 1;
    return { limited: false, retryAfterSeconds: 0 };
  };
};

export const createFixedWindowRateLimiter = ({ windowMs, maxRequests, maxSources }: FixedWindowRateLimiterOptions) => {
  const consume = createFixedWindowRateLimitStore({ windowMs, maxKeys: maxSources });
  return (source: string, now?: number): boolean => consume(source, maxRequests, now).limited;
};
