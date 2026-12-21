import type { Request, RequestHandler, Response } from "express";
import { createHmac, randomBytes } from "node:crypto";
import { isIP } from "node:net";
import type { ApiRateLimitConfig } from "../config/apiRateLimit";
import { createFixedWindowRateLimitStore, type RateLimitDecision } from "../utils/fixedWindowRateLimiter";

export const normalizeRateLimitSource = (address?: string): string => {
  if (!address || !isIP(address)) return "unknown";
  if (isIP(address) === 4) return address;
  // URL 將 IPv6 展開寫法正規化；mapped IPv4 與原生 IPv4 共用額度。
  let canonical: string;
  try { canonical = new URL(`http://[${address}]/`).hostname.slice(1, -1); }
  catch { return "unknown"; }
  const mapped = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(canonical);
  if (mapped) {
    const high = parseInt(mapped[1], 16), low = parseInt(mapped[2], 16);
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  const [left, right] = canonical.split("::");
  const head = left ? left.split(":") : [];
  const tail = right ? right.split(":") : [];
  const words = canonical.includes("::") ? [...head, ...Array(8 - head.length - tail.length).fill("0"), ...tail] : head;
  // 同一 /64 共用，避免 IPv6 隱私位址輪換即可重置額度。
  return `${words.slice(0, 4).map((word: string) => parseInt(word, 16).toString(16)).join(":")}::/64`;
};

type Policy = "read" | "search" | "write" | "expensive";
const policyFor = (req: Request): Policy => {
  const path = req.path.toLowerCase().replace(/\/+$/, "") || "/";
  const read = req.method === "GET" || req.method === "HEAD";
  if (read) return path === "/courses" ? "search" : "read";
  if (path.startsWith("/admin/") || /^\/timetables\/[^/]+\/items\/(swap|batch-from-interests)$/.test(path)) {
    return "expensive";
  }
  return "write";
};

export const sendRateLimitResponse = (res: Response, decision: RateLimitDecision): void => {
  res.set({ "Retry-After": String(decision.retryAfterSeconds), "Cache-Control": "no-store" })
    .status(429).json({ code: "RATE_LIMITED", message: "請求過於頻繁，請稍後再試。", retryAfterSeconds: decision.retryAfterSeconds });
};

export const createApiRateLimitMiddleware = (config: ApiRateLimitConfig, now = () => performance.now()) => {
  const consume = createFixedWindowRateLimitStore({ windowMs: config.windowMs, maxKeys: config.maxKeys });
  const secret = randomBytes(32);
  const policyByRequest = new WeakMap<Request, Policy>();
  const maxFor = (policy: Policy) => config[`${policy}Max`];
  const check = (rules: [string, number][], res: Response): boolean => {
    const timestamp = now();
    for (const [key, max] of rules) {
      const decision = consume(key, max, timestamp);
      if (decision.limited) { sendRateLimitResponse(res, decision); return true; }
    }
    return false;
  };
  const source: RequestHandler = (req, res, next) => {
    if (config.mode === "off" || req.method === "OPTIONS") { next(); return; }
    const policy = policyFor(req);
    policyByRequest.set(req, policy);
    const sourceKey = createHmac("sha256", secret).update(normalizeRateLimitSource(req.socket.remoteAddress)).digest("hex");
    if (check([
      ["global", config.globalMax],
      [`source:${sourceKey}`, config.sourceMax],
      [`source:${sourceKey}:${policy}`, maxFor(policy)],
    ], res)) return;
    next();
  };
  // 僅由 authenticateJWT 成功後呼叫，不把 cookie／Client ID 當成已驗證帳號。
  const account: RequestHandler = (req, res, next) => {
    const policy = policyByRequest.get(req);
    if (!policy || !req.user) { next(); return; }
    if (check([
      [`account:${req.user.id}`, config.accountMax],
      [`account:${req.user.id}:${policy}`, maxFor(policy)],
    ], res)) return;
    next();
  };
  return { source, account };
};

export const limitAuthenticatedApiRequests: RequestHandler = (req, res, next) => {
  const limit: RequestHandler | undefined = req.app.locals.apiAccountRateLimit;
  if (limit) limit(req, res, next);
  else next();
};
