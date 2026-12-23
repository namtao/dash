"use strict";
// Nhánh đã xoá trên remote không còn trong danh sách sau pull / fetch (src/git.js), chạy trên repo tạm
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const git = require("../src/git");

function setup(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dash-git-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const bare = path.join(tmp, "remote.git");
  const work = path.join(tmp, "work");
  const run = (cwd, ...args) => execFileSync("git", args, { cwd, stdio: "pipe" });
  run(tmp, "init", "-q", "--bare", bare);
  run(tmp, "init", "-q", work);
  run(work, "checkout", "-q", "-b", "main");
  run(work, "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "--allow-empty", "-m", "x");
  run(work, "remote", "add", "origin", bare);
  run(work, "push", "-q", "-u", "origin", "main");
  run(work, "branch", "feat");
  run(work, "push", "-q", "-u", "origin", "feat");
  run(bare, "branch", "-D", "feat"); // người khác xoá nhánh trên remote
  return work;
}

for (const action of ["pull", "fetch"]) {
  test(`${action} drops branches deleted on the remote and marks the local one`, async (t) => {
    const work = setup(t);
    const names = async () => (await git.branches(work)).map((b) => b.name);
    assert.deepStrictEqual(await names(), ["feat", "main", "origin/feat", "origin/main"]);
    await git.sync(work, action);
    assert.deepStrictEqual(await git.branches(work), [
      { name: "feat", current: false, remote: false, gone: true },
      { name: "main", current: true, remote: false, gone: false },
      { name: "origin/main", current: false, remote: true, gone: false },
    ]);
  });
}
