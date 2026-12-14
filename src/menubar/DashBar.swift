// Menu bar macOS của Dash (giá coin, thời tiết, âm lịch), chạy như process con của Dash (src/menubar.js).
// stdin: mỗi dòng một JSON từ server ({t: "modules" | "state" | "detail" | "weather" | "lunar" | "error"}); stdout: lệnh gửi
// lên server ({cmd: "detail" | "config" | "weather" | "weatherAdd" | "refresh"}). Mỗi coin đang hiện là một mục trên menu bar
// (logo + giá + % đổi từ 00:00 UTC); bấm vào mở bảng chi tiết và danh sách coin để ẩn / hiện, thêm, xoá, đổi sàn.
// Thời tiết: biểu tượng + nhiệt độ thành phố đầu danh sách; âm lịch: pha trăng + ngày / tháng âm. Mỗi phần bật / tắt
// riêng (bản tin "modules"). stdin đóng (Dash tắt) thì thoát.
import AppKit
import SwiftUI

// ---------- dữ liệu từ server ----------
struct Coin: Decodable, Identifiable {
  let symbol: String
  let price: Double?
  let change: Double?
  let error: String?
  let name: String?
  let logo: String?
  var id: String { symbol }
}

struct AppState: Decodable {
  let exchange: String
  let exchangeLabel: String
  let market: String
  let refreshSec: Double
  let exchanges: [String: String]
  let coins: [Coin]
  let hidden: [String]
  let fetchedAt: Double
}

struct Detail: Decodable {
  let symbol: String
  let price: Double?
  let change: Double?
  let change24h: Double?
  let high24h: Double?
  let low24h: Double?
  let volume24h: Double?
  let candles: [Double]?
  let mark: Double?
  let index: Double?
  let fundingRate: Double?
  let nextFunding: Double?
  let oi: Double?
  let oiUsd: Double?
  let longShort: Double?
  let longPct: Double?
  let name: String?
  let marketCap: Double?
  let rank: Double?
  let logo: String?
  let fetchedAt: Double?
}

struct Modules: Decodable {
  let coin: Bool
  let weather: Bool
  let lunar: Bool
}

struct WeatherNow: Decodable {
  let temp: Double?
  let feels: Double?
  let humidity: Double?
  let code: Int?
  let isDay: Bool?
  let precipitation: Double?
  let cloud: Double?
  let pressure: Double?
  let wind: Double?
  let windDir: Double?
  let gusts: Double?
  let uv: Double?
  let visibility: Double?
}

struct WeatherHour: Decodable, Identifiable {
  let time: String
  let temp: Double?
  let code: Int?
  let rain: Double?
  let isDay: Bool?
  var id: String { time }
}

struct WeatherDay: Decodable, Identifiable {
  let date: String
  let label: String
  let code: Int?
  let max: Double?
  let min: Double?
  let rain: Double?
  let rainSum: Double?
  let uv: Double?
  let sunrise: String?
  let sunset: String?
  var id: String { date }
}

struct City: Decodable, Identifiable {
  let name: String
  let country: String?
  let lat: Double
  let lon: Double
  let now: WeatherNow?
  let hourly: [WeatherHour]?
  let daily: [WeatherDay]?
  let aqi: Double?
  let pm25: Double?
  var id: String { "\(lat),\(lon)" }
}

struct WeatherState: Decodable {
  let refreshMin: Double
  let cities: [City]
  let fetchedAt: Double
}

struct LunarHour: Decodable, Identifiable {
  let chi: String
  let range: String
  let canChi: String
  let star: String
  let good: Bool
  let now: Bool
  var id: String { chi }
}

struct Holiday: Decodable, Identifiable {
  let name: String
  let date: String
  let daysLeft: Int
  var id: String { name + date }
}

struct NextTerm: Decodable {
  let name: String
  let date: String
  let daysLeft: Int
}

struct Lunar: Decodable {
  let today: Bool
  let date: String
  let weekday: String
  let solar: String
  let day: Int
  let month: Int
  let year: Int
  let leap: Bool
  let monthDays: Int
  let hourCanChi: String
  let dayCanChi: String
  let monthCanChi: String
  let yearCanChi: String
  let dayNapAm: String
  let monthNapAm: String
  let yearNapAm: String
  let solarTerm: String
  let nextTerm: NextTerm
  let dayStar: String
  let auspicious: Bool
  let truc: String
  let trucNote: String
  let mansion: String
  let mansionGood: Bool
  let clash: String
  let clashAges: [String]
  let badDays: [String]
  let hyThan: String
  let taiThan: String
  let hacThan: String
  let hours: [LunarHour]
  let holidays: [Holiday]
}

// Một ô của lưới tháng dương
struct LunarCell: Decodable, Identifiable {
  let d: Int
  let lunarDay: Int
  let lunarMonth: Int
  let leap: Bool
  let canChi: String
  let good: Bool
  let holiday: String
  let term: String
  let today: Bool
  var id: Int { d }
}

struct LunarMonth: Decodable {
  let year: Int
  let month: Int
  let firstWeekday: Int
  let days: [LunarCell]
}

// Bản tin từ server: đọc t trước rồi giải mã phần tương ứng
struct Head: Decodable {
  let t: String
  let module: String?
  let message: String?
}

struct DetailMsg: Decodable {
  let symbol: String?
  let error: String?
  let data: Detail?
}

struct ModulesMsg: Decodable {
  let modules: Modules
  let order: [String]?
}
struct WeatherMsg: Decodable { let weather: WeatherState }
struct LunarMsg: Decodable { let lunar: Lunar }
struct LunarMonthMsg: Decodable { let month: LunarMonth }

func send(_ obj: [String: Any]) {
  guard var d = try? JSONSerialization.data(withJSONObject: obj) else { return }
  d.append(0x0A)
  FileHandle.standardOutput.write(d)
}

// ---------- định dạng ----------
func grouped(_ v: Double, _ digits: Int) -> String {
  let f = NumberFormatter()
  f.numberStyle = .decimal
  f.locale = Locale(identifier: "en_US")
  f.minimumFractionDigits = digits
  f.maximumFractionDigits = digits
  return f.string(from: NSNumber(value: v)) ?? String(v)
}

func fmtPrice(_ p: Double?) -> String {
  guard let p else { return "–" }
  if p >= 100 { return grouped(p, 2) }
  if p >= 1 { return String(format: "%.4f", p) }
  return String(format: "%.4g", p)
}

func fmtPct(_ c: Double?) -> String {
  guard let c else { return "–" }
  return String(format: "%@%.2f%%", c > 0 ? "+" : "", c)
}

func compact(_ v: Double?, prefix: String = "$") -> String {
  guard let v else { return "–" }
  let units: [(Double, String)] = [(1e12, "T"), (1e9, "B"), (1e6, "M"), (1e3, "K")]
  for (n, u) in units where abs(v) >= n { return String(format: "%@%.2f%@", prefix, v / n, u) }
  return prefix + grouped(v, 2)
}

func countdown(_ ms: Double, from now: Date) -> String {
  let s = max(0, Int(ms / 1000 - now.timeIntervalSince1970))
  return String(format: "%02d:%02d:%02d", s / 3600, s % 3600 / 60, s % 60)
}

func clock(_ ms: Double) -> String {
  let f = DateFormatter()
  f.dateFormat = "HH:mm:ss"
  return f.string(from: Date(timeIntervalSince1970: ms / 1000))
}

func fmtTemp(_ t: Double?) -> String { t.map { "\(Int($0.rounded()))°" } ?? "–" }

// Mã thời tiết WMO -> mô tả và SF Symbol (ngày / đêm)
func wmo(_ code: Int?, day: Bool = true) -> (text: String, symbol: String) {
  switch code ?? -1 {
  case 0: return ("Clear sky", day ? "sun.max.fill" : "moon.stars.fill")
  case 1: return ("Mainly clear", day ? "sun.max.fill" : "moon.fill")
  case 2: return ("Partly cloudy", day ? "cloud.sun.fill" : "cloud.moon.fill")
  case 3: return ("Overcast", "cloud.fill")
  case 45, 48: return ("Fog", "cloud.fog.fill")
  case 51, 53, 55: return ("Drizzle", "cloud.drizzle.fill")
  case 56, 57: return ("Freezing drizzle", "cloud.sleet.fill")
  case 61: return ("Light rain", "cloud.rain.fill")
  case 63: return ("Rain", "cloud.rain.fill")
  case 65: return ("Heavy rain", "cloud.heavyrain.fill")
  case 66, 67: return ("Freezing rain", "cloud.sleet.fill")
  case 71, 73, 75, 77: return ("Snow", "cloud.snow.fill")
  case 80, 81: return ("Rain showers", day ? "cloud.sun.rain.fill" : "cloud.moon.rain.fill")
  case 82: return ("Violent rain showers", "cloud.heavyrain.fill")
  case 85, 86: return ("Snow showers", "cloud.snow.fill")
  case 95: return ("Thunderstorm", "cloud.bolt.rain.fill")
  case 96, 99: return ("Thunderstorm with hail", "cloud.bolt.rain.fill")
  default: return ("–", "thermometer.medium")
  }
}

// Màu biểu tượng thời tiết / trăng (palette: lớp chính, lớp phụ). Không dùng template (đen trên menu bar) hay multicolor
// (mây trắng, mất trên nền sáng).
let moonGold = NSColor(srgbRed: 0.93, green: 0.69, blue: 0.13, alpha: 1)
func wxColors(_ symbol: String) -> [NSColor] {
  let cloud = NSColor(srgbRed: 0.58, green: 0.64, blue: 0.72, alpha: 1)
  let accent: NSColor = symbol.contains("bolt") ? .systemYellow : symbol.contains("sun") ? .systemOrange : symbol.contains("moon") ? moonGold
    : symbol.contains("snow") ? .systemCyan : .systemBlue
  return symbol.hasPrefix("cloud") ? [cloud, accent] : symbol.hasPrefix("moonphase") ? [moonGold, moonGold.withAlphaComponent(0.35)] : [accent, accent]
}

struct WxIcon: View {
  let symbol: String
  var body: some View {
    let c = wxColors(symbol)
    Image(systemName: symbol).symbolRenderingMode(.palette).foregroundStyle(Color(nsColor: c[0]), Color(nsColor: c[1]))
  }
}

@MainActor func barSymbol(_ symbol: String, _ label: String) -> NSImage? {
  let cfg = NSImage.SymbolConfiguration(pointSize: 14, weight: .regular).applying(NSImage.SymbolConfiguration(paletteColors: wxColors(symbol)))
  let img = NSImage(systemSymbolName: symbol, accessibilityDescription: label)?.withSymbolConfiguration(cfg)
  img?.isTemplate = false
  return img
}

func compass(_ deg: Double?) -> String {
  guard let deg else { return "" }
  return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Int((deg / 45).rounded()) % 8]
}

// US AQI: mức và màu theo thang của EPA
func aqiLevel(_ v: Double) -> (String, Color) {
  switch v {
  case ..<51: return ("Good", .green)
  case ..<101: return ("Moderate", Color(red: 0.8, green: 0.6, blue: 0))
  case ..<151: return ("Unhealthy for sensitive groups", .orange)
  case ..<201: return ("Unhealthy", .red)
  case ..<301: return ("Very unhealthy", .purple)
  default: return ("Hazardous", Color(red: 0.5, green: 0, blue: 0.13))
  }
}

func uvLevel(_ v: Double) -> String {
  switch v {
  case ..<3: return "low"
  case ..<6: return "moderate"
  case ..<8: return "high"
  case ..<11: return "very high"
  default: return "extreme"
  }
}

// Pha trăng theo ngày âm (1 = sóc, 15 = rằm)
func moonSymbol(_ day: Int) -> String {
  let names = ["new.moon", "waxing.crescent", "first.quarter", "waxing.gibbous", "full.moon", "waning.gibbous", "last.quarter", "waning.crescent"]
  return "moonphase." + names[Int((Double(day - 1) / 29.53 * 8).rounded()) % 8]
}

func trend(_ c: Double?) -> Color { (c ?? 0) >= 0 ? Color(nsColor: .systemGreen) : Color(nsColor: .systemRed) }

// ---------- logo ----------
@MainActor enum Logos {
  static var cache: [String: NSImage] = [:]

  static func image(_ symbol: String, _ path: String?) -> NSImage {
    let key = path ?? "letter:\(symbol)"
    if let img = cache[key] { return img }
    let img = path.flatMap { NSImage(contentsOfFile: $0) }.map(round) ?? metal(symbol) ?? letter(symbol)
    cache[key] = img
    return img
  }

  // Logo vuông không trong suốt (vd TIA): cắt thành hình tròn cho giống các logo khác
  static func round(_ src: NSImage) -> NSImage {
    guard let rep = src.representations.first as? NSBitmapImageRep, rep.pixelsWide > 0,
          (rep.colorAt(x: 0, y: 0)?.alphaComponent ?? 0) > 0.5 else { return src }
    return NSImage(size: NSSize(width: 64, height: 64), flipped: false) { r in
      NSBezierPath(ovalIn: r).addClip()
      src.draw(in: r)
      return true
    }
  }

  // Vàng / bạc chưa có logo: đồng xu chuyển màu kèm ký hiệu hoá học
  static func metal(_ symbol: String) -> NSImage? {
    let spec: [String: (String, NSColor, NSColor)] = [
      "XAU": ("Au", NSColor(red: 0.98, green: 0.82, blue: 0.36, alpha: 1), NSColor(red: 0.80, green: 0.55, blue: 0.10, alpha: 1)),
      "XAG": ("Ag", NSColor(red: 0.90, green: 0.91, blue: 0.93, alpha: 1), NSColor(red: 0.55, green: 0.58, blue: 0.63, alpha: 1)),
    ]
    guard let (text, light, dark) = spec[symbol] else { return nil }
    return NSImage(size: NSSize(width: 64, height: 64), flipped: false) { r in
      NSGradient(starting: light, ending: dark)?.draw(in: NSBezierPath(ovalIn: r), angle: -60)
      let attrs: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: 30, weight: .bold), .foregroundColor: NSColor.white.withAlphaComponent(0.95)]
      let s = (text as NSString).size(withAttributes: attrs)
      (text as NSString).draw(at: NSPoint(x: (r.width - s.width) / 2, y: (r.height - s.height) / 2), withAttributes: attrs)
      return true
    }
  }

  // Coin CoinGecko không biết: vòng tròn màu kèm chữ cái đầu
  static func letter(_ symbol: String) -> NSImage {
    NSImage(size: NSSize(width: 64, height: 64), flipped: false) { r in
      NSColor.systemOrange.setFill()
      NSBezierPath(ovalIn: r).fill()
      let text = String(symbol.prefix(symbol.count <= 3 ? 3 : 1)) as NSString
      let attrs: [NSAttributedString.Key: Any] = [.font: NSFont.boldSystemFont(ofSize: symbol.count <= 1 ? 34 : 22), .foregroundColor: NSColor.white]
      let s = text.size(withAttributes: attrs)
      text.draw(at: NSPoint(x: (r.width - s.width) / 2, y: (r.height - s.height) / 2), withAttributes: attrs)
      return true
    }
  }

  static func small(_ symbol: String, _ path: String?) -> NSImage {
    let key = "16:" + (path ?? symbol)
    if let img = cache[key] { return img }
    let src = image(symbol, path)
    let img = NSImage(size: NSSize(width: 16, height: 16), flipped: false) { r in
      src.draw(in: r)
      return true
    }
    cache[key] = img
    return img
  }
}

// ---------- model ----------
@MainActor final class Model: ObservableObject {
  @Published var state: AppState?
  @Published var details: [String: Detail] = [:]
  @Published var detailErrors: [String: String] = [:]
  @Published var selected: String?
  @Published var message: String?
  @Published var newSymbol = "" // ô thêm coin (swiftc của Command Line Tools không có plugin macro nên không dùng @State)
  @Published var modules = Modules(coin: false, weather: false, lunar: false)
  var order = ["coin", "weather", "lunar"] // thứ tự các phần trên menu bar, trái sang phải
  @Published var mode = "coin" // bảng đang mở: coin, weather, lunar
  @Published var weather: WeatherState?
  @Published var weatherMessage: String?
  @Published var city: String? // thành phố đang xem trong bảng (id)
  @Published var newCity = ""
  @Published var lunar: Lunar? // hôm nay
  @Published var lunarPick: Lunar? // ngày đang xem trong lưới tháng (nil = hôm nay)
  @Published var lunarMonth: LunarMonth?

  var futures: Bool { state?.market != "spot" }
  func coin(_ s: String) -> Coin? { state?.coins.first { $0.symbol == s } }
  func isHidden(_ s: String) -> Bool { state?.hidden.contains(s) ?? false }

  func select(_ s: String) {
    selected = s
    requestDetail()
  }

  func requestDetail() {
    if let s = selected { send(["cmd": "detail", "symbol": s]) }
  }

  func config(_ patch: [String: Any]) {
    message = nil
    send(["cmd": "config", "patch": patch])
  }

  func toggleHidden(_ s: String) {
    guard let st = state else { return }
    config(["hidden": isHidden(s) ? st.hidden.filter { $0 != s } : st.hidden + [s]])
  }

  func remove(_ s: String) {
    guard let st = state else { return }
    if selected == s { selected = st.coins.first { $0.symbol != s }?.symbol }
    config(["coins": st.coins.map(\.symbol).filter { $0 != s }])
  }

  func add(_ raw: String) {
    let s = raw.trimmingCharacters(in: .whitespaces).uppercased()
    guard let st = state, !s.isEmpty else { return }
    if !st.coins.contains(where: { $0.symbol == s }) { config(["coins": st.coins.map(\.symbol) + [s]]) }
    select(s)
  }

  // ---------- thời tiết ----------
  var selectedCity: City? { weather?.cities.first { $0.id == city } ?? weather?.cities.first }

  func weatherConfig(_ patch: [String: Any]) {
    weatherMessage = nil
    send(["cmd": "weather", "patch": patch])
  }

  func setCities(_ list: [City]) {
    weatherConfig(["cities": list.map { ["name": $0.name, "country": $0.country ?? "", "lat": $0.lat, "lon": $0.lon] as [String: Any] }])
  }

  // Thành phố đầu danh sách là cái hiện trên menu bar
  func pinCity(_ c: City) {
    guard let list = weather?.cities else { return }
    setCities([c] + list.filter { $0.id != c.id })
  }

  func removeCity(_ c: City) {
    guard let list = weather?.cities else { return }
    if city == c.id { city = nil }
    setCities(list.filter { $0.id != c.id })
  }

  func addCity() {
    let name = newCity.trimmingCharacters(in: .whitespaces)
    guard !name.isEmpty else { return }
    weatherMessage = nil
    newCity = ""
    send(["cmd": "weatherAdd", "name": name])
  }

  // ---------- âm lịch ----------
  func showMonth(_ year: Int, _ month: Int) {
    send(["cmd": "lunarMonth", "year": year, "month": month])
  }

  func stepMonth(_ by: Int) {
    guard let m = lunarMonth else { return }
    let i = m.year * 12 + m.month - 1 + by
    showMonth(i / 12, i % 12 + 1)
  }

  func pickDay(_ d: Int) {
    guard let m = lunarMonth else { return }
    send(["cmd": "lunarDay", "date": String(format: "%04d-%02d-%02d", m.year, m.month, d)])
  }

  // Về hôm nay: bỏ ngày đang xem và hiện lại tháng hiện tại
  func lunarToday() {
    lunarPick = nil
    let c = Calendar.current.dateComponents([.year, .month], from: Date())
    showMonth(c.year ?? 2000, c.month ?? 1)
  }
}

// ---------- bảng chi tiết ----------
struct CoinIcon: View {
  let symbol: String
  let path: String?
  let size: CGFloat
  var body: some View {
    Image(nsImage: Logos.image(symbol, path)).resizable().interpolation(.high).frame(width: size, height: size)
  }
}

struct SectionHeader: View {
  let title: String
  var body: some View {
    HStack(spacing: 6) {
      Text(title).font(.system(size: 11, weight: .semibold)).foregroundStyle(.secondary)
      Rectangle().fill(Color.secondary.opacity(0.25)).frame(height: 1)
    }
    .padding(.top, 2)
  }
}

struct Row<V: View>: View {
  let label: String
  @ViewBuilder let value: () -> V
  var body: some View {
    HStack {
      Text(label).foregroundStyle(.secondary)
      Spacer(minLength: 8)
      value().monospacedDigit()
    }
    .font(.system(size: 11))
  }
}

extension Row where V == Text {
  init(_ label: String, _ text: String, color: Color? = nil) {
    self.label = label
    self.value = { color.map { Text(text).foregroundColor($0) } ?? Text(text) }
  }
}

// Đường giá 24h (nến 1h), tô màu theo chiều tăng / giảm
struct Sparkline: View {
  let values: [Double]
  var body: some View {
    let lo = values.min() ?? 0, hi = values.max() ?? 1
    let span = max(hi - lo, hi * 1e-9)
    let color = trend((values.last ?? 0) - (values.first ?? 0))
    GeometryReader { g in
      let pts = values.enumerated().map { i, v in
        CGPoint(x: g.size.width * CGFloat(i) / CGFloat(max(values.count - 1, 1)), y: g.size.height * (1 - CGFloat((v - lo) / span)))
      }
      ZStack {
        Path { p in
          p.move(to: CGPoint(x: 0, y: g.size.height))
          pts.forEach { p.addLine(to: $0) }
          p.addLine(to: CGPoint(x: g.size.width, y: g.size.height))
          p.closeSubpath()
        }
        .fill(LinearGradient(colors: [color.opacity(0.3), color.opacity(0.02)], startPoint: .top, endPoint: .bottom))
        Path { p in p.addLines(pts) }.stroke(color, lineWidth: 1.5)
      }
    }
  }
}

struct DetailView: View {
  @ObservedObject var model: Model
  let coin: Coin
  var body: some View {
    let d = model.details[coin.symbol]
    let st = model.state
    VStack(alignment: .leading, spacing: 6) {
      HStack(spacing: 10) {
        CoinIcon(symbol: coin.symbol, path: coin.logo ?? d?.logo, size: 30)
        VStack(alignment: .leading, spacing: 1) {
          Text(coin.symbol).font(.system(size: 14, weight: .bold))
          Text(d?.name ?? coin.name ?? coin.symbol).font(.system(size: 11)).foregroundStyle(.secondary)
        }
        Spacer()
        VStack(alignment: .trailing, spacing: 1) {
          Text("$" + fmtPrice(d?.price ?? coin.price)).font(.system(size: 16, weight: .semibold)).monospacedDigit()
          Text(fmtPct(d?.change ?? coin.change)).font(.system(size: 11, weight: .medium)).monospacedDigit().foregroundColor(trend(d?.change ?? coin.change))
        }
      }
      Text("\(st?.exchangeLabel ?? "") \(model.futures ? "Futures (USDT perpetual)" : "Spot") · change since 00:00 UTC")
        .font(.system(size: 10)).foregroundStyle(.secondary)

      if let candles = d?.candles, candles.count > 1 {
        Sparkline(values: candles).frame(height: 46).padding(.vertical, 4)
      }

      if let err = coin.error ?? model.detailErrors[coin.symbol], d == nil {
        Text(err).font(.system(size: 11)).foregroundColor(.red)
      } else if let d {
        SectionHeader(title: "Market")
        Row("24h change", fmtPct(d.change24h), color: trend(d.change24h))
        Row("24h high", fmtPrice(d.high24h))
        Row("24h low", fmtPrice(d.low24h))
        Row("24h volume", compact(d.volume24h))
        Row("Market cap", d.marketCap.map { compact($0) + (d.rank.map { "  #\(Int($0))" } ?? "") } ?? "–")
        if model.futures {
          SectionHeader(title: "Futures")
          Row("Mark price", fmtPrice(d.mark))
          Row("Index price", fmtPrice(d.index))
          Row("Funding rate", d.fundingRate.map { String(format: "%@%.4f%%", $0 > 0 ? "+" : "", $0 * 100) } ?? "–", color: d.fundingRate.map { trend($0) })
          Row(label: "Next funding") {
            if let next = d.nextFunding {
              TimelineView(.periodic(from: .now, by: 1)) { ctx in Text(countdown(next, from: ctx.date)) }
            } else {
              Text("–")
            }
          }
          Row("Open interest", d.oi.map { compact($0, prefix: "") + " " + coin.symbol } ?? "–")
          Row("OI value", compact(d.oiUsd))
          Row("Long / short accounts", d.longPct.map { String(format: "%.1f%% / %.1f%%", $0, 100 - $0) } ?? "–")
          Row("Long/short ratio", d.longShort.map { String(format: "%.2f", $0) } ?? "–")
        }
      } else {
        HStack(spacing: 6) {
          ProgressView().controlSize(.small)
          Text("Loading details…").font(.system(size: 11)).foregroundStyle(.secondary)
        }
      }
    }
  }
}

struct CoinPanel: View {
  @ObservedObject var model: Model

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      if let s = model.selected, let coin = model.coin(s) {
        DetailView(model: model, coin: coin)
      } else {
        Text("No coins yet. Add one below.").font(.system(size: 12)).foregroundStyle(.secondary)
      }

      SectionHeader(title: "Coins")
      VStack(spacing: 1) {
        ForEach(model.state?.coins ?? []) { c in coinRow(c) }
      }
      HStack(spacing: 6) {
        TextField("Add symbol, e.g. SOL", text: $model.newSymbol)
          .textFieldStyle(.roundedBorder).font(.system(size: 11))
          .onSubmit(add)
        Button("Add", action: add).controlSize(.small).disabled(model.newSymbol.trimmingCharacters(in: .whitespaces).isEmpty)
      }

      if let st = model.state { settings(st) }

      HStack {
        Text(model.message ?? "Updated \(model.state.map { $0.fetchedAt > 0 ? clock($0.fetchedAt) : "–" } ?? "–")")
          .font(.system(size: 10)).foregroundColor(model.message == nil ? .secondary : .red).lineLimit(2)
        Spacer()
        Button {
          send(["cmd": "refresh"])
          model.requestDetail()
        } label: { Image(systemName: "arrow.clockwise") }
          .buttonStyle(.borderless).help("Refresh now")
      }
    }
    .padding(14)
    .frame(width: 310)
  }

  private func add() {
    model.add(model.newSymbol)
    model.newSymbol = ""
  }

  private func coinRow(_ c: Coin) -> some View {
    let hidden = model.isHidden(c.symbol)
    return HStack(spacing: 7) {
      CoinIcon(symbol: c.symbol, path: c.logo, size: 16).opacity(hidden ? 0.45 : 1)
      Text(c.symbol).font(.system(size: 12, weight: .medium)).foregroundStyle(hidden ? .secondary : .primary)
      Spacer(minLength: 4)
      if let p = c.price {
        Text(fmtPrice(p)).font(.system(size: 11)).monospacedDigit()
        Text(fmtPct(c.change)).font(.system(size: 11)).monospacedDigit().foregroundColor(trend(c.change)).frame(width: 56, alignment: .trailing)
      } else {
        Text(c.error ?? "…").font(.system(size: 11)).foregroundStyle(.secondary)
      }
      Button { model.toggleHidden(c.symbol) } label: { Image(systemName: hidden ? "eye.slash" : "eye").frame(width: 16) }
        .buttonStyle(.borderless).help(hidden ? "Show in menu bar" : "Hide from menu bar")
      Button { model.remove(c.symbol) } label: { Image(systemName: "xmark").frame(width: 12) }
        .buttonStyle(.borderless).help("Remove coin")
    }
    .padding(.vertical, 3)
    .padding(.horizontal, 6)
    .background(RoundedRectangle(cornerRadius: 5).fill(model.selected == c.symbol ? Color.accentColor.opacity(0.18) : .clear))
    .contentShape(Rectangle())
    .onTapGesture { model.select(c.symbol) }
  }

  private func settings(_ st: AppState) -> some View {
    let intervals = Array(Set([5, 10, 15, 30, 60, 300, Int(st.refreshSec)])).sorted()
    return HStack(spacing: 6) {
      Picker("", selection: Binding(get: { st.exchange }, set: { model.config(["exchange": $0]) })) {
        ForEach(st.exchanges.sorted { $0.value < $1.value }, id: \.key) { Text($0.value).tag($0.key) }
      }
      .labelsHidden().frame(width: 92)
      Picker("", selection: Binding(get: { st.market }, set: { model.config(["market": $0]) })) {
        Text("Futures").tag("futures")
        Text("Spot").tag("spot")
      }
      .pickerStyle(.segmented).labelsHidden()
      Picker("", selection: Binding(get: { Int(st.refreshSec) }, set: { model.config(["refreshSec": $0]) })) {
        ForEach(intervals, id: \.self) { Text($0 < 60 ? "\($0)s" : "\($0 / 60)m").tag($0) }
      }
      .labelsHidden().frame(width: 62).help("Refresh interval")
    }
    .controlSize(.small)
  }
}

// ---------- bảng thời tiết ----------
struct WeatherPanel: View {
  @ObservedObject var model: Model

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      if let c = model.selectedCity {
        current(c)
      } else if model.weather == nil {
        HStack(spacing: 6) {
          ProgressView().controlSize(.small)
          Text("Loading weather…").font(.system(size: 11)).foregroundStyle(.secondary)
        }
      } else {
        Text("No cities yet. Add one below.").font(.system(size: 12)).foregroundStyle(.secondary)
      }

      SectionHeader(title: "Cities")
      VStack(spacing: 1) {
        ForEach(model.weather?.cities ?? []) { c in cityRow(c) }
      }
      HStack(spacing: 6) {
        TextField("Add city, e.g. Da Nang", text: $model.newCity)
          .textFieldStyle(.roundedBorder).font(.system(size: 11))
          .onSubmit { model.addCity() }
        Button("Add") { model.addCity() }.controlSize(.small).disabled(model.newCity.trimmingCharacters(in: .whitespaces).isEmpty)
      }

      HStack {
        Text(model.weatherMessage ?? "Updated \(model.weather.map { $0.fetchedAt > 0 ? clock($0.fetchedAt) : "–" } ?? "–") · Open-Meteo")
          .font(.system(size: 10)).foregroundColor(model.weatherMessage == nil ? .secondary : .red).lineLimit(2)
        Spacer()
        if let w = model.weather {
          let intervals = Array(Set([5, 10, 15, 30, 60, Int(w.refreshMin)])).sorted()
          Picker("", selection: Binding(get: { Int(w.refreshMin) }, set: { model.weatherConfig(["refreshMin": $0]) })) {
            ForEach(intervals, id: \.self) { Text("\($0)m").tag($0) }
          }
          .labelsHidden().frame(width: 58).controlSize(.small).help("Refresh interval")
        }
        Button {
          model.weatherMessage = nil
          send(["cmd": "refresh", "module": "weather"])
        } label: { Image(systemName: "arrow.clockwise") }
          .buttonStyle(.borderless).help("Refresh now")
      }
    }
    .padding(14)
    .frame(width: 330)
  }

  @ViewBuilder private func current(_ c: City) -> some View {
    let n = c.now
    let today = c.daily?.first
    let w = wmo(n?.code, day: n?.isDay ?? true)
    HStack(spacing: 10) {
      WxIcon(symbol: w.symbol).font(.system(size: 30)).frame(width: 40)
      VStack(alignment: .leading, spacing: 1) {
        Text(c.name).font(.system(size: 14, weight: .bold))
        Text(w.text).font(.system(size: 11)).foregroundStyle(.secondary)
      }
      Spacer()
      VStack(alignment: .trailing, spacing: 1) {
        Text(fmtTemp(n?.temp)).font(.system(size: 22, weight: .semibold)).monospacedDigit()
        Text("H \(fmtTemp(today?.max))  L \(fmtTemp(today?.min))").font(.system(size: 10)).monospacedDigit().foregroundStyle(.secondary)
      }
    }

    if let hours = c.hourly, !hours.isEmpty {
      SectionHeader(title: "Next 24 hours")
      HStack(spacing: 0) {
        ForEach(Array(hours.enumerated()).filter { $0.offset % 3 == 0 }.map(\.element)) { h in
          VStack(spacing: 3) {
            Text(h.time).font(.system(size: 9)).foregroundStyle(.secondary)
            WxIcon(symbol: wmo(h.code, day: h.isDay ?? true).symbol).font(.system(size: 13)).frame(height: 16)
            Text(fmtTemp(h.temp)).font(.system(size: 11, weight: .medium))
            Text(h.rain.map { "\(Int($0))%" } ?? "").font(.system(size: 9)).foregroundColor(.blue.opacity(0.8))
          }
          .monospacedDigit().frame(maxWidth: .infinity)
        }
      }
    }

    SectionHeader(title: "Now")
    Row("Feels like", fmtTemp(n?.feels))
    Row("Humidity", n?.humidity.map { "\(Int($0))%" } ?? "–")
    Row("Wind", n?.wind.map { "\(Int($0.rounded())) km/h \(compass(n?.windDir))" } ?? "–")
    Row("Gusts", n?.gusts.map { "\(Int($0.rounded())) km/h" } ?? "–")
    Row("UV index", n?.uv.map { String(format: "%.1f (%@)", $0, uvLevel($0)) } ?? "–")
    Row("Precipitation", n?.precipitation.map { String(format: "%.1f mm", $0) } ?? "–")
    Row("Cloud cover", n?.cloud.map { "\(Int($0))%" } ?? "–")
    Row("Pressure", n?.pressure.map { "\(Int($0.rounded())) hPa" } ?? "–")
    Row("Visibility", n?.visibility.map { String(format: "%.1f km", $0 / 1000) } ?? "–")
    if let aqi = c.aqi {
      let lv = aqiLevel(aqi)
      Row("Air quality (US AQI)", "\(Int(aqi)) · \(lv.0)" + (c.pm25.map { String(format: " · PM2.5 %.0f", $0) } ?? ""), color: lv.1)
    }
    if let t = today { Row("Sunrise / sunset", "\(t.sunrise ?? "–") / \(t.sunset ?? "–")") }

    if let days = c.daily, !days.isEmpty {
      SectionHeader(title: "\(days.count)-day forecast")
      VStack(spacing: 3) {
        ForEach(days) { d in
          HStack(spacing: 6) {
            Text(d.label).frame(width: 40, alignment: .leading)
            WxIcon(symbol: wmo(d.code).symbol).frame(width: 20)
            Text(d.rain.map { "\(Int($0))%" } ?? "").foregroundColor(.blue.opacity(0.8)).frame(width: 34, alignment: .trailing)
            Spacer()
            Text(fmtTemp(d.min)).foregroundStyle(.secondary).frame(width: 32, alignment: .trailing)
            Text(fmtTemp(d.max)).frame(width: 32, alignment: .trailing)
          }
          .font(.system(size: 11)).monospacedDigit()
        }
      }
    }
  }

  private func cityRow(_ c: City) -> some View {
    let first = model.weather?.cities.first?.id == c.id
    return HStack(spacing: 7) {
      WxIcon(symbol: wmo(c.now?.code, day: c.now?.isDay ?? true).symbol).frame(width: 18)
      Text(c.name).font(.system(size: 12, weight: .medium))
      Text(c.country ?? "").font(.system(size: 10)).foregroundStyle(.secondary).lineLimit(1)
      Spacer(minLength: 4)
      Text(fmtTemp(c.now?.temp)).font(.system(size: 11)).monospacedDigit()
      Button { model.pinCity(c) } label: { Image(systemName: first ? "pin.fill" : "pin").frame(width: 16) }
        .buttonStyle(.borderless).disabled(first).help(first ? "Shown in the menu bar" : "Show in the menu bar")
      Button { model.removeCity(c) } label: { Image(systemName: "xmark").frame(width: 12) }
        .buttonStyle(.borderless).help("Remove city")
    }
    .padding(.vertical, 3)
    .padding(.horizontal, 6)
    .background(RoundedRectangle(cornerRadius: 5).fill(model.selectedCity?.id == c.id ? Color.accentColor.opacity(0.18) : .clear))
    .contentShape(Rectangle())
    .onTapGesture { model.city = c.id }
  }
}

// ---------- bảng âm lịch ----------
struct LunarPanel: View {
  @ObservedObject var model: Model

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      if let l = model.lunarPick ?? model.lunar {
        content(l)
      } else {
        HStack(spacing: 6) {
          ProgressView().controlSize(.small)
          Text("Loading…").font(.system(size: 11)).foregroundStyle(.secondary)
        }
      }
    }
    .padding(14)
    .frame(width: 320)
  }

  @ViewBuilder private func content(_ l: Lunar) -> some View {
    HStack(spacing: 10) {
      WxIcon(symbol: moonSymbol(l.day)).font(.system(size: 30)).frame(width: 40)
      VStack(alignment: .leading, spacing: 1) {
        Text("\(l.day) / \(l.month)\(l.leap ? " (leap)" : "")").font(.system(size: 20, weight: .bold)).monospacedDigit()
        Text("\(l.yearCanChi) · \(l.monthDays)-day month").font(.system(size: 11)).foregroundStyle(.secondary).fixedSize()
      }
      Spacer()
      VStack(alignment: .trailing, spacing: 1) {
        Text(l.weekday).font(.system(size: 12, weight: .semibold))
        Text(l.solar).font(.system(size: 11)).monospacedDigit().foregroundStyle(.secondary)
        if !l.today {
          Button("Today") { model.lunarToday() }.buttonStyle(.link).font(.system(size: 11))
        }
      }
    }

    if let m = model.lunarMonth { MonthGrid(model: model, month: m, picked: l.date) }

    // phần chi tiết cuộn trong khung cố định để bảng không cao quá màn hình laptop
    ScrollView {
      VStack(alignment: .leading, spacing: 8) { details(l) }.padding(.trailing, 10)
    }
    .frame(height: 400)
  }

  @ViewBuilder private func details(_ l: Lunar) -> some View {
    SectionHeader(title: "Can chi")
    if l.today { Row("Hour", l.hourCanChi) }
    Row("Day", "\(l.dayCanChi) · \(l.dayNapAm)")
    Row("Month", "\(l.monthCanChi) · \(l.monthNapAm)")
    Row("Year", "\(l.yearCanChi) · \(l.yearNapAm)")

    SectionHeader(title: "Day")
    Row("Solar term", l.solarTerm)
    Row("Next term", "\(l.nextTerm.name) · \(l.nextTerm.date) · in \(l.nextTerm.daysLeft) d")
    Row("Day star", "\(l.dayStar) · \(l.auspicious ? "Hoàng đạo" : "Hắc đạo")", color: l.auspicious ? .green : .orange)
    Row("Trực", l.truc).help(l.trucNote)
    Text(l.trucNote).font(.system(size: 10)).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
    Row("Mansion", "\(l.mansion) · \(l.mansionGood ? "good" : "bad")", color: l.mansionGood ? .green : .orange)
    Row("Clashes with", l.clashAges.isEmpty ? "\(l.clash) age" : l.clashAges.joined(separator: ", "))
    if !l.badDays.isEmpty {
      Row("Bad day", l.badDays.joined(separator: ", "), color: .red)
    }

    SectionHeader(title: "Travel directions")
    Row("Hỷ thần (joy)", l.hyThan, color: .green)
    Row("Tài thần (wealth)", l.taiThan, color: .green)
    Row("Hắc thần (avoid)", l.hacThan, color: .orange)

    SectionHeader(title: "Hours")
    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 4), spacing: 4) {
      ForEach(l.hours) { h in
        VStack(spacing: 1) {
          Text(h.chi).font(.system(size: 11, weight: .semibold))
          Text(h.range.replacingOccurrences(of: ":00", with: "").replacingOccurrences(of: ":59", with: "")).font(.system(size: 9)).monospacedDigit()
        }
        .foregroundColor(h.good ? .green : .secondary)
        .frame(maxWidth: .infinity).padding(.vertical, 3)
        .background(RoundedRectangle(cornerRadius: 5).fill(h.now ? Color.accentColor.opacity(0.22) : Color.secondary.opacity(0.07)))
        .help("\(h.canChi) · \(h.star)\(h.good ? " (auspicious)" : "") · \(h.range)")
      }
    }

    if let today = model.lunar, !today.holidays.isEmpty {
      SectionHeader(title: "Upcoming")
      ForEach(today.holidays) { h in
        Row(h.name, h.daysLeft == 0 ? "\(h.date) · today" : "\(h.date) · in \(h.daysLeft) d", color: h.daysLeft == 0 ? .green : nil)
      }
    }
  }
}

// Lịch tháng dương, mỗi ô kèm ngày âm (mùng 1 ghi cả tháng). Xanh: ngày hoàng đạo, đỏ: ngày lễ, nền: hôm nay, viền: ngày đang xem
struct MonthGrid: View {
  @ObservedObject var model: Model
  let month: LunarMonth
  let picked: String
  static let names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

  var body: some View {
    VStack(spacing: 4) {
      HStack {
        Button { model.stepMonth(-1) } label: { Image(systemName: "chevron.left") }.buttonStyle(.borderless)
        Spacer()
        Text("\(MonthGrid.names[month.month - 1]) \(String(month.year))").font(.system(size: 12, weight: .semibold))
        Spacer()
        Button { model.stepMonth(1) } label: { Image(systemName: "chevron.right") }.buttonStyle(.borderless)
      }
      LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 2), count: 7), spacing: 2) {
        ForEach(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], id: \.self) { w in
          Text(w).font(.system(size: 9, weight: .medium)).foregroundStyle(.secondary)
        }
        ForEach(0..<month.firstWeekday, id: \.self) { _ in Color.clear.frame(height: 30) }
        ForEach(month.days) { c in cell(c) }
      }
    }
  }

  private func cell(_ c: LunarCell) -> some View {
    let date = String(format: "%04d-%02d-%02d", month.year, month.month, c.d)
    let tip = ["Lunar \(c.lunarDay)/\(c.lunarMonth)\(c.leap ? " (leap)" : "") · \(c.canChi) · \(c.good ? "Hoàng đạo" : "Hắc đạo")", c.holiday, c.term]
    return Button { model.pickDay(c.d) } label: {
      VStack(spacing: 0) {
        Text("\(c.d)").font(.system(size: 12, weight: c.today ? .bold : .regular)).foregroundColor(c.holiday.isEmpty ? .primary : .red)
        Text(c.lunarDay == 1 ? "1/\(c.lunarMonth)" : "\(c.lunarDay)").font(.system(size: 8.5)).foregroundColor(c.good ? .green : .secondary)
      }
      .monospacedDigit()
      .frame(maxWidth: .infinity, minHeight: 30)
      .background(RoundedRectangle(cornerRadius: 5).fill(c.today ? Color.accentColor.opacity(0.22) : Color.clear))
      .overlay(RoundedRectangle(cornerRadius: 5).stroke(date == picked ? Color.accentColor : Color.clear, lineWidth: 1))
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .help(tip.filter { !$0.isEmpty }.joined(separator: "\n"))
  }
}

struct RootView: View {
  @ObservedObject var model: Model
  var body: some View {
    switch model.mode {
    case "weather": WeatherPanel(model: model)
    case "lunar": LunarPanel(model: model)
    default: CoinPanel(model: model)
    }
  }
}

// Logo bên trái, giá chữ to dòng trên, % đổi chữ nhỏ dòng dưới (kiểu Stats). Ảnh vẽ lại theo giao diện menu bar (sáng / tối)
// lúc hiển thị nên labelColor đúng màu.
@MainActor func barImage(_ logo: NSImage, _ price: String, _ change: Double?) -> NSImage {
  let top: [NSAttributedString.Key: Any] = [.font: NSFont.monospacedDigitSystemFont(ofSize: 12, weight: .medium), .foregroundColor: NSColor.labelColor]
  let bottom: [NSAttributedString.Key: Any] = [.font: NSFont.monospacedDigitSystemFont(ofSize: 8.5, weight: .medium),
                                               .foregroundColor: (change ?? 0) >= 0 ? NSColor.systemGreen : NSColor.systemRed]
  let p = price as NSString, ch = (change.map(fmtPct) ?? "") as NSString
  let width = 20 + ceil(max(p.size(withAttributes: top).width, ch.size(withAttributes: bottom).width))
  let img = NSImage(size: NSSize(width: width, height: 22), flipped: true) { _ in
    logo.draw(in: NSRect(x: 0, y: 3, width: 16, height: 16))
    p.draw(at: NSPoint(x: 20, y: change == nil ? 3 : -1.6), withAttributes: top)
    ch.draw(at: NSPoint(x: 20, y: 11.6), withAttributes: bottom)
    return true
  }
  return img
}

// ---------- menu bar ----------
@MainActor final class AppDelegate: NSObject, NSApplicationDelegate, NSPopoverDelegate {
  let model = Model()
  let popover = NSPopover()
  var items: [String: NSStatusItem] = [:] // mọi mục trên menu bar: mã coin (hoặc "_"), "weather", "lunar"
  var order: [String] = []
  var timer: Timer?
  var lastClose = (key: "", at: Date.distantPast)

  func applicationDidFinishLaunching(_ note: Notification) {
    let host = NSHostingController(rootView: RootView(model: model))
    host.sizingOptions = [.preferredContentSize]
    popover.contentViewController = host
    popover.behavior = .transient
    popover.animates = false
    popover.delegate = self
  }

  func receive(_ data: Data) {
    let dec = JSONDecoder()
    guard let msg = try? dec.decode(Head.self, from: data) else { return }
    switch msg.t {
    case "modules":
      guard let m = try? dec.decode(ModulesMsg.self, from: data) else { return }
      model.modules = m.modules
      if let o = m.order { model.order = o }
      if !m.modules.coin { model.state = nil }
      if !m.modules.weather { model.weather = nil; model.weatherMessage = nil }
      if !m.modules.lunar { model.lunar = nil; model.lunarPick = nil; model.lunarMonth = nil }
    case "weather":
      guard let w = try? dec.decode(WeatherMsg.self, from: data) else { return }
      model.weather = w.weather
      model.weatherMessage = nil
    case "lunar":
      guard let l = try? dec.decode(LunarMsg.self, from: data) else { return }
      model.lunar = l.lunar
      if model.lunarMonth == nil { model.lunarToday() }
    case "lunarDay":
      guard let l = try? dec.decode(LunarMsg.self, from: data) else { return }
      model.lunarPick = l.lunar.today ? nil : l.lunar
      return
    case "lunarMonth":
      guard let m = try? dec.decode(LunarMonthMsg.self, from: data) else { return }
      model.lunarMonth = m.month
      return
    case "state":
      guard let st = try? dec.decode(AppState.self, from: data) else { return }
      model.state = st
      model.message = nil
      if model.selected == nil || model.coin(model.selected!) == nil { model.selected = st.coins.first?.symbol }
    case "detail":
      guard let m = try? dec.decode(DetailMsg.self, from: data), let s = m.symbol else { return }
      if let d = m.data {
        model.details[s] = d
        model.detailErrors[s] = nil
      } else {
        model.detailErrors[s] = m.error ?? "No data"
      }
      return
    case "error":
      if msg.module == "weather" { model.weatherMessage = msg.message } else { model.message = msg.message }
    default:
      return
    }
    render()
  }

  func makeItem(_ id: String) -> NSStatusItem {
    let it = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    it.button?.target = self
    it.button?.action = #selector(clicked(_:))
    it.button?.identifier = NSUserInterfaceItemIdentifier(id)
    it.button?.imagePosition = .imageLeft
    return it
  }

  // Mỗi coin đang hiện là một mục (không còn coin nào hiện thì một biểu tượng ₿ để vẫn mở được bảng)
  var coinKeys: [String] {
    guard model.modules.coin, let st = model.state else { return [] }
    let visible = st.coins.filter { !st.hidden.contains($0.symbol) }.map(\.symbol)
    return visible.isEmpty ? ["_"] : visible
  }

  // Dựng các mục theo thứ tự cấu hình (phần nào bật và đã có dữ liệu), rồi vẽ nội dung. Đổi danh sách thì tạo lại hết:
  // mục tạo sau nằm bên trái nên tạo ngược để mục đầu danh sách đứng trái cùng.
  func render() {
    let m = model.modules
    let keys = model.order.flatMap { g -> [String] in
      switch g {
      case "coin": return coinKeys
      case "weather": return m.weather && (model.weather != nil || model.weatherMessage != nil) ? ["weather"] : []
      case "lunar": return m.lunar && model.lunar != nil ? ["lunar"] : []
      default: return []
      }
    }
    if keys != order {
      let shown = popover.isShown ? lastClose.key : nil
      if shown != nil { popover.close() }
      items.values.forEach { NSStatusBar.system.removeStatusItem($0) }
      items = [:]
      for k in keys.reversed() { items[k] = makeItem(k) }
      order = keys
      if let k = shown, let target = items[k] != nil ? k : (model.mode == "coin" ? coinKeys.first : nil), let b = items[target]?.button {
        show(from: b, key: target)
      }
    }
    renderCoins()
    renderWeather()
    renderLunar()
  }

  func renderWeather() {
    guard let b = items["weather"]?.button else { return }
    let c = model.weather?.cities.first
    let w = wmo(c?.now?.code, day: c?.now?.isDay ?? true)
    b.image = barSymbol(w.symbol, w.text)
    b.title = c?.now?.temp.map { " " + fmtTemp($0) } ?? (model.weatherMessage == nil ? " …" : " ?")
    b.toolTip = c.map { "\($0.name) · \(w.text)" } ?? "Weather"
    if let e = model.weatherMessage { b.toolTip = (b.toolTip ?? "") + "\n" + e }
  }

  func renderLunar() {
    guard let l = model.lunar, let b = items["lunar"]?.button else { return }
    b.image = barSymbol(moonSymbol(l.day), "Lunar date")
    b.title = " \(l.day)/\(l.month)"
    b.toolTip = "\(l.weekday) \(l.solar)\nLunar \(l.day)/\(l.month)\(l.leap ? " (leap)" : "") · \(l.dayCanChi) day, \(l.yearCanChi) year"
  }

  func renderCoins() {
    guard let st = model.state else { return }
    if let b = items["_"]?.button {
      b.image = NSImage(systemSymbolName: "bitcoinsign.circle", accessibilityDescription: "Coin prices")
      b.title = ""
      b.toolTip = "Coin prices"
    }
    for c in st.coins {
      guard let b = items[c.symbol]?.button else { continue }
      b.title = ""
      b.imagePosition = .imageOnly
      b.image = barImage(Logos.small(c.symbol, c.logo), c.price.map(fmtPrice) ?? (c.error == nil ? "…" : "?"), c.price == nil ? nil : c.change)
      b.toolTip = "\(c.name ?? c.symbol) · \(st.exchangeLabel) \(st.market == "spot" ? "Spot" : "Futures")" + (c.error.map { "\n\($0)" } ?? "")
    }
  }

  @objc func clicked(_ sender: NSStatusBarButton) {
    let key = sender.identifier?.rawValue ?? "_"
    // bấm lại đúng mục đang mở: popover (transient) đã tự đóng ngay trước đó, đừng mở lại
    if popover.isShown {
      popover.close()
      return
    }
    if lastClose.key == key && Date().timeIntervalSince(lastClose.at) < 0.3 { return }
    if key != "_" && key != "weather" && key != "lunar" { model.selected = key }
    show(from: sender, key: key)
  }

  func show(from button: NSStatusBarButton, key: String) {
    lastClose.key = key
    model.mode = key == "weather" || key == "lunar" ? key : "coin"
    NSApp.activate(ignoringOtherApps: true)
    popover.show(relativeTo: button.bounds, of: button, preferredEdge: .minY)
    popover.contentViewController?.view.window?.makeKey()
    timer?.invalidate()
    if model.mode == "lunar" { model.lunarToday() } // mở bảng âm lịch luôn về hôm nay
    guard model.mode == "coin" else { return }
    model.requestDetail()
    let every = max(5, model.state?.refreshSec ?? 15)
    timer = Timer.scheduledTimer(withTimeInterval: every, repeats: true) { _ in
      MainActor.assumeIsolated { self.model.requestDetail() }
    }
  }

  func popoverDidClose(_ note: Notification) {
    lastClose.at = Date()
    timer?.invalidate()
    timer = nil
  }
}

let delegate = MainActor.assumeIsolated { () -> AppDelegate in
  let d = AppDelegate()
  NSApplication.shared.delegate = d
  NSApplication.shared.setActivationPolicy(.accessory)
  return d
}

// Đọc stdin ở luồng riêng; hết stdin nghĩa là Dash đã tắt
Thread.detachNewThread {
  while let line = readLine() {
    guard let data = line.data(using: .utf8) else { continue }
    DispatchQueue.main.async { MainActor.assumeIsolated { delegate.receive(data) } }
  }
  exit(0)
}

NSApplication.shared.run()
