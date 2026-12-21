import assert from "node:assert/strict";
import test from "node:test";
import { createFixedWindowRateLimiter, createFixedWindowRateLimitStore } from "../../utils/fixedWindowRateLimiter";

test("固定時間窗超過來源請求上限後拒絕", () => {
  const isRateLimited = createFixedWindowRateLimiter({
    windowMs: 1_000,
    maxRequests: 2,
    maxSources: 10,
  });

  assert.equal(isRateLimited("source-a", 0), false);
  assert.equal(isRateLimited("source-a", 1), false);
  assert.equal(isRateLimited("source-a", 2), true);
  assert.equal(isRateLimited("source-b", 2), false);
});

test("固定時間窗到期後重新計數", () => {
  const isRateLimited = createFixedWindowRateLimiter({
    windowMs: 1_000,
    maxRequests: 1,
    maxSources: 10,
  });

  assert.equal(isRateLimited("source-a", 0), false);
  assert.equal(isRateLimited("source-a", 1), true);
  assert.equal(isRateLimited("source-a", 1_000), false);
});

test("來源在全域清理後才建立仍會依自己的窗口重設", () => {
  const isRateLimited = createFixedWindowRateLimiter({
    windowMs: 1_000,
    maxRequests: 1,
    maxSources: 10,
  });

  assert.equal(isRateLimited("cleanup-anchor", 0), false);
  assert.equal(isRateLimited("source-a", 500), false);
  assert.equal(isRateLimited("source-a", 501), true);
  assert.equal(isRateLimited("source-a", 1_500), false);
});

test("容量滿時拒絕新來源，不淘汰仍有效來源，過期可恢復", () => {
  const isRateLimited = createFixedWindowRateLimiter({
    windowMs: 1_000,
    maxRequests: 1,
    maxSources: 1,
  });

  assert.equal(isRateLimited("source-a", 0), false);
  assert.equal(isRateLimited("source-b", 1), true);
  assert.equal(isRateLimited("source-a", 2), true);
  assert.equal(isRateLimited("source-b", 1_000), false);
});

test("限額與容量拒絕都有有效重試秒數，反覆拒絕不延長原窗口", () => {
  const consume = createFixedWindowRateLimitStore({ windowMs: 2_500, maxKeys: 1 });
  assert.equal(consume("a", 1, 0).limited, false);
  assert.deepEqual(consume("a", 1, 1), { limited: true, reason: "quota", retryAfterSeconds: 3 });
  assert.deepEqual(consume("b", 1, 1_500), { limited: true, reason: "capacity", retryAfterSeconds: 1 });
  assert.equal(consume("a", 1, 2_499).limited, true);
  assert.equal(consume("a", 1, 2_500).limited, false);
});
