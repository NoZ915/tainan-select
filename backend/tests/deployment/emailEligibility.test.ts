import assert from "node:assert/strict";
import test from "node:test";

Object.assign(process.env, {
  NODE_ENV: "production", GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret",
  JWT_SECRET: "test-jwt-secret", ALLOWED_EMAIL_DOMAIN: "gm2.nutn.edu.tw",
  FRONTEND_BASE_URL: "https://frontend.invalid", BACKEND_BASE_URL: "https://api.invalid/api",
  DB_HOST: "isolated-db.invalid", DB_PORT: "3306", DB_USERNAME: "test-user",
  DB_PASSWORD: "test-password", DB_NAME: "test-db",
});

await import("../../utils/passport");
const { default: passport } = await import("passport");
const { default: userService } = await import("../../services/userService");
const { default: whitelistService } = await import("../../services/whitelistService");
const { default: db } = await import("../../models/index");

// 直接呼叫已註冊策略的身份驗證回呼，保留實際網域／白名單邏輯；不交換 Google token。
const strategy = (passport as unknown as {
  _strategy: (name: string) => {
    _verify: (
      accessToken: string, refreshToken: string, profile: unknown,
      done: (error: unknown, user?: unknown) => void,
    ) => Promise<void>;
  };
})._strategy("google");

const verifyProfile = async (email: string) => {
  let completed = false;
  let result: unknown;
  await strategy._verify("", "", { _json: { sub: "synthetic-google-sub", email } }, (error, user) => {
    assert.ifError(error);
    completed = true;
    result = user;
  });
  assert.equal(completed, true);
  return result;
};

test("Google 登入資格：區分學校帳號與白名單，不需真實學校信箱", async (t) => {
  t.mock.method(db.sequelize, "query", async () => {
    throw new Error("身份資格測試不得連線資料庫");
  });
  t.after(async () => { await db.sequelize.close(); });
  const user = { id: 1, google_sub: "synthetic-google-sub" } as NonNullable<
    Awaited<ReturnType<typeof userService.getUserByGoogleSub>>
  >;

  await t.test("非白名單學校新帳號可註冊，且不綁定白名單", async (t) => {
    const whitelist = t.mock.method(whitelistService, "getWhitelistByEmail", async () => null);
    t.mock.method(userService, "getUserByGoogleSub", async () => null);
    const create = t.mock.method(userService, "createUser", async () => user);
    assert.equal(await verifyProfile("synthetic-student@gm2.nutn.edu.tw"), user);
    assert.equal(whitelist.mock.callCount(), 0);
    assert.deepEqual(create.mock.calls[0].arguments, ["synthetic-google-sub", null]);
  });

  await t.test("非白名單學校既有帳號可登入，沿用 Google sub 且不重建使用者", async (t) => {
    const whitelist = t.mock.method(whitelistService, "getWhitelistByEmail", async () => null);
    const lookup = t.mock.method(userService, "getUserByGoogleSub", async () => user);
    const create = t.mock.method(userService, "createUser", async () => user);
    assert.equal(await verifyProfile("  SYNTHETIC-STUDENT@GM2.NUTN.EDU.TW  "), user);
    assert.deepEqual(lookup.mock.calls[0].arguments, ["synthetic-google-sub"]);
    assert.equal(whitelist.mock.callCount(), 0);
    assert.equal(create.mock.callCount(), 0);
  });

  await t.test("網域留空或填錯會阻擋非白名單學校帳號，包含既有使用者", async (t) => {
    t.after(() => { process.env.ALLOWED_EMAIL_DOMAIN = "gm2.nutn.edu.tw"; });
    t.mock.method(whitelistService, "getWhitelistByEmail", async () => null);
    const lookup = t.mock.method(userService, "getUserByGoogleSub", async () => user);
    const create = t.mock.method(userService, "createUser", async () => user);
    for (const domain of ["", "nutn.edu.tw", "@gm2.nutn.edu.tw"]) {
      process.env.ALLOWED_EMAIL_DOMAIN = domain;
      assert.equal(await verifyProfile("synthetic-student@gm2.nutn.edu.tw"), false);
    }
    assert.equal(lookup.mock.callCount(), 0);
    assert.equal(create.mock.callCount(), 0);
  });

  await t.test("網域留空仍可透過白名單登入，不能用此結果驗收學校帳號", async (t) => {
    t.after(() => { process.env.ALLOWED_EMAIL_DOMAIN = "gm2.nutn.edu.tw"; });
    process.env.ALLOWED_EMAIL_DOMAIN = "";
    const row = { id: 42 } as NonNullable<Awaited<ReturnType<typeof whitelistService.getWhitelistByEmail>>>;
    t.mock.method(whitelistService, "getWhitelistByEmail", async () => row);
    t.mock.method(userService, "getUserByGoogleSub", async () => user);
    assert.equal(await verifyProfile("synthetic-maintainer@example.com"), user);
  });

  await t.test("其他網域及相似子網域沒有白名單時拒絕登入", async (t) => {
    t.mock.method(whitelistService, "getWhitelistByEmail", async () => null);
    const lookup = t.mock.method(userService, "getUserByGoogleSub", async () => user);
    const create = t.mock.method(userService, "createUser", async () => user);
    for (const email of ["synthetic@example.com", "synthetic@gm2.nutn.edu.tw.example.com"]) {
      assert.equal(await verifyProfile(email), false);
    }
    assert.equal(lookup.mock.callCount(), 0);
    assert.equal(create.mock.callCount(), 0);
  });
});
