"use strict";
// Đăng nhập: khoá dò mật khẩu, cookie, phiên gắn IP, isLocal (src/auth.js) trên file tạm
const test = require("node:test");
const assert = require("node:assert");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-auth-test-"));
process.env.DASH_CONFIG = path.join(dir, "projects.json");
process.env.DASH_AUTH = path.join(dir, ".dash-auth.json");
const PASSWORD = "correct horse battery";
const salt = crypto.randomBytes(16);
const key = crypto.scryptSync(PASSWORD, salt, 64);
fs.writeFileSync(process.env.DASH_AUTH, JSON.stringify({ passwordHash: `scrypt$${salt.toString("hex")}$${key.toString("hex")}`, sessions: [] }));

const origLog = console.log;
console.log = () => {}; // auth ghi nhật ký [auth] ra stdout
const auth = require("../src/auth");
test.after(() => {
  console.log = origLog;
});

const fakeReq = (ip, headers = {}) => ({ socket: { remoteAddress: ip }, headers: { host: "127.0.0.1:8899", ...headers } });
const fakeRes = () => ({
  headers: {},
  setHeader(k, v) {
    this.headers[k.toLowerCase()] = v;
  },
});
const tokenOf = (res) => /dash_session=([^;]*)/.exec(res.headers["set-cookie"])[1];
const signIn = async (ip, password = PASSWORD) => {
  const res = fakeRes();
  await auth.login(fakeReq(ip), res, { password, name: "test" });
  return res;
};
const rejects = (p, statusCode) => assert.rejects(p, (e) => e.status === statusCode);

test("the right password sets an HttpOnly, SameSite cookie", async () => {
  const res = await signIn("127.0.0.1");
  const c = res.headers["set-cookie"];
  assert.match(c, /HttpOnly/);
  assert.match(c, /SameSite=Lax/);
  assert.ok(tokenOf(res).length >= 40);
});

test("a session only works from the address it signed in from", async () => {
  const token = tokenOf(await signIn("127.0.0.1"));
  const cookie = `dash_session=${encodeURIComponent(token)}`;
  assert.ok(auth.identify(fakeReq("127.0.0.1", { cookie })));
  assert.strictEqual(auth.identify(fakeReq("100.64.0.9", { cookie })), null);
  assert.strictEqual(auth.identify(fakeReq("127.0.0.1", { cookie: "dash_session=wrong" })), null);
  assert.strictEqual(auth.identify(fakeReq("127.0.0.1")), null);
});

test("five wrong passwords lock the address, even for the right password", async () => {
  const ip = "100.64.0.20";
  for (let i = 0; i < 5; i++) await rejects(signIn(ip, "wrong password!!"), 401);
  await rejects(signIn(ip, "wrong password!!"), 429);
  await rejects(signIn(ip), 429);
  // địa chỉ khác vẫn đăng nhập được
  await signIn("127.0.0.1");
});

test("a very long password is refused before hashing", async () => {
  await rejects(signIn("100.64.0.30", "x".repeat(5000)), 400);
});

test("isLocal: loopback socket and a loopback Host only", () => {
  assert.strictEqual(auth.isLocal(fakeReq("127.0.0.1")), true);
  assert.strictEqual(auth.isLocal(fakeReq("127.0.0.1", { host: "dash.localhost:8899" })), true);
  assert.strictEqual(auth.isLocal(fakeReq("::1", { host: "localhost:8899" })), true);
  assert.strictEqual(auth.isLocal(fakeReq("100.64.0.9")), false);
  assert.strictEqual(auth.isLocal(fakeReq("127.0.0.1", { host: "100.64.0.1:8899" })), false);
});

test("only one remote device may hold the Tailscale slot", async () => {
  await signIn("100.64.0.40");
  await rejects(signIn("100.64.0.41"), 403);
  // cùng thiết bị đăng nhập lại thì được
  await signIn("100.64.0.40");
});
