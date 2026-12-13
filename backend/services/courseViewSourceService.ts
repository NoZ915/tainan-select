import { Resolver } from "node:dns/promises";
import { createHmac, randomBytes } from "node:crypto";
import { isIP } from "node:net";

export type CourseViewSource = {
  source_category: "unknown" | "claimed_bot" | "verified_bot";
  source_crawler: string | null;
  source_reason: string;
  source_version: string;
  source_checked_at: Date;
};

type DnsResolver = {
  reverse(ip: string): Promise<string[]>;
  resolve4(host: string): Promise<string[]>;
  resolve6(host: string): Promise<string[]>;
  cancel(): void;
};
type SourceInput = { userAgent?: string; remoteAddress?: string };

const crawlers = [
  { name: "googlebot", pattern: /\bGooglebot(?:[-/;\s)]|$)/i, suffixes: ["googlebot.com"] },
  { name: "bingbot", pattern: /\bbingbot(?:[/;\s)]|$)/i, suffixes: ["search.msn.com"] },
  { name: "ahrefsbot", pattern: /\bAhrefsBot(?:[/;\s)]|$)/i, suffixes: ["ahrefs.com", "ahrefs.net"] },
];

const normalizeIp = (value: string): string | null => {
  if (!isIP(value)) return null;
  if (isIP(value) === 4) return value;
  const normalized = new URL(`http://[${value}]/`).hostname.slice(1, -1);
  const mapped = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(normalized);
  if (!mapped) return normalized;
  const high = parseInt(mapped[1], 16);
  const low = parseInt(mapped[2], 16);
  return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
};

// 只接受 socket 對端；可信代理來源須由 #123 建立邊界後另行接入。
export class CourseViewSourceService {
  private cacheSecret = randomBytes(32);
  private cache = new Map<string, { result: CourseViewSource; expiresAt: number }>();
  private pending = new Map<string, Promise<CourseViewSource>>();

  constructor(private options: {
    createResolver?: () => DnsResolver;
    now?: () => number;
    timeoutMs?: number;
    maxConcurrent?: number;
    maxCacheEntries?: number;
  } = {}) {}

  async classify({ userAgent, remoteAddress }: SourceInput): Promise<CourseViewSource> {
    const now = this.options.now ?? Date.now;
    const crawler = crawlers.find((candidate) => candidate.pattern.test((userAgent ?? "").slice(0, 2048)));
    const result = (reason: string, verified = false): CourseViewSource => ({
      source_category: verified ? "verified_bot" : crawler ? "claimed_bot" : "unknown",
      source_crawler: crawler?.name ?? null,
      source_reason: reason,
      source_version: "fcrdns-v1",
      source_checked_at: new Date(now()),
    });
    if (!crawler) return result("no_known_crawler_ua");
    const ip = remoteAddress ? normalizeIp(remoteAddress) : null;
    if (!ip) return result("no_socket_ip");
    const key = createHmac("sha256", this.cacheSecret).update(`${crawler.name}:${ip}`).digest("hex");
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > now()) return { ...cached.result };
    this.cache.delete(key);
    const pending = this.pending.get(key);
    if (pending) return { ...await pending };
    if (this.pending.size >= (this.options.maxConcurrent ?? 8)) return result("verifier_busy");

    const resolver = (this.options.createResolver ?? (() => new Resolver()))();
    const verify = async (): Promise<CourseViewSource> => {
      const hosts = (await resolver.reverse(ip)).slice(0, 8);
      for (const host of hosts) {
        const hostname = host.toLowerCase().replace(/\.$/, "");
        if (!crawler.suffixes.some((suffix) => hostname.endsWith(`.${suffix}`))) continue;
        const addresses = isIP(ip) === 4
          ? await resolver.resolve4(hostname)
          : await resolver.resolve6(hostname);
        if (addresses.some((address) => normalizeIp(address) === ip)) return result("fcrdns_match", true);
      }
      return result("fcrdns_mismatch");
    };
    const task = (async () => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const outcome = await Promise.race([
          verify().catch(() => result("dns_error")),
          new Promise<CourseViewSource>((resolve) => {
            timer = setTimeout(() => {
              resolve(result("dns_timeout"));
              resolver.cancel();
            }, this.options.timeoutMs ?? 250);
          }),
        ]);
        // 過期即重驗，失敗短暫快取；不保存原始 IP／UA 到資料庫或日誌。
        const ttl = outcome.source_category === "verified_bot" ? 60 * 60_000 : 60_000;
        for (const [entryKey, entry] of this.cache) {
          if (entry.expiresAt <= now()) this.cache.delete(entryKey);
        }
        if (this.cache.size >= (this.options.maxCacheEntries ?? 2048)) {
          this.cache.delete(this.cache.keys().next().value!);
        }
        this.cache.set(key, { result: outcome, expiresAt: now() + ttl });
        return { ...outcome };
      } finally {
        if (timer) clearTimeout(timer);
        this.pending.delete(key);
      }
    })();
    this.pending.set(key, task);
    return task;
  }
}

export default new CourseViewSourceService();
