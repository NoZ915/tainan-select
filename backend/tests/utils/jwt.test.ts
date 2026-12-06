import assert from "node:assert/strict";
import test from "node:test";
import jwt from "jsonwebtoken";
import type UserModel from "../../models/Users";

process.env.JWT_SECRET = "test-jwt-secret";
const { generateJwtToken, verifyJwtToken } = await import("../../utils/jwt");
const user = { id: 1, uuid: "test-uuid", google_sub: "test-sub" } as UserModel;
const payload = { id: 1, uuid: "test-uuid", sub: "test-sub" };

test("簽發的 JWT 以 HS256 驗證並保留使用者識別", () => {
  const token = generateJwtToken(user);
  assert.equal(jwt.decode(token, { complete: true })?.header.alg, "HS256");
  assert.deepEqual(
    (({ id, uuid, sub }) => ({ id, uuid, sub }))(verifyJwtToken(token)),
    payload,
  );
});

test("拒絕竄改、錯誤密鑰、非 HS256 與未簽章的 JWT", () => {
  const [header, body, signature] = generateJwtToken(user).split(".");
  const tamperedBody = Buffer.from(JSON.stringify({ ...payload, id: 2 })).toString("base64url");
  const unsignedHeader = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const rejectedTokens = {
    tampered: `${header}.${tamperedBody}.${signature}`,
    wrongSecret: jwt.sign(payload, "other-secret"),
    hs512: jwt.sign(payload, "test-jwt-secret", { algorithm: "HS512" }),
    unsigned: `${unsignedHeader}.${body}.`,
  };
  for (const [name, token] of Object.entries(rejectedTokens)) {
    assert.throws(() => verifyJwtToken(token), jwt.JsonWebTokenError, name);
  }
});
