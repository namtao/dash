// Tự học cấu hình dự án. Mở một thư mục có dấu hiệu dự án mà chưa có trong danh sách thì tự thêm (tên, framework,
// lệnh chạy, env do project-detect đoán, không cần chạy thử). Mở lại dự án thì nhận diện lại và chỉ thêm lệnh mới:
// lệnh đã từng được nhận diện (ghi trong "seen") mà user xoá đi thì không thêm lại.
const fs = require("fs");
const os = require("os");
const path = require("path");
const store = require("./store");
const detector = require("./project-detect");

// Dấu hiệu ở chính thư mục gốc. Không dựa vào detect() vì nó quét cả thư mục con (mở ~/Projects sẽ ra hàng chục lệnh).
const MARKERS = [
  ".git",
  "package.json",
  "pyproject.toml",
  "requirements.txt",
  "setup.py",
  "manage.py",
  "go.mod",
  "Cargo.toml",
  "CMakeLists.txt",
  "Makefile",
  "docker-compose.yml",
  "docker-compose.yaml",
  "compose.yml",
  "compose.yaml",
];

function isProjectDir(dir) {
  return MARKERS.some((m) => fs.existsSync(path.join(dir, m)));
}

async function autoAdd(raw) {
  const text = String(raw || "").trim();
  if (!text || store.REMOTE_RE.test(text) || !path.isAbsolute(text)) return { project: null, created: false };
  const dir = path.resolve(text);
  const config = store.load();
  const known = config.projects.find((p) => p.path === dir);
  if (known) return { project: known, created: false };
  const skip = [os.homedir(), config.settings.projectsRoot, path.parse(dir).root].filter(Boolean).map((d) => path.resolve(d));
  // thư mục user đã xoá khỏi danh sách, hoặc thư mục con của dự án có sẵn (gói trong monorepo): không tự thêm
  const inside = config.projects.some((p) => !store.REMOTE_RE.test(p.path) && dir.startsWith(p.path.replace(/\/+$/, "") + path.sep));
  if (skip.includes(dir) || inside || (config.dismissed || []).includes(dir) || !isProjectDir(dir)) return { project: null, created: false };
  const d = await detector.detect(dir);
  // detect() có thể chờ lâu (python): nếu lúc đó dự án đã được thêm thì không thêm lần nữa
  const again = store.load().projects.find((p) => p.path === dir);
  if (again) return { project: again, created: false };
  const project = store.upsertProject({
    name: d.name,
    path: d.path,
    tags: d.tags,
    url: d.url || "",
    env: d.env,
    commands: d.commands,
    seen: d.commands.map((c) => c.cmd),
  });
  return { project, created: true };
}

async function refresh(id) {
  if (store.REMOTE_RE.test(store.getProject(id).path)) return { added: [] };
  let d;
  try {
    d = await detector.detect(store.getProject(id).path);
  } catch {
    return { added: [] };
  }
  // đọc lại sau detect(): user có thể đã sửa dự án trong lúc chờ
  const p = store.getProject(id);
  const found = d.commands.map((c) => c.cmd);
  // dự án có từ trước khi có "seen": lần đầu chỉ ghi nhận, không thêm (có thể user đã cố ý xoá lệnh)
  if (!p.seen) {
    store.upsertProject({ ...p, seen: found }, p.id);
    return { added: [] };
  }
  const have = new Set([...p.seen, ...p.commands.map((c) => c.cmd)]);
  const fresh = d.commands.filter((c) => !have.has(c.cmd));
  if (!fresh.length) return { added: [] };
  store.upsertProject({ ...p, commands: [...p.commands, ...fresh], seen: [...p.seen, ...fresh.map((c) => c.cmd)] }, p.id);
  return { added: fresh.map((c) => c.name) };
}

module.exports = { isProjectDir, autoAdd, refresh };
