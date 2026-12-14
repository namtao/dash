// Giá coin cho menu bar macOS (src/menubar.js): lấy từ API public (không cần key) của Binance, OKX, Bitget, tính % đổi
// từ 00:00 UTC. Bấm vào coin thì lấy thêm chi tiết: cao / thấp / khối lượng 24h, mark, index, funding, open interest,
// tỉ lệ long/short và nến 1h trong 24h. Tên, vốn hoá và logo lấy từ CoinGecko, logo lưu ở .cache/coin-logos.
const fs = require("fs");
const path = require("path");
const store = require("./store");

const LOGO_DIR = path.join(store.ROOT, ".cache", "coin-logos");
const LOGO_TTL = 30 * 24 * 3600e3; // logo gần như không đổi, API public của CoinGecko lại giới hạn lượt gọi
const INFO_TTL = 10 * 60e3; // vốn hoá, thứ hạng
const DETAIL_TTL = 4000;

async function getJson(url) {
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { Accept: "application/json" } });
  } catch (e) {
    throw new Error(e.name === "TimeoutError" ? "Timed out" : e.cause?.code || e.message);
  }
  if (!res.ok) throw new Error(res.status === 400 || res.status === 404 ? "Not listed" : `HTTP ${res.status}`);
  return res.json();
}

const pct = (now, open) => (open ? ((now - open) / open) * 100 : 0);
const num = (x) => (x == null || x === "" || !Number.isFinite(Number(x)) ? null : Number(x));
// Mỗi phần chi tiết gọi riêng một API: phần nào lỗi thì bỏ trống phần đó, không làm hỏng cả bảng
const settle = async (parts) => {
  const keys = Object.keys(parts);
  const res = await Promise.allSettled(Object.values(parts));
  return Object.fromEntries(keys.map((k, i) => [k, res[i].status === "fulfilled" ? res[i].value : null]));
};
const okxData = async (url) => (await getJson(url)).data?.[0];

const EXCHANGES = {
  binance: {
    label: "Binance",
    async price(sym, market) {
      const base = market === "futures" ? "https://fapi.binance.com/fapi/v1/klines" : "https://api.binance.com/api/v3/klines";
      const d = (await getJson(`${base}?symbol=${sym}USDT&interval=1d&limit=1`))[0];
      if (!d) throw new Error("Not listed");
      return { price: Number(d[4]), change: pct(Number(d[4]), Number(d[1])) };
    },
    async details(sym, market) {
      const s = `${sym}USDT`;
      const api = market === "futures" ? "https://fapi.binance.com/fapi/v1" : "https://api.binance.com/api/v3";
      const futures = market === "futures";
      const r = await settle({
        t: getJson(`${api}/ticker/24hr?symbol=${s}`),
        k: getJson(`${api}/klines?symbol=${s}&interval=1h&limit=24`),
        p: futures && getJson(`${api}/premiumIndex?symbol=${s}`),
        oi: futures && getJson(`${api}/openInterest?symbol=${s}`),
        ls: futures && getJson(`https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=${s}&period=5m&limit=1`),
      });
      if (!r.t) throw new Error("Not listed");
      const mark = num(r.p?.markPrice);
      const oi = num(r.oi?.openInterest);
      const ls = r.ls?.[0];
      return {
        change24h: num(r.t.priceChangePercent),
        high24h: num(r.t.highPrice),
        low24h: num(r.t.lowPrice),
        volume24h: num(r.t.quoteVolume),
        candles: (r.k || []).map((c) => Number(c[4])),
        mark,
        index: num(r.p?.indexPrice),
        fundingRate: num(r.p?.lastFundingRate),
        nextFunding: num(r.p?.nextFundingTime),
        oi,
        oiUsd: oi != null && mark != null ? oi * mark : null,
        longShort: num(ls?.longShortRatio),
        longPct: ls ? num(ls.longAccount) * 100 : null,
      };
    },
  },
  okx: {
    label: "OKX",
    async price(sym, market) {
      const id = market === "futures" ? `${sym}-USDT-SWAP` : `${sym}-USDT`;
      const d = await okxData(`https://www.okx.com/api/v5/market/ticker?instId=${id}`);
      if (!d) throw new Error("Not listed");
      // sodUtc0: giá mở đầu ngày 00:00 UTC
      return { price: Number(d.last), change: pct(Number(d.last), Number(d.sodUtc0)) };
    },
    async details(sym, market) {
      const futures = market === "futures";
      const id = futures ? `${sym}-USDT-SWAP` : `${sym}-USDT`;
      const api = "https://www.okx.com/api/v5";
      const r = await settle({
        t: okxData(`${api}/market/ticker?instId=${id}`),
        k: getJson(`${api}/market/candles?instId=${id}&bar=1H&limit=24`),
        f: futures && okxData(`${api}/public/funding-rate?instId=${id}`),
        oi: futures && okxData(`${api}/public/open-interest?instType=SWAP&instId=${id}`),
        m: futures && okxData(`${api}/public/mark-price?instType=SWAP&instId=${id}`),
        ix: futures && okxData(`${api}/market/index-tickers?instId=${sym}-USDT`),
        ls: futures && getJson(`${api}/rubik/stat/contracts/long-short-account-ratio?ccy=${sym}&period=5m`),
      });
      if (!r.t) throw new Error("Not listed");
      const last = Number(r.t.last);
      const ratio = num(r.ls?.data?.[0]?.[1]);
      return {
        change24h: pct(last, Number(r.t.open24h)),
        high24h: num(r.t.high24h),
        low24h: num(r.t.low24h),
        // volCcy24h: hợp đồng swap tính theo coin, spot tính theo USDT
        volume24h: futures && num(r.t.volCcy24h) != null ? num(r.t.volCcy24h) * last : num(r.t.volCcy24h),
        candles: (r.k?.data || []).map((c) => Number(c[4])).reverse(), // OKX trả nến mới nhất trước
        mark: num(r.m?.markPx),
        index: num(r.ix?.idxPx),
        fundingRate: num(r.f?.fundingRate),
        nextFunding: num(r.f?.fundingTime), // fundingTime là lần thanh toán sắp tới
        oi: num(r.oi?.oiCcy),
        oiUsd: num(r.oi?.oiUsd),
        longShort: ratio,
        longPct: ratio != null ? (ratio / (1 + ratio)) * 100 : null,
      };
    },
  },
  bitget: {
    label: "Bitget",
    async price(sym, market) {
      const url =
        market === "futures"
          ? `https://api.bitget.com/api/v2/mix/market/ticker?symbol=${sym}USDT&productType=USDT-FUTURES`
          : `https://api.bitget.com/api/v2/spot/market/tickers?symbol=${sym}USDT`;
      const d = (await getJson(url)).data?.[0];
      if (!d) throw new Error("Not listed");
      // changeUtc24h: Bitget đã tính sẵn tỉ lệ đổi từ 00:00 UTC
      return { price: Number(d.lastPr), change: Number(d.changeUtc24h) * 100 };
    },
    async details(sym, market) {
      const s = `${sym}USDT`;
      const futures = market === "futures";
      const mix = "https://api.bitget.com/api/v2/mix/market";
      const pt = "productType=USDT-FUTURES";
      const r = await settle({
        t: futures ? getJson(`${mix}/ticker?symbol=${s}&${pt}`) : getJson(`https://api.bitget.com/api/v2/spot/market/tickers?symbol=${s}`),
        k: futures
          ? getJson(`${mix}/candles?symbol=${s}&${pt}&granularity=1H&limit=24`)
          : getJson(`https://api.bitget.com/api/v2/spot/market/candles?symbol=${s}&granularity=1h&limit=24`),
        ft: futures && getJson(`${mix}/funding-time?symbol=${s}&${pt}`),
        ls: futures && getJson(`${mix}/account-long-short?symbol=${s}&period=5m`),
      });
      const t = r.t?.data?.[0];
      if (!t) throw new Error("Not listed");
      const mark = num(t.markPrice);
      const oi = num(t.holdingAmount);
      const ls = r.ls?.data?.at(-1); // dữ liệu cũ trước, mới sau
      return {
        change24h: num(t.change24h) * 100,
        high24h: num(t.high24h),
        low24h: num(t.low24h),
        volume24h: num(t.quoteVolume),
        candles: (r.k?.data || []).map((c) => Number(c[4])),
        mark,
        index: num(t.indexPrice),
        fundingRate: futures ? num(t.fundingRate) : null,
        nextFunding: num(r.ft?.data?.[0]?.nextFundingTime),
        oi,
        oiUsd: oi != null && mark != null ? oi * mark : null,
        longShort: num(ls?.longShortAccountRatio),
        longPct: ls ? num(ls.longAccountRatio) * 100 : null,
      };
    },
  },
};

// ---------- tên, vốn hoá, logo (CoinGecko) ----------
const info = new Map(); // SYM -> { name, marketCap, rank, logo, at }

async function saveLogo(sym, url) {
  const file = path.join(LOGO_DIR, `${sym}.png`);
  try {
    if (Date.now() - fs.statSync(file).mtimeMs < LOGO_TTL) return file;
  } catch {}
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    fs.mkdirSync(LOGO_DIR, { recursive: true });
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    return file;
  } catch {
    return null;
  }
}

// Một lượt gọi cho mọi coin thiếu hoặc cũ. Trùng ký hiệu thì lấy coin vốn hoá lớn nhất (CoinGecko xếp sẵn).
// Kim loại trên sàn futures: CoinGecko chỉ có token trùng ký hiệu (sai tên, vốn hoá). Lấy logo từ token
// vàng thật (XAUT); không có thì menu bar tự vẽ biểu tượng. Vốn hoá của token không phải của kim loại nên bỏ.
const METALS = { XAU: { name: "Gold", logoFrom: "XAUT" }, XAG: { name: "Silver" } };

async function coinInfo(symbols) {
  const stale = symbols.filter((s) => !(Date.now() - (info.get(s)?.at || 0) < INFO_TTL));
  const lookup = (s) => (METALS[s] ? METALS[s].logoFrom : s);
  const query = stale.map(lookup).filter(Boolean);
  if (!query.length) for (const s of stale) info.set(s, { name: METALS[s].name, at: Date.now() });
  else {
    try {
      const list = await getJson(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&symbols=${query.join(",").toLowerCase()}`);
      const first = {};
      for (const c of Array.isArray(list) ? list : []) first[c.symbol.toUpperCase()] ??= c;
      await Promise.all(
        stale.map(async (s) => {
          const c = first[lookup(s)];
          const metal = METALS[s];
          info.set(s, { name: metal?.name || c?.name || null, marketCap: metal ? null : num(c?.market_cap), rank: metal ? null : num(c?.market_cap_rank), logo: await saveLogo(s, c?.image), at: Date.now() });
        })
      );
    } catch {
      // CoinGecko lỗi / hết lượt: dùng logo đã lưu, thử lại sau một phút
      for (const s of stale) info.set(s, { ...info.get(s), name: METALS[s]?.name ?? info.get(s)?.name, logo: info.get(s)?.logo || (await saveLogo(s, null)), at: Date.now() - INFO_TTL + 60e3 });
    }
  }
  return Object.fromEntries(symbols.map((s) => [s, info.get(s) || {}]));
}

// ---------- giá cho menu bar ----------
const state = { key: "", data: null, fetchedAt: 0, inflight: null, inflightKey: "" };

async function fetchAll(conf) {
  const ex = EXCHANGES[conf.exchange];
  const [results, meta] = await Promise.all([Promise.allSettled(conf.coins.map((sym) => ex.price(sym, conf.market))), coinInfo(conf.coins)]);
  return results.map((r, i) => {
    const symbol = conf.coins[i];
    const { name = null, logo = null } = meta[symbol];
    return r.status === "fulfilled" && Number.isFinite(r.value.price) ? { symbol, name, logo, ...r.value } : { symbol, name, logo, error: r.reason?.message || "No price" };
  });
}

// Trả về cấu hình hiện tại kèm giá; đổi cấu hình (sàn, thị trường, danh sách coin) thì lấy lại ngay.
async function prices(force = false) {
  const conf = store.load().crypto;
  const key = JSON.stringify([conf.exchange, conf.market, conf.coins]);
  const fresh = state.key === key && Date.now() - state.fetchedAt < (force ? 3000 : conf.refreshSec * 1000 - 500);
  if (!fresh && conf.coins.length) {
    // Lượt đang chạy là của cấu hình cũ thì đợi nó xong rồi lấy lại theo cấu hình mới
    if (state.inflight && state.inflightKey !== key) await state.inflight;
    if (!state.inflight) {
      state.inflightKey = key;
      state.inflight = fetchAll(conf)
        .then((data) => Object.assign(state, { key, data, fetchedAt: Date.now() }))
        .finally(() => (state.inflight = null));
    }
    await state.inflight;
  }
  const coins = state.key === key && state.data ? state.data : conf.coins.map((symbol) => ({ symbol }));
  return { ...conf, exchangeLabel: EXCHANGES[conf.exchange].label, exchanges: Object.fromEntries(Object.entries(EXCHANGES).map(([k, v]) => [k, v.label])), coins, fetchedAt: state.key === key ? state.fetchedAt : 0 };
}

// ---------- chi tiết một coin (bảng khi bấm vào menu bar) ----------
const detailCache = new Map(); // key -> { at, data }

async function details(sym) {
  const conf = store.load().crypto;
  if (!conf.coins.includes(sym)) throw new Error("Unknown coin");
  const key = `${conf.exchange}:${conf.market}:${sym}`;
  const hit = detailCache.get(key);
  if (hit && Date.now() - hit.at < DETAIL_TTL) return hit.data;
  const ex = EXCHANGES[conf.exchange];
  const [price, d, meta] = await Promise.all([ex.price(sym, conf.market), ex.details(sym, conf.market), coinInfo([sym])]);
  const { name = null, marketCap = null, rank = null, logo = null } = meta[sym];
  const data = { symbol: sym, ...price, ...d, name, marketCap, rank, logo, fetchedAt: Date.now() };
  detailCache.set(key, { at: Date.now(), data });
  return data;
}

module.exports = { prices, details };
