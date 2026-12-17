"use strict";
// Kết nối loopback chỉ nhận từ trình duyệt. Mọi thứ chạy trên máy đều tới Dash qua 127.0.0.1 giống hệt trình duyệt:
// container (com.docker.backend trên macOS, container mạng host trên Linux), tunnel (cloudflared, ngrok…), proxy, ssh -R.
// Trình duyệt lại gửi cookie localhost của Dash cho mọi cổng localhost (Portainer, Immich, dev server…), nên cookie có
// thể lọt vào một tiến trình khác rồi bị gửi ngược vào Dash. Danh sách chặn sẽ luôn thiếu, nên dùng danh sách cho phép.
// macOS: tìm tiến trình ở đầu kia bằng lsof (~30 ms, một lần mỗi kết nối TCP).
// Linux: đọc /proc/net/tcp(6) lấy uid + inode của socket đầu kia, chỉ nhận tiến trình cùng user với Dash (container,
// docker-proxy, user khác đều bị chặn), rồi tìm tiến trình giữ inode đó trong /proc/<pid>/fd.
// Không xác định được thì chặn. Thêm tiến trình khác (vd. curl để thử): DASH_LOOPBACK_ALLOW='^(curl|node)$'.
const { execFile } = require("child_process");

const fsp = require("fs/promises");
const path = require("path");

const BROWSERS = /^((Google Chrome|Google Chrome for Testing|Brave Browser|Microsoft Edge|Chromium|Arc|Vivaldi|Opera|Dia|Comet) Helper|com\.apple\.WebKit\.Networking|firefox|Orion)\b/i;
// Tên file chạy (/proc/<pid>/exe) hoặc comm của trình duyệt trên Linux; comm bị cắt còn 15 ký tự
const LINUX_BROWSERS = /^(chrome|chromium|chromium-browse|chromium-browser|google-chrome|brave|brave-browser|msedge|microsoft-edge|vivaldi|vivaldi-bin|opera|firefox|firefox-bin|firefox-esr|librewolf|floorp|zen|zen-bin|WebKitNetworkProcess|WebKitNetworkPr)$/i;
const EXTRA = process.env.DASH_LOOPBACK_ALLOW ? new RegExp(process.env.DASH_LOOPBACK_ALLOW) : null;
const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

function peerProcess(port) {
  return new Promise((resolve) => {
    execFile("/usr/sbin/lsof", ["-nP", `-iTCP@127.0.0.1:${port}`, "-sTCP:ESTABLISHED", "-Fpc"], { timeout: 3000 }, (err, stdout) => {
      if (err && !stdout) return resolve(null);
      // Bản ghi lsof -F: p<pid> rồi c<lệnh>. Bỏ chính Dash (đầu nhận của kết nối).
      let pid = 0;
      for (const line of stdout.split("\n")) {
        if (line[0] === "p") pid = Number(line.slice(1));
        else if (line[0] === "c" && pid !== process.pid) return resolve(line.slice(1));
      }
      resolve(null);
    });
  });
}

// ---------- Linux ----------
const hexPort = (n) => Number(n).toString(16).toUpperCase().padStart(4, "0");

// Dòng của socket phía client (cổng nguồn = cổng client, cổng đích = cổng Dash) trong /proc/net/tcp(6): { uid, inode }
async function linuxSocket(clientPort, serverPort) {
  const want = [`:${hexPort(clientPort)}`, `:${hexPort(serverPort)}`];
  for (const file of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    const text = await fsp.readFile(file, "utf8").catch(() => "");
    for (const line of text.split("\n").slice(1)) {
      const f = line.trim().split(/\s+/);
      // f[1] local, f[2] remote, f[3] trạng thái (01 = ESTABLISHED), f[7] uid, f[9] inode
      if (f.length > 9 && f[3] === "01" && f[1].endsWith(want[0]) && f[2].endsWith(want[1])) return { uid: Number(f[7]), inode: f[9] };
    }
  }
  return null;
}

// Tiến trình (cùng user với Dash) đang giữ socket inode: { pid, comm, exe }
async function linuxOwner(inode) {
  const uid = process.getuid();
  const link = `socket:[${inode}]`;
  const pids = (await fsp.readdir("/proc").catch(() => [])).filter((d) => /^\d+$/.test(d) && Number(d) !== process.pid);
  let found = null;
  await Promise.all(
    pids.map(async (pid) => {
      try {
        if (found || (await fsp.stat(`/proc/${pid}`)).uid !== uid) return;
        for (const fd of await fsp.readdir(`/proc/${pid}/fd`)) {
          if (found) return;
          if ((await fsp.readlink(`/proc/${pid}/fd/${fd}`).catch(() => "")) === link) found = pid;
        }
      } catch {}
    })
  );
  if (!found) return null;
  const comm = (await fsp.readFile(`/proc/${found}/comm`, "utf8").catch(() => "")).trim();
  const exe = path.basename(await fsp.readlink(`/proc/${found}/exe`).catch(() => ""));
  return { pid: Number(found), comm, exe };
}

// Tên để so khớp và ghi log; null khi không xác định được (khác user, không thấy tiến trình)
async function linuxPeer(clientPort, serverPort) {
  const sock = await linuxSocket(clientPort, serverPort);
  if (!sock) return { name: null, names: [] };
  if (sock.uid !== process.getuid()) return { name: `a process of uid ${sock.uid}`, names: [] };
  const p = await linuxOwner(sock.inode);
  if (!p) return { name: null, names: [] };
  const names = [p.exe, p.comm].filter(Boolean);
  return { name: names[0] || `pid ${p.pid}`, names };
}

const isBrowser = (names, platform = process.platform) => names.some((n) => (platform === "darwin" ? BROWSERS : LINUX_BROWSERS).test(n) || EXTRA?.test(n));

const refusedOnce = new Set();
// true nếu cho kết nối này đi tiếp
async function allowed(socket) {
  if (!LOOPBACK.has(socket.remoteAddress)) return true;
  let cmd = null;
  if (process.platform === "darwin") {
    cmd = await peerProcess(socket.remotePort);
    if (cmd && isBrowser([cmd])) return true;
  } else if (process.platform === "linux") {
    const peer = await linuxPeer(socket.remotePort, socket.localPort);
    if (isBrowser(peer.names)) return true;
    cmd = peer.name;
  } else return true;
  // Ghi log một lần mỗi tiến trình để biết cần thêm gì vào DASH_LOOPBACK_ALLOW (không làm đầy log)
  const who = cmd || "unknown process";
  if (!refusedOnce.has(who)) {
    refusedOnce.add(who);
    console.warn(`[auth] ${new Date().toISOString()} refused loopback connection from ${who} (only browsers may connect; see DASH_LOOPBACK_ALLOW)`);
  }
  return false;
}

module.exports = { allowed, isBrowser, linuxPeer };
