"use strict";
// Tự thêm dự án khi mở thư mục và nhận diện lại lệnh mới (src/project-learn.js)
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dash-learn-"));
process.env.DASH_CONFIG = path.join(tmp, "cfg.json");
const store = require("../src/store");
const learn = require("../src/project-learn");

const mkdir = (name, files = {}) => {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir, { recursive: true });
  for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), text);
  return dir;
};
const pkg = (scripts) => JSON.stringify({ name: "x", scripts });

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test("adds a folder with a package.json, with its npm scripts as commands", async () => {
  const dir = mkdir("shop", { "package.json": pkg({ dev: "node server.js", test: "node --test" }) });
  const r = await learn.autoAdd(dir);
  assert.strictEqual(r.created, true);
  assert.strictEqual(r.project.name, "shop");
  assert.deepStrictEqual(r.project.commands.map((c) => c.cmd), ["npm install", "npm run dev", "npm run test"]);
  assert.strictEqual(store.load().projects.length, 1);
});

test("opening the same folder again does not add a second project", async () => {
  const r = await learn.autoAdd(path.join(tmp, "shop"));
  assert.strictEqual(r.created, false);
  assert.strictEqual(store.load().projects.length, 1);
});

test("plain folders, remote paths and relative paths are not added", async () => {
  const plain = mkdir("notes", { "todo.txt": "x" });
  for (const p of [plain, "ssh://box/srv/app", "shop", ""]) {
    assert.strictEqual((await learn.autoAdd(p)).created, false, p);
  }
  assert.strictEqual(store.load().projects.length, 1);
});

test("a parent folder holding projects is not a project itself", async () => {
  mkdir("group/api", { "package.json": pkg({ start: "node ." }) });
  assert.strictEqual((await learn.autoAdd(path.join(tmp, "group"))).created, false);
});

test("refresh adds a new script but not a command the user deleted", async () => {
  const p = store.load().projects[0];
  // user xoá "npm run test"
  store.upsertProject({ ...p, commands: p.commands.filter((c) => c.cmd !== "npm run test") }, p.id);
  fs.writeFileSync(path.join(tmp, "shop", "package.json"), pkg({ dev: "node server.js", test: "node --test", lint: "eslint ." }));
  const r = await learn.refresh(p.id);
  assert.deepStrictEqual(r.added, ["lint"]);
  assert.deepStrictEqual(store.getProject(p.id).commands.map((c) => c.cmd), ["npm install", "npm run dev", "npm run lint"]);
  assert.deepStrictEqual((await learn.refresh(p.id)).added, []);
});

test("an older project without a seen list is only recorded on the first refresh", async () => {
  const dir = mkdir("old", { "package.json": pkg({ dev: "vite" }) });
  const p = store.upsertProject({ name: "old", path: dir, commands: [] });
  assert.strictEqual(p.seen, undefined);
  assert.deepStrictEqual((await learn.refresh(p.id)).added, []);
  assert.deepStrictEqual(store.getProject(p.id).commands, []);
  assert.deepStrictEqual(store.getProject(p.id).seen, ["npm install", "npm run dev"]);
});

test("saving a project from the form keeps its seen list", () => {
  const p = store.getProject("old");
  const { seen, ...form } = p;
  store.upsertProject({ ...form, description: "edited" }, p.id);
  assert.deepStrictEqual(store.getProject(p.id).seen, ["npm install", "npm run dev"]);
});

test("a subfolder of an existing project is not added on its own", async () => {
  const sub = mkdir("shop/packages/api", { "package.json": pkg({ start: "node ." }) });
  assert.strictEqual((await learn.autoAdd(sub)).created, false);
});

test("a project the user deleted is not added again, unless added by hand", async () => {
  const dir = mkdir("blog", { "package.json": pkg({ dev: "vite" }) });
  const { project } = await learn.autoAdd(dir);
  store.deleteProject(project.id);
  assert.strictEqual((await learn.autoAdd(dir)).created, false);
  assert.strictEqual(store.load().projects.some((p) => p.path === dir), false);
  store.upsertProject({ name: "blog", path: dir, commands: [] });
  assert.deepStrictEqual(store.load().dismissed.includes(dir), false);
});
