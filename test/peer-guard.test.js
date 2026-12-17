"use strict";
// Kết nối loopback chỉ nhận từ trình duyệt (src/peer-guard.js). Phần Linux chạy socket thật giữa hai tiến trình.
const test = require("node:test");
const assert = require("node:assert");
const net = require("node:net");
const { spawn } = require("node:child_process");
const { isBrowser, linuxPeer, allowed } = require("../src/peer-guard");

test("browser names", () => {
  for (const n of ["chrome", "chromium", "chromium-browse", "brave", "msedge", "vivaldi-bin", "firefox", "firefox-esr", "WebKitNetworkPr"]) assert.ok(isBrowser([n], "linux"), n);
  for (const n of ["node", "curl", "ssh", "cloudflared", "docker-proxy", "python3", "chrome-remote-desktop"]) assert.ok(!isBrowser([n], "linux"), n);
  for (const n of ["Google Chrome Helper", "Brave Browser Helper", "com.apple.WebKit.Networking", "firefox"]) assert.ok(isBrowser([n], "darwin"), n);
  assert.ok(!isBrowser(["curl"], "darwin"));
});

// Tiến trình con mở kết nối tới server; trả về kết quả linuxPeer + allowed ở phía server
function connectFrom(options = {}) {
  return new Promise((resolve, reject) => {
    let child;
    const srv = net.createServer({ pauseOnConnect: true }, async (sock) => {
      const warn = console.warn;
      console.warn = () => {};
      try {
        const peer = await linuxPeer(sock.remotePort, sock.localPort);
        const ok = await allowed(sock);
        resolve({ peer, ok });
      } catch (e) {
        reject(e);
      } finally {
        console.warn = warn;
        sock.destroy();
        srv.close();
        child.kill();
      }
    });
    srv.listen(0, "127.0.0.1", () => {
      const code = `require("net").connect(${srv.address().port}, "127.0.0.1").on("error", () => {}); setTimeout(() => {}, 10000);`;
      child = spawn(process.execPath, ["-e", code], { stdio: "ignore", ...options });
      child.on("error", reject);
    });
  });
}

const linux = process.platform === "linux";

test("Linux: finds the process at the other end and refuses it when it is not a browser", { skip: !linux }, async () => {
  const { peer, ok } = await connectFrom();
  assert.ok(peer.names.includes("node"), JSON.stringify(peer));
  assert.strictEqual(ok, false);
});

test("Linux: refuses a process of another user without looking further", { skip: !linux || process.getuid() !== 0 }, async () => {
  const { peer, ok } = await connectFrom({ uid: 65534, gid: 65534 });
  assert.match(peer.name, /uid 65534/);
  assert.deepStrictEqual(peer.names, []);
  assert.strictEqual(ok, false);
});

test("non-loopback connections are not checked here (the Tailscale listener has its own check)", async () => {
  assert.strictEqual(await allowed({ remoteAddress: "100.64.0.1", remotePort: 1, localPort: 2 }), true);
});
