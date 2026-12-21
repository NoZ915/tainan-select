import assert from "node:assert/strict";
import test from "node:test";
import type { Request, Response } from "express";
import { readApiRateLimitConfig } from "../../config/apiRateLimit";
import { createApiRateLimitMiddleware, normalizeRateLimitSource } from "../../middlewares/apiRateLimitMiddleware";

const enabled = () => readApiRateLimitConfig({ API_RATE_LIMIT_MODE: "enforce", API_RATE_LIMIT_TOPOLOGY: "direct-single-process" });
const request = (path = "/courses", ip = "192.0.2.1", method = "GET", userId?: number) => ({
  path, method, socket: { remoteAddress: ip },
  headers: { "x-forwarded-for": "203.0.113.99", "cf-connecting-ip": "203.0.113.99", "x-analytics-client-id": "任意識別碼" },
  ...(userId === undefined ? {} : { user: { id: userId } }),
}) as unknown as Request;

const run = (middleware: ReturnType<typeof createApiRateLimitMiddleware>, req: Request, account = false) => {
  const state = { status: 200, passed: false, headers: {} as Record<string, string>, body: {} as Record<string, unknown> };
  const res = {
    set(headers: Record<string, string>) { Object.assign(state.headers, headers); return this; },
    status(status: number) { state.status = status; return this; },
    json(body: Record<string, unknown>) { state.body = body; return this; },
  } as unknown as Response;
  middleware.source(req, res, () => {
    if (account) middleware.account(req, res, () => { state.passed = true; });
    else state.passed = true;
  });
  return state;
};

test("限流設定預設關閉，啟用須確認單程序直連，拒絕代理及無效門檻", () => {
  assert.equal(readApiRateLimitConfig({}).mode, "off");
  assert.throws(() => readApiRateLimitConfig({ API_RATE_LIMIT_MODE: "yes" }), /API_RATE_LIMIT_MODE/);
  assert.throws(() => readApiRateLimitConfig({ API_RATE_LIMIT_MODE: "enforce" }), /TOPOLOGY/);
  assert.throws(() => readApiRateLimitConfig({ API_RATE_LIMIT_MODE: "enforce", API_RATE_LIMIT_TOPOLOGY: "direct-single-process", TRUST_PROXY_HOPS: "1" }), /TRUST_PROXY_HOPS/);
  for (const value of ["0", "-1", "1.5", "abc", "1000001", "Infinity"]) {
    assert.throws(() => readApiRateLimitConfig({ API_RATE_LIMIT_SOURCE_MAX: value }), /API_RATE_LIMIT_SOURCE_MAX/);
  }
  assert.throws(() => readApiRateLimitConfig({ API_RATE_LIMIT_MAX_KEYS: "100001" }), /MAX_KEYS/);
});

test("來源 IPv4 mapped／IPv6 壓縮寫法共用額度，IPv6 /64 隱私位址不能重置", () => {
  assert.equal(normalizeRateLimitSource("::ffff:192.0.2.1"), normalizeRateLimitSource("192.0.2.1"));
  assert.equal(normalizeRateLimitSource("2001:db8::1"), normalizeRateLimitSource("2001:0db8:0:0:ffff::2"));
  assert.notEqual(normalizeRateLimitSource("2001:db8:1::1"), normalizeRateLimitSource("2001:db8:2::1"));
  assert.equal(normalizeRateLimitSource("invalid"), "unknown");
});

test("課程搜尋含 HEAD／大小寫／尾斜線共用限制，偽造標頭或 Client ID 不重置，窗口後恢復", () => {
  let time = 0;
  const middleware = createApiRateLimitMiddleware({ ...enabled(), searchMax: 2 }, () => time);
  assert.equal(run(middleware, request()).passed, true);
  assert.equal(run(middleware, request("/Courses/", "::ffff:192.0.2.1", "HEAD")).passed, true);
  const req = request();
  req.headers = { "x-forwarded-for": "198.51.100.1", "cf-connecting-ip": "198.51.100.1", "x-analytics-client-id": "另一個識別碼" };
  const rejected = run(middleware, req);
  assert.equal(rejected.status, 429);
  assert.equal(rejected.passed, false);
  assert.equal(rejected.headers["Retry-After"], "60");
  assert.equal(rejected.headers["Cache-Control"], "no-store");
  assert.equal(rejected.body.code, "RATE_LIMITED");
  time = 60_000;
  assert.equal(run(middleware, req).passed, true);
});

test("來源共用額度涵蓋不同路由，輪換來源仍受程序全域額度限制", () => {
  const source = createApiRateLimitMiddleware({ ...enabled(), sourceMax: 2 });
  assert.equal(run(source, request("/reviews/1")).passed, true);
  assert.equal(run(source, request("/users/updateUser", "192.0.2.1", "PATCH")).passed, true);
  assert.equal(run(source, request()).status, 429);
  const global = createApiRateLimitMiddleware({ ...enabled(), globalMax: 2 });
  assert.equal(run(global, request("/courses", "192.0.2.1")).passed, true);
  assert.equal(run(global, request("/courses", "192.0.2.2")).passed, true);
  assert.equal(run(global, request("/courses", "192.0.2.3")).status, 429);
});

test("高成本寫入獨立限額，不把所有 GET 或其他寫入混成相同成本", () => {
  const middleware = createApiRateLimitMiddleware({ ...enabled(), expensiveMax: 1, writeMax: 1 });
  assert.equal(run(middleware, request("/admin/related-posts/google-sync", "192.0.2.1", "POST")).passed, true);
  assert.equal(run(middleware, request("/admin/related-posts/import-dcard-source", "192.0.2.1", "POST")).status, 429);
  assert.equal(run(middleware, request("/reviews/upsertReview", "192.0.2.1", "POST")).passed, true);
  assert.equal(run(middleware, request("/interests/toggleInterest", "192.0.2.1", "POST")).status, 429);
  assert.equal(run(middleware, request("/reviews/1")).passed, true);
});

test("同帳號換來源仍共用帳號額度，不同帳號保持獨立，匿名不產生帳號額度", () => {
  const middleware = createApiRateLimitMiddleware({ ...enabled(), accountMax: 1 });
  assert.equal(run(middleware, request("/reviews/1", "192.0.2.1", "GET", 7), true).passed, true);
  assert.equal(run(middleware, request("/reviews/1", "192.0.2.2", "GET", 7), true).status, 429);
  assert.equal(run(middleware, request("/reviews/1", "192.0.2.2", "GET", 8), true).passed, true);
  assert.equal(run(middleware, request("/reviews/1", "192.0.2.2"), true).passed, true);
});

test("容量滿時拒絕新 key，不讓輪換來源淘汰舊限額；重建程序會重置本機額度", () => {
  const config = { ...enabled(), maxKeys: 3, searchMax: 1 };
  let time = 0;
  const middleware = createApiRateLimitMiddleware(config, () => time);
  assert.equal(run(middleware, request()).passed, true);
  assert.equal(run(middleware, request("/courses", "192.0.2.2")).status, 429);
  assert.equal(run(middleware, request()).status, 429);
  time = 60_000;
  assert.equal(run(middleware, request("/courses", "192.0.2.2")).passed, true);
  assert.equal(run(createApiRateLimitMiddleware(config), request()).passed, true);
});

test("候選門檻：同一校園出口 20 名合成使用者的代表負載可通過", () => {
  const middleware = createApiRateLimitMiddleware(enabled(), () => 0);
  // 每人每分鐘 4 次課程搜尋、4 次其他查詢、2 次寫入；含一般課表／收藏操作。
  for (let user = 1; user <= 20; user++) {
    for (let i = 0; i < 4; i++) {
      assert.equal(run(middleware, request("/courses", "192.0.2.1", "GET", user), true).passed, true);
      assert.equal(run(middleware, request("/reviews/1", "192.0.2.1", "GET", user), true).passed, true);
    }
    for (const path of ["/interests/toggleInterest", "/timetables/1/items"]) {
      assert.equal(run(middleware, request(path, "192.0.2.1", "POST", user), true).passed, true);
    }
  }
});

test("預設關閉及 OPTIONS 不消耗新額度", () => {
  const off = createApiRateLimitMiddleware({ ...enabled(), mode: "off", globalMax: 1 });
  assert.equal(run(off, request()).passed, true);
  assert.equal(run(off, request()).passed, true);
  const on = createApiRateLimitMiddleware({ ...enabled(), globalMax: 1 });
  assert.equal(run(on, request("/courses", "192.0.2.1", "OPTIONS")).passed, true);
  assert.equal(run(on, request()).passed, true);
});
