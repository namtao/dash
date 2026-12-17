// Lịch thể thao cho menu bar macOS (src/menubar.js): bóng đá qua API công khai của ESPN (8 giải) và LCK qua API
// Liquipedia, không cần key. Menu bar hiện trận đang đá / sắp tới của các giải đang theo dõi; bảng chi tiết xem lịch theo
// tuần, bảng xếp hạng và lịch của từng đội. Giờ theo giờ máy. Cấu hình ở projects.json, mục sports.
const store = require("../store");

const NAMES = {
  "eng.1": ["Premier League", "EPL"],
  "uefa.champions": ["Champions League", "UCL"],
  "uefa.europa": ["Europa League", "UEL"],
  "esp.1": ["La Liga", "Liga"],
  "ita.1": ["Serie A", "Serie A"],
  "ger.1": ["Bundesliga", "Bund."],
  "fra.1": ["Ligue 1", "Ligue 1"],
  "fifa.world": ["World Cup", "WC"],
  lck: ["LCK", "LCK"],
};
const LEAGUES = store.SPORTS_LEAGUES.map((id) => ({ id, name: NAMES[id][0], short: NAMES[id][1], lol: id === "lck" }));
const WEB = "https://site.web.api.espn.com/apis/";
const LQ = "https://liquipedia.net";
const DAY = 864e5;

async function getJson(url, headers = {}) {
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { Accept: "application/json", ...headers } });
  } catch (e) {
    throw new Error(e.name === "TimeoutError" ? "Timed out" : e.cause?.code || e.message);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const pad = (n) => String(n).padStart(2, "0");
const ymd = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
};
const day0 = (t) => new Date(t).setHours(0, 0, 0, 0);
const isOpen = (m) => m.state === "pre" || m.state === "in";
const byTime = (x, y) => x.t - y.t;

// Logo ESPN gốc 500px: xin bản nhỏ qua combiner cho nhẹ
function logoUrl(u) {
  const host = "https://a.espncdn.com";
  return u.startsWith(host + "/i/") ? `${host}/combiner/i?img=${u.slice(host.length)}&w=48&h=48` : u;
}
const scoreOf = (s) => (s == null ? "" : typeof s === "object" ? String(s.displayValue ?? "") : String(s));
function team(t = {}, score) {
  return {
    id: String(t.id || ""),
    abbr: t.abbreviation || "",
    name: t.shortDisplayName || t.name || t.displayName || t.abbreviation || "?",
    logo: logoUrl(t.logo || t.logos?.[0]?.href || ""),
    score: scoreOf(score),
  };
}
// Chuẩn hoá 1 trận (dùng chung cho lịch giải và lịch đội)
function mkMatch(id, date, type = {}, comps = [], league = "") {
  const h = comps.find((c) => c.homeAway === "home") || comps[0] || {};
  const a = comps.find((c) => c.homeAway === "away") || comps[1] || {};
  const off = /POSTPONED|CANCEL|SUSPENDED|ABANDONED/.test(type.name || "");
  return {
    id: String(id),
    t: Date.parse(date),
    state: off ? "off" : type.state || "pre",
    detail: type.shortDetail || "",
    league,
    home: team(h.team || h, h.score),
    away: team(a.team || a, a.score),
  };
}

// Trận của giải trong [from, to]. ESPN tính ngày theo giờ Mỹ nên xin dư 1 ngày mỗi đầu rồi lọc lại.
async function leagueMatches(lg, from, to) {
  if (lg === "lck") return (await lck()).filter((m) => m.t >= from && m.t <= to);
  const j = await getJson(`${WEB}personalized/v2/scoreboard/header?sport=soccer&league=${lg}&dates=${ymd(from - DAY)}-${ymd(to + DAY)}`);
  return (j?.sports?.[0]?.leagues?.[0]?.events || [])
    .map((e) => mkMatch(e.id, e.date, e.fullStatus?.type, e.competitors || []))
    .filter((m) => m.t >= from && m.t <= to)
    .sort(byTime);
}

// 2 ngày gần nhất + 2 tuần tới; giải đang nghỉ thì tìm tiếp tới 60 ngày. LCK: Liquipedia chỉ trả ~10 trận sắp tới + ~10 trận vừa xong.
async function upcoming(lg) {
  if (lg === "lck") return lck();
  const now = Date.now();
  let list = await leagueMatches(lg, now - 2 * DAY, now + 14 * DAY);
  if (!list.some(isOpen)) list = list.concat(await leagueMatches(lg, now + 14 * DAY + 1, now + 60 * DAY));
  return list;
}

async function table(lg) {
  const j = await getJson(`${WEB}v2/sports/soccer/${lg}/standings`);
  const groups = (j.children || []).map((g) => ({
    name: g.name || "",
    rows: (g.standings?.entries || [])
      .map((en) => {
        const s = Object.fromEntries((en.stats || []).map((x) => [x.name, x.displayValue]));
        return {
          team: team(en.team),
          rank: Number(s.rank) || 0,
          gp: s.gamesPlayed || "0",
          w: s.wins || "0",
          d: s.ties || "0",
          l: s.losses || "0",
          gd: s.pointDifferential || "0",
          pts: s.points || "0",
          noteColor: /^#[0-9a-f]{3,8}$/i.test(en.note?.color || "") ? en.note.color : "",
          note: en.note?.description || "",
        };
      })
      .sort((x, y) => (x.rank || 99) - (y.rank || 99)),
  }));
  return { name: j.name || "", season: j.season?.displayName || "", groups };
}

// Lịch sắp tới của 1 đội ở mọi giải
async function teamSchedule(id) {
  const j = await getJson(`${WEB}site/v2/sports/soccer/all/teams/${id}/schedule?fixture=true`);
  const t = j.team || {};
  const matches = (j.events || [])
    .map((e) => {
      const c = e.competitions?.[0] || {};
      return mkMatch(e.id, e.date, c.status?.type, c.competitors || [], e.league?.shortName || e.league?.name || "");
    })
    .sort(byTime);
  return { team: { id: String(id), name: t.displayName || "", logo: logoUrl(t.logo || ""), summary: t.standingSummary || "" }, matches };
}

// ---------- LCK (Liquipedia) ----------
// Liquipedia cho tối đa 1 lần parse mỗi 30 giây: gộp trận sắp tới + trận đã xong vào 1 lần gọi, dùng lại kết quả trong 2 phút,
// lỗi mạng thì dùng bản cũ nếu có.
const LCK_TICKER = (t) => `{{#invoke:Lua|invoke|module=MatchTicker/Custom|fn=mainPage|type=${t}|limit=10|filterbuttons-liquipediatier=1|filterbuttons-region=Korea}}`;
const lqText = (h) =>
  (h || "")
    .replace(/<[^>]*>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
function lqTeam(h) {
  const get = (re) => {
    const m = re.exec(h);
    return m ? lqText(m[1]) : "";
  };
  const imgs = [...h.matchAll(/team-template-image-icon([^"]*)"[\s\S]*?<img[^>]*src="([^"]+)"/g)];
  const img = imgs.find((x) => /darkmode/.test(x[1])) || imgs[0];
  const name = get(/team-bracketname">([\s\S]*?)<\/div>/) || get(/team-name">([\s\S]*?)<\/div>/);
  return {
    id: "",
    abbr: get(/team-shortname">([\s\S]*?)<\/div>/) || name,
    name: name || "TBD",
    logo: img && img[2].startsWith("/") ? LQ + img[2] : "",
    score: get(/opponent-score">([\s\S]*?)<\/div>/),
  };
}
function lqMatches(html) {
  const now = Date.now();
  return html
    .split('<div class="match-ticker-card"')
    .slice(1)
    .map((c) => {
      const t = Number((/data-match-timestamp="(\d+)"/.exec(c) || [])[1]) * 1000;
      const tour = /match-ticker-card-tournament-name"><a[^>]*title="([^"]*)"[^>]*>([\s\S]*?)<\/a>/.exec(c);
      const ops = c.split(/class="match-ticker-card&#95;&#95;opponent(?:\s+winner)?"/).slice(1, 3);
      const done = /data-finished="finished"/.test(c);
      const home = lqTeam(ops[0] || "");
      const away = lqTeam(ops[1] || "");
      return {
        id: [t, tour ? tour[1] : "", home.name, away.name].join("|"),
        t,
        state: done ? "post" : t <= now ? "in" : "pre",
        detail: done ? "Final" : t <= now ? "LIVE" : "",
        league: tour ? lqText(tour[2]) : "",
        page: tour ? tour[1] : "",
        home,
        away,
      };
    })
    .filter((m) => m.t && /^LCK/.test(m.page))
    .map(({ page, ...m }) => m);
}
const lckCache = { at: 0, list: null, p: null };
async function lck() {
  if (lckCache.list && Date.now() - lckCache.at < 120e3) return lckCache.list;
  lckCache.p ||= (async () => {
    const text = encodeURIComponent(`${LCK_TICKER("upcoming")}\n${LCK_TICKER("recent")}`);
    const j = await getJson(`${LQ}/leagueoflegends/api.php?action=parse&format=json&prop=text&contentmodel=wikitext&text=${text}`, {
      "User-Agent": "Dash-menubar/1.0 (personal schedule viewer)",
      "Accept-Encoding": "gzip",
    });
    const html = j?.parse?.text?.["*"];
    if (!html) throw new Error(j?.error?.info || "Liquipedia returned no data");
    const seen = new Set();
    const list = lqMatches(html).filter((m) => !seen.has(m.id) && seen.add(m.id)).sort(byTime);
    Object.assign(lckCache, { at: Date.now(), list });
    return list;
  })()
    .catch((e) => {
      if (lckCache.list) return lckCache.list;
      throw e;
    })
    .finally(() => (lckCache.p = null));
  return lckCache.p;
}

// ---------- cho menu bar ----------
let last = null; // bản tóm tắt gần nhất, để tính lúc lấy lại

// Trận đang đá / sắp tới / vừa xong của các giải đang theo dõi; trận đầu (đang đá, không thì sắp tới gần nhất) hiện trên menu bar
async function summary() {
  const conf = store.load().sports;
  const results = await Promise.allSettled(conf.leagues.map(upcoming));
  const all = [];
  const errors = [];
  results.forEach((r, i) => {
    const lg = LEAGUES.find((l) => l.id === conf.leagues[i]);
    if (r.status === "fulfilled") all.push(...r.value.map((m) => ({ ...m, league: lg.lol ? m.league : lg.name, lg: lg.id })));
    else errors.push(`${lg.name}: ${r.reason.message}`);
  });
  if (!all.length && errors.length) throw new Error(errors.join("; "));
  all.sort(byTime);
  const live = all.filter((m) => m.state === "in");
  const next = all.filter((m) => m.state === "pre");
  last = {
    leagues: LEAGUES.map((l) => ({ ...l, followed: conf.leagues.includes(l.id) })),
    refreshMin: conf.refreshMin,
    bar: live[0] || next[0] || null,
    live,
    next: next.slice(0, 15),
    recent: all.filter((m) => m.state === "post" && m.t > Date.now() - 2 * DAY).slice(-8),
    errors,
    fetchedAt: Date.now(),
  };
  return last;
}

// Có trận đang đá thì lấy lại mỗi phút; trận sắp bắt đầu trước lượt sau thì lấy lại ngay sau giờ bóng lăn
function nextDelay() {
  const every = store.load().sports.refreshMin * 60e3;
  if (!last) return every;
  if (last.live.length) return 60e3;
  const start = last.next[0] ? last.next[0].t - Date.now() + 60e3 : every;
  return Math.max(60e3, Math.min(every, start));
}

// Yêu cầu từ bảng chi tiết, gói trong một chuỗi key: "fix|<giải>|<tuần>", "table|<giải>", "team|<id đội>"
async function query(key) {
  const [kind, a, b] = String(key || "").split("|");
  const lg = LEAGUES.find((l) => l.id === a);
  if (kind === "fix" && lg) {
    const week = Math.trunc(Number(b));
    if (!Number.isFinite(week) || Math.abs(week) > 60) throw new Error("Invalid week");
    if (lg.lol) return { matches: await lck() }; // ít trận nên không chia tuần
    const from = day0(Date.now()) + week * 7 * DAY;
    const matches = await leagueMatches(lg.id, from, from + 7 * DAY - 1);
    // tuần này không còn trận: báo tuần có trận gần nhất (tối đa 60 ngày) để bảng nhảy tới
    let jump = null;
    if (week === 0 && !matches.some(isOpen)) {
      const f = (await leagueMatches(lg.id, from + 7 * DAY, from + 60 * DAY)).find(isOpen);
      if (f) jump = Math.floor((day0(f.t) - from) / (7 * DAY));
    }
    return { matches, jump, from };
  }
  if (kind === "table" && lg && !lg.lol) return { table: await table(lg.id) };
  if (kind === "team" && /^\d{1,10}$/.test(a || "")) return teamSchedule(a);
  throw new Error("Invalid request");
}

module.exports = { summary, nextDelay, query };
