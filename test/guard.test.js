"use strict";
// Host / X-Dash / Origin: lớp chặn DNS rebinding và request chéo trang (src/guard.js)
const test = require("node:test");
const assert = require("node:assert");
const { checkRequest, checkUpgrade } = require("../src/guard");

const req = (method, headers) => ({ method, headers });
const status = (fn) => {
  try {
    fn();
    return 200;
  } catch (e) {
    return e.status;
  }
};

test("accepts the loopback names, with or without a port", () => {
  for (const host of ["127.0.0.1:8899", "localhost:8899", "[::1]:8899", "dash.localhost:8899", "localhost"]) {
    assert.strictEqual(status(() => checkRequest(req("GET", { host }))), 200, host);
  }
});

test("refuses an unknown or missing Host (DNS rebinding)", () => {
  assert.strictEqual(status(() => checkRequest(req("GET", { host: "evil.example:8899" }))), 403);
  assert.strictEqual(status(() => checkRequest(req("GET", { host: "localhost.evil.example" }))), 403);
  assert.strictEqual(status(() => checkRequest(req("GET", {}))), 403);
});

test("accepts extra hosts (settings host, Tailscale address and name) and ignores empty ones", () => {
  const extra = ["100.64.0.1", "box.example.ts.net", undefined, null, ""];
  assert.strictEqual(status(() => checkRequest(req("GET", { host: "100.64.0.1:8899" }), extra)), 200);
  assert.strictEqual(status(() => checkRequest(req("GET", { host: "box.example.ts.net:8899" }), extra)), 200);
  assert.strictEqual(status(() => checkRequest(req("GET", { host: ":8899" }), extra)), 403);
});

test("state-changing requests need X-Dash: 1", () => {
  const host = "127.0.0.1:8899";
  for (const method of ["POST", "PUT", "DELETE", "PATCH"]) {
    assert.strictEqual(status(() => checkRequest(req(method, { host }))), 403, method);
    assert.strictEqual(status(() => checkRequest(req(method, { host, "x-dash": "0" }))), 403, method);
    assert.strictEqual(status(() => checkRequest(req(method, { host, "x-dash": "1" }))), 200, method);
  }
});

test("WebSocket needs an Origin equal to the Host", () => {
  const host = "127.0.0.1:8899";
  assert.strictEqual(status(() => checkUpgrade(req("GET", { host, origin: "http://127.0.0.1:8899" }))), 200);
  assert.strictEqual(status(() => checkUpgrade(req("GET", { host }))), 403);
  assert.strictEqual(status(() => checkUpgrade(req("GET", { host, origin: "null" }))), 403);
  assert.strictEqual(status(() => checkUpgrade(req("GET", { host, origin: "http://127.0.0.1:3000" }))), 403);
  assert.strictEqual(status(() => checkUpgrade(req("GET", { host, origin: "https://evil.example" }))), 403);
  assert.strictEqual(status(() => checkUpgrade(req("GET", { host: "evil.example", origin: "http://evil.example" }))), 403);
});
