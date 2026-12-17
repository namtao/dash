// Âm lịch Việt Nam cho menu bar macOS (src/menubar.js): thuật toán của Hồ Ngọc Đức (múi giờ +7), tính tại chỗ, không gọi
// mạng. Trả về ngày âm, can chi giờ / ngày / tháng / năm, nạp âm, tiết khí, sao trực nhật, hoàng đạo / hắc đạo, tuổi xung,
// 12 giờ trong ngày, trực, nhị thập bát tú, ngày kỵ, hướng xuất hành, tuổi xung, tiết khí kế tiếp, ngày lễ sắp tới và
// lưới tháng dương kèm ngày âm. Bảng sao / trực / ngày kỵ theo lịch vạn niên phổ biến (các sách có chỗ khác nhau).
const TZ = 7;
const PI = Math.PI;
const dr = PI / 180;
const INT = Math.floor;
const mod = (a, n) => ((a % n) + n) % n;

const CAN = ["Giáp", "Ất", "Bính", "Đinh", "Mậu", "Kỷ", "Canh", "Tân", "Nhâm", "Quý"];
const CHI = ["Tý", "Sửu", "Dần", "Mão", "Thìn", "Tỵ", "Ngọ", "Mùi", "Thân", "Dậu", "Tuất", "Hợi"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// 12 sao xếp vòng quanh 12 chi, khởi Thanh Long theo chi của tháng (xét ngày) hoặc chi của ngày (xét giờ)
const STARS = ["Thanh Long", "Minh Đường", "Thiên Hình", "Chu Tước", "Kim Quỹ", "Thiên Đức", "Bạch Hổ", "Ngọc Đường", "Thiên Lao", "Nguyên Vũ", "Tư Mệnh", "Câu Trần"];
const GOOD_STARS = [0, 1, 4, 5, 7, 10];
// 30 cặp can chi liên tiếp dùng chung một nạp âm
const NAP_AM = [
  "Hải Trung Kim", "Lư Trung Hỏa", "Đại Lâm Mộc", "Lộ Bàng Thổ", "Kiếm Phong Kim", "Sơn Đầu Hỏa", "Giản Hạ Thủy", "Thành Đầu Thổ",
  "Bạch Lạp Kim", "Dương Liễu Mộc", "Tuyền Trung Thủy", "Ốc Thượng Thổ", "Tích Lịch Hỏa", "Tùng Bách Mộc", "Trường Lưu Thủy", "Sa Trung Kim",
  "Sơn Hạ Hỏa", "Bình Địa Mộc", "Bích Thượng Thổ", "Kim Bạch Kim", "Phú Đăng Hỏa", "Thiên Hà Thủy", "Đại Trạch Thổ", "Thoa Xuyến Kim",
  "Tang Đố Mộc", "Đại Khê Thủy", "Sa Trung Thổ", "Thiên Thượng Hỏa", "Thạch Lựu Mộc", "Đại Hải Thủy",
];
// 24 tiết khí theo kinh độ mặt trời, mốc 0° là Xuân Phân
const SOLAR_TERMS = [
  "Xuân Phân", "Thanh Minh", "Cốc Vũ", "Lập Hạ", "Tiểu Mãn", "Mang Chủng", "Hạ Chí", "Tiểu Thử", "Đại Thử", "Lập Thu", "Xử Thử", "Bạch Lộ",
  "Thu Phân", "Hàn Lộ", "Sương Giáng", "Lập Đông", "Tiểu Tuyết", "Đại Tuyết", "Đông Chí", "Tiểu Hàn", "Đại Hàn", "Lập Xuân", "Vũ Thủy", "Kinh Trập",
];
// 12 trực, khởi Kiến ở ngày có chi trùng chi tháng tiết khí (tháng Dần bắt đầu từ Lập Xuân)
const TRUC = [
  ["Kiến", "Good for travel and starting work; avoid groundbreaking."],
  ["Trừ", "Good for cleaning and medical care; avoid weddings and moving."],
  ["Mãn", "Good for worship and trade; avoid lawsuits and taking office."],
  ["Bình", "Good for repairs, roads and painting."],
  ["Định", "Good for weddings, contracts and hiring; avoid lawsuits and travel."],
  ["Chấp", "Good for building and hiring; avoid moving, travel and opening a shop."],
  ["Phá", "Good for demolition and medical care; avoid most important work."],
  ["Nguy", "Bad for most work, especially climbing and boating."],
  ["Thành", "Good for most things: weddings, opening, moving house."],
  ["Thu", "Good for collecting debts, harvesting and storing; avoid funerals and travel."],
  ["Khai", "Good for opening, starting work and weddings; avoid burials."],
  ["Bế", "Good for building dams and closing holes; avoid most other work."],
];
// Nhị thập bát tú xoay vòng theo ngày; sao tốt theo lịch vạn niên phổ biến
const MANSIONS = [
  "Giác Mộc Giao", "Cang Kim Long", "Đê Thổ Lạc", "Phòng Nhật Thố", "Tâm Nguyệt Hồ", "Vĩ Hỏa Hổ", "Cơ Thủy Báo",
  "Đẩu Mộc Giải", "Ngưu Kim Ngưu", "Nữ Thổ Bức", "Hư Nhật Thử", "Nguy Nguyệt Yến", "Thất Hỏa Trư", "Bích Thủy Du",
  "Khuê Mộc Lang", "Lâu Kim Cẩu", "Vị Thổ Trĩ", "Mão Nhật Kê", "Tất Nguyệt Ô", "Chủy Hỏa Hầu", "Sâm Thủy Viên",
  "Tỉnh Mộc Hãn", "Quỷ Kim Dương", "Liễu Thổ Chương", "Tinh Nhật Mã", "Trương Nguyệt Lộc", "Dực Hỏa Xà", "Chẩn Thủy Dẫn",
];
const GOOD_MANSIONS = [0, 3, 5, 6, 7, 12, 13, 15, 16, 18, 20, 21, 25, 27];
// Hướng xuất hành theo can ngày (Giáp..Quý); Hắc thần theo vòng 60 ngày, bắt đầu Kỷ Dậu ở Đông Bắc, 16 ngày ở trên trời
const HY_THAN = ["Northeast", "Northwest", "Southwest", "South", "Southeast", "Northeast", "Northwest", "Southwest", "South", "Southeast"];
const TAI_THAN = ["Southeast", "Southeast", "East", "East", "North", "South", "Southwest", "Southwest", "West", "Northwest"];
const HAC_THAN = [[6, "Northeast"], [5, "East"], [6, "Southeast"], [5, "South"], [6, "Southwest"], [5, "West"], [6, "Northwest"], [5, "North"]];
// Ngày kỵ: Tam nương, Nguyệt kỵ theo ngày âm; Dương công kỵ theo ngày + tháng âm; Sát chủ theo chi ngày trong tháng âm
const TAM_NUONG = [3, 7, 13, 18, 22, 27];
const NGUYET_KY = [5, 14, 23];
const DUONG_CONG = { 1: [13], 2: [11], 3: [9], 4: [7], 5: [5], 6: [3], 7: [8, 29], 8: [27], 9: [25], 10: [23], 11: [21], 12: [19] };
const SAT_CHU = [0, 0, 1, 1, 10, 4, 4, 1, 4, 1, 4, 7, 4]; // chỉ số theo tháng âm 1..12
// Ngày lễ: dương lịch [ngày, tháng] hoặc âm lịch (lunar)
const HOLIDAYS = [
  { name: "New Year's Day", d: 1, m: 1 },
  { name: "Lunar New Year (Tết)", d: 1, m: 1, lunar: true },
  { name: "Lantern Festival (Rằm tháng Giêng)", d: 15, m: 1, lunar: true },
  { name: "Cold Food Festival (Hàn thực)", d: 3, m: 3, lunar: true },
  { name: "Hung Kings' Festival", d: 10, m: 3, lunar: true },
  { name: "Reunification Day", d: 30, m: 4 },
  { name: "Labour Day", d: 1, m: 5 },
  { name: "Buddha's Birthday (Phật đản)", d: 15, m: 4, lunar: true },
  { name: "Double Fifth Festival (Đoan ngọ)", d: 5, m: 5, lunar: true },
  { name: "Vu Lan", d: 15, m: 7, lunar: true },
  { name: "Mid-Autumn Festival", d: 15, m: 8, lunar: true },
  { name: "National Day", d: 2, m: 9 },
  { name: "Kitchen Gods Day (ông Táo)", d: 23, m: 12, lunar: true },
];

function jdFromDate(dd, mm, yy) {
  const a = INT((14 - mm) / 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  return dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - INT(y / 100) + INT(y / 400) - 32045;
}

function jdToDate(jd) {
  const a = jd + 32044;
  const b = INT((4 * a + 3) / 146097);
  const c = a - INT((b * 146097) / 4);
  const d = INT((4 * c + 3) / 1461);
  const e = c - INT((1461 * d) / 4);
  const m = INT((5 * e + 2) / 153);
  return [e - INT((153 * m + 2) / 5) + 1, m + 3 - 12 * INT(m / 10), b * 100 + d - 4800 + INT(m / 10)];
}

// Thời điểm sóc thứ k (ngày Julius, giờ UTC)
function newMoon(k) {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  let jd = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  jd += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 = C1 + 0.001 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  const deltat = T < -11 ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3 : -0.000278 + 0.000265 * T + 0.000262 * T2;
  return jd + C1 - deltat;
}

// Kinh độ mặt trời (radian, 0..2π)
function sunLongitude(jdn) {
  const T = (jdn - 2451545.0) / 36525;
  const T2 = T * T;
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M);
  const L = (L0 + DL) * dr;
  return L - PI * 2 * INT(L / (PI * 2));
}

const newMoonDay = (k) => INT(newMoon(k) + 0.5 + TZ / 24);
const sunSlot = (jd) => INT((sunLongitude(jd - 0.5 - TZ / 24) / PI) * 6);
// Tiết khí của ngày (0 = Xuân Phân): xét lúc hết ngày, nên ngày giao tiết mang tên tiết mới
const termAt = (jd) => INT(sunLongitude(jd + 0.5 - TZ / 24) / dr / 15) % 24;

function lunarMonth11(yy) {
  const k = INT((jdFromDate(31, 12, yy) - 2415021) / 29.530588853);
  const nm = newMoonDay(k);
  return sunSlot(nm) >= 9 ? newMoonDay(k - 1) : nm;
}

function leapMonthOffset(a11) {
  const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let i = 1;
  let arc = sunSlot(newMoonDay(k + i));
  let last;
  do {
    last = arc;
    i++;
    arc = sunSlot(newMoonDay(k + i));
  } while (arc !== last && i < 14);
  return i - 1;
}

// Dương -> âm: { day, month, year, leap, monthStart (ngày Julius mùng 1) }
function solarToLunar(dd, mm, yy) {
  const jd = jdFromDate(dd, mm, yy);
  const k = INT((jd - 2415021.076998695) / 29.530588853);
  let monthStart = newMoonDay(k + 1);
  if (monthStart > jd) monthStart = newMoonDay(k);
  let a11 = lunarMonth11(yy);
  let b11 = a11;
  let year;
  if (a11 >= monthStart) {
    year = yy;
    a11 = lunarMonth11(yy - 1);
  } else {
    year = yy + 1;
    b11 = lunarMonth11(yy + 1);
  }
  const diff = INT((monthStart - a11) / 29);
  let leap = false;
  let month = diff + 11;
  if (b11 - a11 > 365) {
    const leapOff = leapMonthOffset(a11);
    if (diff >= leapOff) {
      month = diff + 10;
      if (diff === leapOff) leap = true;
    }
  }
  if (month > 12) month -= 12;
  if (month >= 11 && diff < 4) year -= 1;
  return { day: jd - monthStart + 1, month, year, leap, monthStart };
}

// Âm -> dương (tháng không nhuận): ngày Julius
function lunarToJd(day, month, year) {
  let a11, b11;
  if (month < 11) {
    a11 = lunarMonth11(year - 1);
    b11 = lunarMonth11(year);
  } else {
    a11 = lunarMonth11(year);
    b11 = lunarMonth11(year + 1);
  }
  let off = mod(month - 11, 12);
  if (b11 - a11 > 365 && off >= leapMonthOffset(a11)) off += 1;
  const k = INT(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  return newMoonDay(k + off) + day - 1;
}

const canChi = (can, chi) => `${CAN[mod(can, 10)]} ${CHI[mod(chi, 12)]}`;
// Nạp âm của cặp can chi trong vòng 60 hoa giáp
const napAm = (can, chi) => {
  for (let n = 0; n < 60; n++) if (n % 10 === mod(can, 10) && n % 12 === mod(chi, 12)) return NAP_AM[INT(n / 2)];
  return "";
};
// Sao trong vòng 12 sao và có phải sao hoàng đạo không
const star = (baseChi, chi) => {
  const pos = mod(chi - mod(baseChi * 2 + 8, 12), 12);
  return { star: STARS[pos], good: GOOD_STARS.includes(pos) };
};
const pad = (n) => String(n).padStart(2, "0");
// Tuổi xung ngày: chi xung với chi ngày và nạp âm khắc / bị khắc nạp âm ngày (Mộc khắc Thổ khắc Thủy khắc Hỏa khắc Kim khắc Mộc)
const KHAC = ["Mộc", "Thổ", "Thủy", "Hỏa", "Kim"];
const element = (can, chi) => KHAC.indexOf(napAm(can, chi).split(" ").pop());
function clashAges(canDay, chiDay) {
  const e = element(canDay, chiDay);
  const out = [];
  for (let i = 0; i < 10; i += 2) {
    const f = element(canDay + i, chiDay + 6);
    if (mod(f - e, 5) === 1 || mod(e - f, 5) === 1) out.push(canChi(canDay + i, chiDay + 6));
  }
  return out;
}

const fmtDate = (jd) => {
  const [d, m] = jdToDate(jd);
  return `${pad(d)}/${pad(m)}`;
};

// Ngày lễ trong 120 ngày tới, thêm mùng 1 và rằm gần nhất (trừ khi trùng một ngày lễ)
function upcomingHolidays(jdToday, yy, l, daysAhead = 120) {
  const out = [];
  const add = (name, jd) => {
    const left = jd - jdToday;
    if (left >= 0 && left <= daysAhead && !out.some((h) => h.jd === jd)) out.push({ name, jd, date: fmtDate(jd), daysLeft: left });
  };
  for (const y of [yy - 1, yy, yy + 1]) for (const h of HOLIDAYS) add(h.name, h.lunar ? lunarToJd(h.d, h.m, y) : jdFromDate(h.d, h.m, y));
  const nextStart = l.monthStart + l.monthDays;
  add("Mùng 1 (lunar month starts)", l.day === 1 ? jdToday : nextStart);
  add("Rằm (full moon day)", l.day <= 15 ? l.monthStart + 14 : nextStart + 14);
  return out.sort((a, b) => a.daysLeft - b.daysLeft).slice(0, 6).map(({ jd, ...h }) => h);
}

function lunarOf(dd, mm, yy) {
  const l = solarToLunar(dd, mm, yy);
  const nextStart = newMoonDay(INT((l.monthStart - 2415021.076998695) / 29.530588853 + 0.5) + 1);
  return { ...l, monthDays: nextStart - l.monthStart };
}

// Ngày kỵ của ngày âm (day, month) có chi ngày chiDay
function badDays(l, chiDay) {
  const out = [];
  if (TAM_NUONG.includes(l.day)) out.push("Tam nương");
  if (NGUYET_KY.includes(l.day)) out.push("Nguyệt kỵ");
  if (DUONG_CONG[l.month].includes(l.day)) out.push("Dương công kỵ");
  if (mod(chiDay, 12) === SAT_CHU[l.month]) out.push("Sát chủ");
  return out;
}

function hacThan(jd) {
  let off = mod(jd + 49 - 45, 60); // vị trí trong vòng 60 ngày tính từ Kỷ Dậu
  for (const [days, dir] of HAC_THAN) {
    if (off < days) return dir;
    off -= days;
  }
  return "In the sky (no direction to avoid)";
}

// Thông tin âm lịch của một ngày dương (dd/mm/yy); now cho giờ can chi khi là hôm nay
function info(dd, mm, yy, now = new Date()) {
  const jd = jdFromDate(dd, mm, yy);
  const jdNow = jdFromDate(now.getDate(), now.getMonth() + 1, now.getFullYear());
  const isToday = jd === jdNow;
  const l = lunarOf(dd, mm, yy);
  const canDay = jd + 9;
  const chiDay = jd + 1;
  const canMonth = l.year * 12 + l.month + 3;
  const chiMonth = l.month + 1;
  const canYear = l.year + 6;
  const chiYear = l.year + 8;
  const chiHour = isToday ? INT(((now.getHours() + 1) % 24) / 2) : -1;
  const day = star(chiMonth, chiDay);
  const term = termAt(jd);
  let next = 1;
  while (next < 20 && termAt(jd + next) === term) next++;
  const truc = TRUC[mod(chiDay - (INT(mod(term - 21, 24) / 2) + 2), 12)];
  const mansion = mod(jd + 11, 28);
  const hours = CHI.map((name, i) => {
    const from = (i * 2 + 23) % 24;
    return { chi: name, range: `${pad(from)}:00–${pad((from + 1) % 24)}:59`, canChi: canChi(canDay * 2 + i, i), ...star(chiDay, i), now: i === chiHour };
  });
  return {
    today: isToday,
    date: `${yy}-${pad(mm)}-${pad(dd)}`,
    weekday: WEEKDAYS[mod(jd + 1, 7)],
    solar: `${pad(dd)}/${pad(mm)}/${yy}`,
    day: l.day,
    month: l.month,
    year: l.year,
    leap: l.leap,
    monthDays: l.monthDays,
    hourCanChi: isToday ? canChi(canDay * 2 + chiHour, chiHour) : "",
    dayCanChi: canChi(canDay, chiDay),
    monthCanChi: canChi(canMonth, chiMonth),
    yearCanChi: canChi(canYear, chiYear),
    dayNapAm: napAm(canDay, chiDay),
    monthNapAm: napAm(canMonth, chiMonth),
    yearNapAm: napAm(canYear, chiYear),
    solarTerm: SOLAR_TERMS[term],
    nextTerm: { name: SOLAR_TERMS[termAt(jd + next)], date: fmtDate(jd + next), daysLeft: next },
    dayStar: day.star,
    auspicious: day.good,
    truc: truc[0],
    trucNote: truc[1],
    mansion: MANSIONS[mansion],
    mansionGood: GOOD_MANSIONS.includes(mansion),
    clash: CHI[mod(chiDay + 6, 12)],
    clashAges: clashAges(canDay, chiDay),
    badDays: badDays(l, chiDay),
    hyThan: HY_THAN[mod(canDay, 10)],
    taiThan: TAI_THAN[mod(canDay, 10)],
    hacThan: hacThan(jd),
    hours,
    holidays: upcomingHolidays(jdNow, now.getFullYear(), isToday ? l : lunarOf(now.getDate(), now.getMonth() + 1, now.getFullYear())),
  };
}

// Thông tin âm lịch của ngày giờ hiện tại trên máy
const today = (now = new Date()) => info(now.getDate(), now.getMonth() + 1, now.getFullYear(), now);

// Lưới tháng dương: ngày âm, hoàng đạo, ngày lễ của từng ngày; firstWeekday 0 = Chủ nhật
function month(yy, mm, now = new Date()) {
  const first = jdFromDate(1, mm, yy);
  const len = jdFromDate(1, mm === 12 ? 1 : mm + 1, mm === 12 ? yy + 1 : yy) - first;
  const jdNow = jdFromDate(now.getDate(), now.getMonth() + 1, now.getFullYear());
  const days = [];
  for (let d = 1; d <= len; d++) {
    const jd = first + d - 1;
    const l = solarToLunar(d, mm, yy);
    const holiday = HOLIDAYS.find((h) => (h.lunar ? !l.leap && h.d === l.day && h.m === l.month : h.d === d && h.m === mm));
    const term = termAt(jd);
    days.push({
      d,
      lunarDay: l.day,
      lunarMonth: l.month,
      leap: l.leap,
      canChi: canChi(jd + 9, jd + 1),
      good: star(l.month + 1, jd + 1).good,
      holiday: holiday?.name || "",
      term: termAt(jd - 1) !== term ? SOLAR_TERMS[term] : "",
      today: jd === jdNow,
    });
  }
  return { year: yy, month: mm, firstWeekday: mod(first + 1, 7), days };
}

module.exports = { today, info, month, solarToLunar };
