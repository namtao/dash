// Menu bar macOS: giá coin, thời tiết, âm lịch, lịch thể thao. Dash dịch src/menubar/DashBar.swift bằng swiftc (Xcode Command Line Tools)
// vào .cache/menubar rồi chạy nó như process con: server lấy dữ liệu và gửi xuống stdin từng dòng JSON, app gửi lệnh
// (xem chi tiết coin, đổi cấu hình coin / thành phố / giải theo dõi, xem tháng / ngày âm lịch, lịch giải / bảng xếp hạng, làm mới) lên stdout. stdin đóng (Dash tắt, kể cả bị kill) thì app tự thoát.
// Mỗi phần bật / tắt riêng trong Settings (workspace.coinMenuBar / weatherMenuBar / lunarMenuBar / sportsMenuBar); tắt hết thì app thoát.
// DASH_NO_MENUBAR=1 tắt hẳn (server test chạy song song với bản chính).
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { execFile, spawn } = require("child_process");
const store = require("./store");
// Nguồn dữ liệu nằm trong src/menubar/ cùng app Swift và chỉ được nạp khi phần tương ứng bật lần đầu:
// trên Linux hay khi tắt hết, Dash không nạp code gọi sàn coin, thời tiết, đọc trang thể thao.
const lazy = (file) => {
  let mod;
  return () => (mod ||= require(file));
};
const cryptoPrices = lazy("./menubar/crypto-prices");
const weather = lazy("./menubar/weather");
const lunar = lazy("./menubar/lunar");
const sports = lazy("./menubar/sports");

const SRC = path.join(__dirname, "menubar", "DashBar.swift");
const BIN = path.join(store.ROOT, ".cache", "menubar", "dash-bar");

// Mỗi phần: công tắc trong workspace, chu kỳ gửi, bản tin gửi xuống app
const MODULES = {
  coin: { key: "coinMenuBar", every: () => store.load().crypto.refreshSec * 1000, msg: async (force) => ({ t: "state", ...(await cryptoPrices().prices(force)) }) },
  weather: { key: "weatherMenuBar", every: () => store.load().weather.refreshMin * 60e3, msg: async (force) => ({ t: "weather", weather: await weather().forecast(force) }) },
  // âm lịch tính tại chỗ: gửi lại đầu mỗi phút để giờ can chi và ngày luôn đúng
  lunar: { key: "lunarMenuBar", every: () => 60e3 - (Date.now() % 60e3) + 200, msg: async () => ({ t: "lunar", lunar: lunar().today() }) },
  // thể thao: chu kỳ theo cấu hình, dày lên khi có trận đang đá / sắp đá (sports.nextDelay)
  sports: { key: "sportsMenuBar", every: () => sports().nextDelay(), msg: async () => ({ t: "sports", sports: await sports().summary() }) },
};

let child = null;
let stopping = false;
let restarts = 0;
let starting = false;
const timers = {};
const active = {};

const modules = () => {
  const ws = store.load().workspace;
  return Object.fromEntries(Object.entries(MODULES).map(([m, { key }]) => [m, Boolean(ws[key])]));
};
const enabled = () => process.platform === "darwin" && process.env.DASH_NO_MENUBAR !== "1" && Object.values(modules()).some(Boolean);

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

// Gửi dữ liệu mới của một phần rồi hẹn lượt sau (tính sau khi lấy, vì thể thao dựa vào giờ trận vừa lấy);
// đổi cấu hình thì gọi lại ngay. Lỗi thì thử lại sau tối đa một phút.
async function tick(mod, force = false) {
  clearTimeout(timers[mod]);
  if (!child || !active[mod]) return;
  let wait;
  try {
    send(await MODULES[mod].msg(force));
    wait = MODULES[mod].every();
  } catch (e) {
    send({ t: "error", module: mod, message: e.message });
    wait = Math.min(MODULES[mod].every(), 60e3);
  }
  if (child && active[mod]) timers[mod] = setTimeout(() => tick(mod), wait);
}

// Báo app phần nào đang bật, bắt đầu / dừng vòng lấy dữ liệu theo đó
function syncModules() {
  const on = modules();
  send({ t: "modules", modules: on, order: store.load().workspace.menuBarOrder.split(",") });
  for (const m of Object.keys(MODULES)) {
    if (on[m] && !active[m]) {
      active[m] = true;
      tick(m);
    } else if (!on[m] && active[m]) {
      active[m] = false;
      clearTimeout(timers[m]);
    }
  }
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
        send({ t: "detail", symbol, data: await cryptoPrices().details(symbol) });
      } catch (e) {
        send({ t: "detail", symbol, error: e.message });
      }
    } else if (m.cmd === "config" && m.patch && typeof m.patch === "object") {
      const { exchange, market, refreshSec, coins, hidden } = m.patch;
      const patch = Object.fromEntries(Object.entries({ exchange, market, refreshSec, coins, hidden }).filter(([, v]) => v !== undefined));
      store.updateSection("crypto", { ...store.load().crypto, ...patch });
      await tick("coin", true);
    } else if (m.cmd === "weather" && m.patch && typeof m.patch === "object") {
      const { cities, refreshMin } = m.patch;
      const patch = Object.fromEntries(Object.entries({ cities, refreshMin }).filter(([, v]) => v !== undefined));
      store.updateSection("weather", { ...store.load().weather, ...patch });
      await tick("weather");
    } else if (m.cmd === "weatherAdd") {
      await weather().addCity(m.name);
      await tick("weather");
    } else if (m.cmd === "lunarMonth") {
      const year = Math.trunc(Number(m.year));
      const month = Math.trunc(Number(m.month));
      if (year >= 1900 && year <= 2199 && month >= 1 && month <= 12) send({ t: "lunarMonth", month: lunar().month(year, month) });
    } else if (m.cmd === "lunarDay") {
      const [y, mo, d] = String(m.date || "").split("-").map(Number);
      const at = new Date(y, mo - 1, d);
      if (y >= 1900 && y <= 2199 && at.getDate() === d && at.getMonth() === mo - 1) send({ t: "lunarDay", lunar: lunar().info(d, mo, y) });
    } else if (m.cmd === "sportsGet") {
      // bảng chi tiết hỏi lịch tuần / bảng xếp hạng / lịch đội; key gửi kèm để app biết trả lời cho yêu cầu nào
      const key = String(m.key || "").slice(0, 60);
      try {
        send({ t: "sportsData", key, ...(await sports().query(key)) });
      } catch (e) {
        send({ t: "sportsData", key, error: e.message });
      }
    } else if (m.cmd === "sports" && m.patch && typeof m.patch === "object") {
      const { leagues, refreshMin } = m.patch;
      const patch = Object.fromEntries(Object.entries({ leagues, refreshMin }).filter(([, v]) => v !== undefined));
      store.updateSection("sports", { ...store.load().sports, ...patch });
      await tick("sports");
    } else if (m.cmd === "refresh") {
      await tick(MODULES[m.module] ? m.module : "coin", true);
    }
  } catch (e) {
    send({ t: "error", module: m.cmd === "weather" || m.cmd === "weatherAdd" ? "weather" : m.cmd === "sports" ? "sports" : m.module || "coin", message: e.message });
  }
}

function launch() {
  child = spawn(BIN, [], { stdio: ["pipe", "pipe", "inherit"] });
  child.stdin.on("error", () => {});
  readline.createInterface({ input: child.stdout }).on("line", handle);
  child.on("error", (e) => console.error("Menu bar:", e.message));
  child.on("exit", (code, sig) => {
    child = null;
    for (const m of Object.keys(MODULES)) {
      active[m] = false;
      clearTimeout(timers[m]);
    }
    if (stopping) return;
    // App chết bất thường thì mở lại, chờ lâu dần để khỏi lặp vô hạn khi nó hỏng hẳn
    const wait = Math.min(300, 5 * 2 ** restarts++);
    console.error(`Menu bar exited (${sig || code}), restarting in ${wait}s`);
    setTimeout(() => !stopping && !child && launch(), wait * 1000);
  });
  setTimeout(() => (restarts = 0), 60e3).unref();
  syncModules();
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
  child?.kill();
}

// Settings vừa đổi công tắc: bật / tắt app, hoặc chỉ bật / tắt từng phần khi app đang chạy
const sync = () => (!enabled() ? stop() : child ? syncModules() : start());

module.exports = { start, stop, sync };
