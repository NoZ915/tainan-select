import assert from "node:assert/strict";
import test from "node:test";
import { CourseViewSourceService } from "../../services/courseViewSourceService";

const input = { userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)", remoteAddress: "192.0.2.1" };
const resolver = (overrides = {}) => ({
  reverse: async () => ["crawl.googlebot.com"],
  resolve4: async () => ["192.0.2.1"],
  resolve6: async () => ["2001:db8::1"],
  cancel: () => {},
  ...overrides,
});

test("一般 UA 與缺少來源保留未確認，不查 DNS 或宣稱真人", async () => {
  const service = new CourseViewSourceService({ createResolver: () => { throw new Error("不可查 DNS"); } });
  assert.equal((await service.classify({ userAgent: "Mozilla/5.0" })).source_category, "unknown");
  const claimed = await service.classify({ userAgent: input.userAgent });
  assert.equal(claimed.source_category, "claimed_bot");
  assert.equal(claimed.source_reason, "no_socket_ip");
});

test("三種爬蟲均須正反向 DNS 相符才標為已驗證", async () => {
  for (const [ua, host, name] of [
    ["Googlebot/2.1", "crawl.googlebot.com.", "googlebot"],
    ["bingbot/2.0", "crawler.search.msn.com", "bingbot"],
    ["AhrefsBot/7.0", "crawler.ahrefs.net", "ahrefsbot"],
    ["AhrefsBot/7.0", "crawler.ahrefs.com", "ahrefsbot"],
  ]) {
    const service = new CourseViewSourceService({ createResolver: () => resolver({ reverse: async () => [host] }) });
    const source = await service.classify({ ...input, userAgent: ua });
    assert.equal(source.source_category, "verified_bot");
    assert.equal(source.source_reason, "fcrdns_match");
    assert.equal(source.source_crawler, name);
    assert.equal(source.source_version, "fcrdns-v1");
    assert.ok(source.source_checked_at instanceof Date);
    assert.equal(JSON.stringify(source).includes(input.remoteAddress), false);
  }
});

test("偽造網域、跨爬蟲網域與不同正向 IP 皆只保留自稱", async () => {
  for (const host of ["evilgooglebot.com", "crawl.googlebot.com.evil.test", "crawl.search.msn.com", "crawl.googlebot.com"]) {
    const service = new CourseViewSourceService({ createResolver: () => resolver({
      reverse: async () => [host], resolve4: async () => ["192.0.2.2"],
    }) });
    assert.equal((await service.classify(input)).source_category, "claimed_bot");
  }
});

test("IPv4 mapped IPv6 與 IPv6 壓縮格式可正規化比對", async () => {
  const service = new CourseViewSourceService({ createResolver: () => resolver() });
  assert.equal((await service.classify({ ...input, remoteAddress: "::ffff:192.0.2.1" })).source_category, "verified_bot");
  assert.equal((await service.classify({ ...input, remoteAddress: "2001:0db8:0:0:0:0:0:1" })).source_category, "verified_bot");
  assert.equal((await service.classify({ ...input, remoteAddress: "invalid" })).source_reason, "no_socket_ip");
});

test("DNS 錯誤與逾時回退自稱，逾時取消查詢且仍可繼續分類", async () => {
  const failed = new CourseViewSourceService({ createResolver: () => resolver({ reverse: async () => { throw new Error("DNS"); } }) });
  assert.equal((await failed.classify(input)).source_reason, "dns_error");
  let cancelled = 0;
  const slow = new CourseViewSourceService({ timeoutMs: 5, createResolver: () => resolver({
    reverse: () => new Promise<string[]>(() => {}), cancel: () => { cancelled++; },
  }) });
  assert.equal((await slow.classify(input)).source_reason, "dns_timeout");
  assert.equal(cancelled, 1);
  assert.equal((await slow.classify(input)).source_category, "claimed_bot");
});

test("同 IP 合併查詢、不同 IP 在併發額滿時立即回退", async () => {
  let finish!: (hosts: string[]) => void;
  let calls = 0;
  const service = new CourseViewSourceService({ maxConcurrent: 1, createResolver: () => {
    calls++;
    return resolver({ reverse: () => new Promise<string[]>((resolve) => { finish = resolve; }) });
  } });
  const first = service.classify(input);
  const same = service.classify(input);
  assert.equal((await service.classify({ ...input, remoteAddress: "192.0.2.2" })).source_reason, "verifier_busy");
  finish(["crawl.googlebot.com"]);
  assert.equal((await first).source_category, "verified_bot");
  assert.equal((await same).source_category, "verified_bot");
  assert.equal(calls, 1);
});

test("快取容量有界、成功一小時過期，失敗一分鐘後重驗", async () => {
  let now = 1_000;
  let calls = 0;
  const service = new CourseViewSourceService({ now: () => now, maxCacheEntries: 1, createResolver: () => {
    calls++;
    return resolver();
  } });
  await service.classify(input);
  await service.classify(input);
  assert.equal(calls, 1);
  now += 3_600_000;
  await service.classify(input);
  assert.equal(calls, 2);
  await service.classify({ ...input, remoteAddress: "192.0.2.2" });
  await service.classify(input);
  assert.equal(calls, 4);
  const failed = { ...input, remoteAddress: "192.0.2.2" };
  await service.classify(failed);
  await service.classify(failed);
  assert.equal(calls, 5);
  now += 60_000;
  await service.classify(failed);
  assert.equal(calls, 6);
});
