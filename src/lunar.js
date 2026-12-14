// Âm lịch Việt Nam cho menu bar macOS (src/menubar.js): thuật toán của Hồ Ngọc Đức (múi giờ +7), tính tại chỗ, không gọi
// mạng. Trả về ngày âm, can chi giờ / ngày / tháng / năm, nạp âm, tiết khí, sao trực nhật, hoàng đạo / hắc đạo, tuổi xung,
// 12 giờ trong ngày và các ngày lễ sắp tới.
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
// Ngày lễ: dương lịch [ngày, tháng] hoặc âm lịch (lunar)
const HOLIDAYS = [
  { name: "New Year's Day", d: 1, m: 1 },
  { name: "Lunar New Year (Tết)", d: 1, m: 1, lunar: true },
  { name: "Hung Kings' Festival", d: 10, m: 3, lunar: true },
  { name: "Reunification Day", d: 30, m: 4 },
  { name: "Labour Day", d: 1, m: 5 },
  { name: "Mid-Autumn Festival", d: 15, m: 8, lunar: true },
  { name: "National Day", d: 2, m: 9 },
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

function upcomingHolidays(jdToday, yy, daysAhead = 120) {
  const out = [];
  for (const y of [yy - 1, yy, yy + 1]) {
    for (const h of HOLIDAYS) {
      const jd = h.lunar ? lunarToJd(h.d, h.m, y) : jdFromDate(h.d, h.m, y);
      const left = jd - jdToday;
      if (left < 0 || left > daysAhead) continue;
      const [d, m] = jdToDate(jd);
      out.push({ name: h.name, date: `${pad(d)}/${pad(m)}`, daysLeft: left });
    }
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft).slice(0, 5);
}

// Thông tin âm lịch của ngày giờ hiện tại trên máy
function today(now = new Date()) {
  const dd = now.getDate();
  const mm = now.getMonth() + 1;
  const yy = now.getFullYear();
  const jd = jdFromDate(dd, mm, yy);
  const l = solarToLunar(dd, mm, yy);
  const canDay = jd + 9;
  const chiDay = jd + 1;
  const canMonth = l.year * 12 + l.month + 3;
  const chiMonth = l.month + 1;
  const canYear = l.year + 6;
  const chiYear = l.year + 8;
  const chiHour = INT(((now.getHours() + 1) % 24) / 2);
  const day = star(chiMonth, chiDay);
  const nextStart = newMoonDay(INT((l.monthStart - 2415021.076998695) / 29.530588853 + 0.5) + 1);
  const hours = CHI.map((name, i) => {
    const from = (i * 2 + 23) % 24;
    return { chi: name, range: `${pad(from)}:00–${pad((from + 1) % 24)}:59`, canChi: canChi(canDay * 2 + i, i), ...star(chiDay, i), now: i === chiHour };
  });
  return {
    weekday: WEEKDAYS[now.getDay()],
    solar: `${pad(dd)}/${pad(mm)}/${yy}`,
    day: l.day,
    month: l.month,
    year: l.year,
    leap: l.leap,
    monthDays: nextStart - l.monthStart,
    hourCanChi: canChi(canDay * 2 + chiHour, chiHour),
    dayCanChi: canChi(canDay, chiDay),
    monthCanChi: canChi(canMonth, chiMonth),
    yearCanChi: canChi(canYear, chiYear),
    dayNapAm: napAm(canDay, chiDay),
    monthNapAm: napAm(canMonth, chiMonth),
    yearNapAm: napAm(canYear, chiYear),
    solarTerm: SOLAR_TERMS[INT((sunLongitude(jd - 0.5 - TZ / 24) / dr) / 15) % 24],
    dayStar: day.star,
    auspicious: day.good,
    clash: CHI[mod(chiDay + 6, 12)],
    hours,
    holidays: upcomingHolidays(jd, yy),
  };
}

module.exports = { today, solarToLunar };
