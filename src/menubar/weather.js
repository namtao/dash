// Thời tiết cho menu bar macOS (src/menubar.js): Open-Meteo (API public, không cần key). Một lượt gọi lấy hiện tại, 24 giờ
// tới và 7 ngày của mọi thành phố, thêm một lượt chất lượng không khí (US AQI, PM2.5). Thành phố đầu danh sách hiện trên
// menu bar. Thêm thành phố bằng tên qua API geocoding của Open-Meteo. Cấu hình ở projects.json, mục weather.
const store = require("../store");

const CURRENT = "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,precipitation,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,visibility";
const HOURLY = "temperature_2m,weather_code,precipitation_probability,is_day";
const DAILY = "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,precipitation_sum,uv_index_max";
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

async function getJson(url) {
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { Accept: "application/json" } });
  } catch (e) {
    throw new Error(e.name === "TimeoutError" ? "Timed out" : e.cause?.code || e.message);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const num = (x) => (x == null || !Number.isFinite(Number(x)) ? null : Number(x));
const coords = (cities) => `latitude=${cities.map((c) => c.lat).join(",")}&longitude=${cities.map((c) => c.lon).join(",")}`;

// Một thành phố trả về object, nhiều thành phố trả về mảng theo đúng thứ tự gửi
function shape(city, f, aq) {
  const c = f.current || {};
  const h = f.hourly || {};
  const d = f.daily || {};
  const today = d.time?.[0];
  return {
    ...city,
    now: {
      time: c.time,
      temp: num(c.temperature_2m),
      feels: num(c.apparent_temperature),
      humidity: num(c.relative_humidity_2m),
      code: num(c.weather_code),
      isDay: c.is_day !== 0,
      precipitation: num(c.precipitation),
      cloud: num(c.cloud_cover),
      pressure: num(c.pressure_msl),
      wind: num(c.wind_speed_10m),
      windDir: num(c.wind_direction_10m),
      gusts: num(c.wind_gusts_10m),
      uv: num(c.uv_index),
      visibility: num(c.visibility),
    },
    hourly: (h.time || []).map((t, i) => ({
      time: t.slice(11, 16),
      temp: num(h.temperature_2m?.[i]),
      code: num(h.weather_code?.[i]),
      rain: num(h.precipitation_probability?.[i]),
      isDay: h.is_day?.[i] !== 0,
    })),
    daily: (d.time || []).map((t, i) => ({
      date: t,
      label: t === today ? "Today" : WEEKDAYS[new Date(`${t}T00:00:00Z`).getUTCDay()],
      code: num(d.weather_code?.[i]),
      max: num(d.temperature_2m_max?.[i]),
      min: num(d.temperature_2m_min?.[i]),
      rain: num(d.precipitation_probability_max?.[i]),
      rainSum: num(d.precipitation_sum?.[i]),
      uv: num(d.uv_index_max?.[i]),
      sunrise: d.sunrise?.[i]?.slice(11, 16) || null,
      sunset: d.sunset?.[i]?.slice(11, 16) || null,
    })),
    aqi: num(aq?.current?.us_aqi),
    pm25: num(aq?.current?.pm2_5),
  };
}

async function fetchAll(cities) {
  const q = coords(cities);
  const [f, aq] = await Promise.allSettled([
    getJson(`https://api.open-meteo.com/v1/forecast?${q}&current=${CURRENT}&hourly=${HOURLY}&daily=${DAILY}&timezone=auto&forecast_days=7&forecast_hours=24`),
    getJson(`https://air-quality-api.open-meteo.com/v1/air-quality?${q}&current=us_aqi,pm2_5&timezone=auto`),
  ]);
  if (f.status === "rejected") throw f.reason;
  const list = [].concat(f.value);
  const air = aq.status === "fulfilled" ? [].concat(aq.value) : []; // không khí lỗi thì bỏ trống phần đó
  return cities.map((c, i) => shape(c, list[i] || {}, air[i]));
}

const state = { key: "", data: null, fetchedAt: 0, inflight: null };

// Cấu hình kèm dữ liệu thời tiết; lấy lại khi cũ hơn refreshMin hoặc danh sách thành phố đổi
async function forecast(force = false) {
  const conf = store.load().weather;
  const key = JSON.stringify(conf.cities.map((c) => `${c.lat},${c.lon}`).sort()); // đổi thứ tự thì không cần lấy lại
  const age = Date.now() - state.fetchedAt;
  const fresh = state.key === key && age < (force ? 10e3 : conf.refreshMin * 60e3 - 1000);
  if (!fresh && conf.cities.length) {
    if (state.inflight && state.inflight.key !== key) await state.inflight.p.catch(() => {});
    if (!state.inflight) {
      const p = fetchAll(conf.cities)
        .then((data) => Object.assign(state, { key, data, fetchedAt: Date.now() }))
        .finally(() => (state.inflight = null));
      state.inflight = { key, p };
    }
    await state.inflight.p;
  }
  // Ghép dữ liệu theo toạ độ, tên và thứ tự lấy theo cấu hình hiện tại
  const byPos = new Map((state.data || []).map((d) => [`${d.lat},${d.lon}`, d]));
  const cities = conf.cities.map((c) => ({ ...(byPos.get(`${c.lat},${c.lon}`) || {}), ...c }));
  return { refreshMin: conf.refreshMin, cities, fetchedAt: state.key === key ? state.fetchedAt : 0 };
}

// Thêm thành phố theo tên (geocoding Open-Meteo) vào cuối danh sách; đã có thì giữ nguyên
async function addCity(name) {
  const q = String(name || "").trim();
  if (!q) throw new Error("Enter a city name");
  const r = (await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=en&format=json`)).results?.[0];
  if (!r) throw new Error(`"${q}" not found`);
  const city = { name: r.name, country: r.country || "", lat: r.latitude, lon: r.longitude };
  const conf = store.load().weather;
  if (!conf.cities.some((c) => c.lat === city.lat && c.lon === city.lon)) store.updateSection("weather", { ...conf, cities: [...conf.cities, city] });
  return city;
}

module.exports = { forecast, addCity };
