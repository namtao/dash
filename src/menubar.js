// Giá coin trên menu bar macOS. Dash dịch src/menubar/CoinBar.swift bằng swiftc (Xcode Command Line Tools) vào
// .cache/menubar rồi chạy nó như process con: server lấy giá và gửi xuống stdin từng dòng JSON, app gửi lệnh
// (xem chi tiết, thêm / xoá / ẩn coin, đổi sàn) lên stdout. stdin đóng (Dash tắt, kể cả bị kill) thì app tự thoát.
// Bật / tắt trong Settings (workspace.coinMenuBar); DASH_NO_MENUBAR=1 tắt hẳn (server test chạy song song với bản chính).
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { execFile, spawn } = require("child_process");
const store = require("./store");
const cryptoPrices = require("./crypto-prices");

const SRC = path.join(__dirname, "menubar", "CoinBar.swift");
const BIN = path.join(store.ROOT, ".cache", "menubar", "coin-bar");

let child = null;
let timer = null;
let stopping = false;
let restarts = 0;
let starting = false;

const enabled = () => process.platform === "darwin" && process.env.DASH_NO_MENUBAR !== "1" && store.load().workspace.coinMenuBar;

const send = (msg) => child?.stdin.writable && child.stdin.write(JSON.stringify(msg) + "\n");

function build() {
  try {
    if (fs.statSync(BIN).mtimeMs >= fs.statSync(SRC).mtimeMs) return Promise.resolve();
  } catch {}
  fs.mkdirSync(path.dirname(BIN), { recursive: true });
  return new Promise((resolve, reject) =>
    execFile("swiftc", ["-O", "-swift-version", "5", "-o", BIN + ".tmp", SRC], { timeout: 300e3 }, (err, _out, stderr) => {
      if (err) return reject(new Error(err.code === "ENOENT" ? "swiftc not found (install Xcode Command Line Tools: xcode-select --install)" : stderr.trim().split("\n").slice(-5).join("\n") || err.message));
      fs.renameSync(BIN + ".tmp", BIN);
      resolve();
    })
  );
}

// Gửi giá mới rồi hẹn lượt sau theo refreshSec; đổi cấu hình thì gọi lại ngay
async function tick(force = false) {
  clearTimeout(timer);
  try {
    send({ t: "state", ...(await cryptoPrices.prices(force)) });
  } catch (e) {
    send({ t: "error", message: e.message });
  }
  if (child) timer = setTimeout(tick, store.load().crypto.refreshSec * 1000);
}

async function handle(line) {
  let m;
  try {
    m = JSON.parse(line);
  } catch {
    return;
  }
  try {
    if (m.cmd === "detail") {
      const symbol = String(m.symbol || "");
      try {
        send({ t: "detail", symbol, data: await cryptoPrices.details(symbol) });
      } catch (e) {
        send({ t: "detail", symbol, error: e.message });
      }
    } else if (m.cmd === "config" && m.patch && typeof m.patch === "object") {
      const { exchange, market, refreshSec, coins, hidden } = m.patch;
      const patch = Object.fromEntries(Object.entries({ exchange, market, refreshSec, coins, hidden }).filter(([, v]) => v !== undefined));
      store.updateSection("crypto", { ...store.load().crypto, ...patch });
      await tick(true);
    } else if (m.cmd === "refresh") {
      await tick(true);
    }
  } catch (e) {
    send({ t: "error", message: e.message });
  }
}

function launch() {
  child = spawn(BIN, [], { stdio: ["pipe", "pipe", "inherit"] });
  child.stdin.on("error", () => {});
  readline.createInterface({ input: child.stdout }).on("line", handle);
  child.on("error", (e) => console.error("Menu bar:", e.message));
  child.on("exit", (code, sig) => {
    child = null;
    clearTimeout(timer);
    if (stopping) return;
    // App chết bất thường thì mở lại, chờ lâu dần để khỏi lặp vô hạn khi nó hỏng hẳn
    const wait = Math.min(300, 5 * 2 ** restarts++);
    console.error(`Menu bar exited (${sig || code}), restarting in ${wait}s`);
    setTimeout(() => !stopping && !child && launch(), wait * 1000);
  });
  setTimeout(() => (restarts = 0), 60e3).unref();
  tick();
}

function start() {
  stopping = false;
  if (child || starting || !enabled()) return;
  starting = true;
  build()
    .then(() => !stopping && !child && launch())
    .catch((e) => console.error("Menu bar disabled:", e.message))
    .finally(() => (starting = false));
}

function stop() {
  stopping = true;
  clearTimeout(timer);
  child?.kill();
}

// Settings vừa đổi công tắc: bật hoặc tắt app theo cấu hình mới
const sync = () => (enabled() ? start() : stop());

module.exports = { start, stop, sync };
