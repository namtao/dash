"use strict";
// Kiểm tra chung cho mọi request HTTP và WebSocket, tách khỏi server.js để test được (không cần node_modules).
// - Host lạ thì chặn: chống DNS rebinding.
// - Request ghi (khác GET) phải có header X-Dash: 1: trang khác không gửi được header tuỳ ý mà không qua CORS preflight.
// - WebSocket: trình duyệt không cho thêm header khi mở WebSocket, nên đòi Origin trùng Host.
const httpError = (status, message) => Object.assign(new Error(message), { status });

// dash.localhost: trình duyệt tự trỏ *.localhost về 127.0.0.1, và cookie của tên riêng này không bị gửi sang các cổng
// localhost khác (dev server, Portainer…) như cookie của "localhost" / "127.0.0.1".
const LOCAL_HOSTS = ["127.0.0.1", "localhost", "[::1]", "dash.localhost"];

const hostOf = (headers) => String(headers.host || "").replace(/:\d+$/, "");

// extraHosts: host trong settings, địa chỉ / tên MagicDNS của listener Tailscale
function checkRequest(req, extraHosts = []) {
  const host = hostOf(req.headers);
  if (!host || ![...LOCAL_HOSTS, ...extraHosts.filter(Boolean)].includes(host)) throw httpError(403, "Host not allowed");
  if (req.method !== "GET" && req.headers["x-dash"] !== "1") throw httpError(403, "Missing X-Dash header");
}

function checkUpgrade(req, extraHosts = []) {
  checkRequest({ method: "GET", headers: req.headers }, extraHosts);
  let origin = null;
  try {
    origin = req.headers.origin ? new URL(req.headers.origin) : null;
  } catch {}
  if (!origin || origin.host !== req.headers.host) throw httpError(403, "Bad origin");
}

module.exports = { LOCAL_HOSTS, hostOf, checkRequest, checkUpgrade };
