import assert from "node:assert/strict";
import test from "node:test";
import type { AddressInfo } from "node:net";
import jwt from "jsonwebtoken";
import { readRuntimeConfig } from "../../config/runtime";

const environment = {
  NODE_ENV: "production", GOOGLE_CLIENT_ID: "rate-test-client", GOOGLE_CLIENT_SECRET: "rate-test-secret",
  JWT_SECRET: "rate-test-jwt", FRONTEND_BASE_URL: "https://frontend.example.com", BACKEND_BASE_URL: "https://api.example.com/api",
  DB_HOST: "isolated-db.invalid", DB_PORT: "3306", DB_USERNAME: "test", DB_PASSWORD: "test", DB_NAME: "test",
  API_RATE_LIMIT_MODE: "enforce", API_RATE_LIMIT_TOPOLOGY: "direct-single-process", TRUST_PROXY_HOPS: "0",
};
Object.assign(process.env, environment);
const { createApp } = await import("../../app");
const { default: CourseService } = await import("../../services/courseService");
const { default: UserService } = await import("../../services/userService");
const { default: AdminRelatedPostService } = await import("../../services/adminRelatedPostService");
const config = readRuntimeConfig(environment);

const listen = async (app: ReturnType<typeof createApp>, t: test.TestContext) => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

test("實際 app：搜尋超量在 DB 前拒絕，偽造 XFF／Client ID／HEAD 不繞過，health／靜態／OPTIONS 可用", async (t) => {
  const calls = t.mock.method(CourseService, "getAllCourses", async () => ({ courses: [], total: 0 }));
  const base = await listen(createApp({ ...config, apiRateLimit: { ...config.apiRateLimit, searchMax: 1 } }), t);
  assert.equal((await fetch(`${base}/api/courses?search=first`)).status, 200);
  const blocked = await fetch(`${base}/api/courses?search=changed`, { headers: {
    Origin: config.frontendBaseUrl, "X-Forwarded-For": "198.51.100.1", "CF-Connecting-IP": "198.51.100.2",
    "X-Analytics-Client-Id": "550e8400-e29b-41d4-a716-446655440000",
  } });
  assert.equal(blocked.status, 429);
  assert.equal(calls.mock.callCount(), 1);
  assert.equal((await blocked.json()).code, "RATE_LIMITED");
  assert.match(blocked.headers.get("retry-after")!, /^\d+$/);
  assert.match(blocked.headers.get("access-control-expose-headers")!, /Retry-After/i);
  assert.equal(blocked.headers.get("access-control-allow-origin"), config.frontendBaseUrl);
  assert.equal((await fetch(`${base}/api/courses`, { method: "HEAD" })).status, 429);
  assert.equal((await fetch(`${base}/health`)).status, 200);
  assert.equal((await fetch(`${base}/avatars/1.png`)).status, 200);
  assert.equal((await fetch(`${base}/api/courses`, { method: "OPTIONS", headers: {
    Origin: config.frontendBaseUrl, "Access-Control-Request-Method": "GET",
  } })).status, 204);
});

test("實際 app：高成本管理端仍驗 JWT／session／管理員，超量不再進入服務", async (t) => {
  const app = createApp({ ...config, apiRateLimit: { ...config.apiRateLimit, expensiveMax: 10, accountMax: 2 } });
  let admin = false;
  const users = t.mock.method(UserService, "getUserById", async () => ({ is_admin: admin }) as never);
  const sync = t.mock.method(AdminRelatedPostService, "syncGoogleResults", async () => ({}) as never);
  const base = await listen(app, t);
  const token = jwt.sign({ id: 7, uuid: "test", sub: "test" }, environment.JWT_SECRET, { algorithm: "HS256" });
  const path = `${base}/api/admin/related-posts/google-sync`;
  assert.equal((await fetch(path, { method: "POST" })).status, 401);
  assert.equal((await fetch(path, { method: "POST", headers: { Authorization: "Bearer forged" } })).status, 401);
  assert.equal((await fetch(path, { method: "POST", headers: { Authorization: `Bearer ${token}`, "X-Expected-Session-Scope": "session:wrong" } })).status, 409);
  const headers = { Authorization: `Bearer ${token}` };
  assert.equal((await fetch(path, { method: "POST", headers })).status, 403);
  admin = true;
  assert.equal((await fetch(path, { method: "POST", headers })).status, 200);
  const lookups = users.mock.callCount();
  assert.equal((await fetch(path, { method: "POST", headers })).status, 429);
  assert.equal(users.mock.callCount(), lookups);
  assert.equal(sync.mock.callCount(), 1);
});

test("實際 app：來源額度在 JSON parse 前攔截；維修優先且關閉可回復", async (t) => {
  const base = await listen(createApp({ ...config, apiRateLimit: { ...config.apiRateLimit, sourceMax: 1 } }), t);
  assert.equal((await fetch(`${base}/api/auth/checkStatus`)).status, 200);
  assert.equal((await fetch(`${base}/api/reviews/upsertReview`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "invalid json",
  })).status, 429);
  const maintenance = await listen(createApp({ ...config, maintenanceMode: true, apiRateLimit: { ...config.apiRateLimit, globalMax: 1 } }), t);
  assert.equal((await fetch(`${maintenance}/api/courses`)).status, 503);
  assert.equal((await fetch(`${maintenance}/api/courses`)).status, 503);
  const off = await listen(createApp({ ...config, apiRateLimit: { ...config.apiRateLimit, mode: "off", sourceMax: 1 } }), t);
  assert.equal((await fetch(`${off}/api/auth/checkStatus`)).status, 200);
  assert.equal((await fetch(`${off}/api/auth/checkStatus`)).status, 200);
});

test("既有 OAuth／訪客快照限額仍生效，429 提供保守重試時間", async (t) => {
  const base = await listen(createApp(config), t);
  for (let i = 0; i < 10; i++) {
    const response = await fetch(`${base}/api/auth/google?owner=rate-limit-test-owner-${i}`, { redirect: "manual" });
    assert.equal(response.status, 302);
  }
  const oauth = await fetch(`${base}/api/auth/google?owner=rate-limit-test-owner-over`, { redirect: "manual" });
  assert.equal(oauth.status, 429);
  assert.equal(oauth.headers.get("retry-after"), "60");
  // 無效輸入在 controller 驗證即拒絕，不呼叫 DB；仍應計入既有路由額度。
  for (let i = 0; i < 30; i++) {
    assert.equal((await fetch(`${base}/api/timetable-analytics/guest-snapshot`, { method: "PUT" })).status, 400);
  }
  const snapshot = await fetch(`${base}/api/timetable-analytics/guest-snapshot`, { method: "PUT" });
  assert.equal(snapshot.status, 429);
  assert.equal(snapshot.headers.get("retry-after"), "60");
});
