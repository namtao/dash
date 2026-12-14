// Giá coin trên menu bar macOS, chạy như process con của Dash (src/menubar.js).
// stdin: mỗi dòng một JSON từ server ({t: "state" | "detail" | "error"}); stdout: lệnh gửi lên server
// ({cmd: "detail" | "config" | "refresh"}). Mỗi coin đang hiện là một mục trên menu bar (logo + giá + % đổi từ
// 00:00 UTC); bấm vào mở bảng chi tiết (giá, 24h, funding, open interest, long/short) và danh sách coin để
// ẩn / hiện, thêm, xoá, đổi sàn. stdin đóng (Dash tắt) thì thoát.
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

struct Incoming: Decodable {
  let t: String
  let symbol: String?
  let error: String?
  let message: String?
  let data: Detail?
}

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

struct PanelView: View {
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
  var items: [String: NSStatusItem] = [:]
  var order: [String] = []
  var timer: Timer?
  var lastClose = (key: "", at: Date.distantPast)

  func applicationDidFinishLaunching(_ note: Notification) {
    let host = NSHostingController(rootView: PanelView(model: model))
    host.sizingOptions = [.preferredContentSize]
    popover.contentViewController = host
    popover.behavior = .transient
    popover.animates = false
    popover.delegate = self
  }

  func receive(_ data: Data) {
    guard let msg = try? JSONDecoder().decode(Incoming.self, from: data) else { return }
    switch msg.t {
    case "state":
      guard let st = try? JSONDecoder().decode(AppState.self, from: data) else { return }
      model.state = st
      model.message = nil
      if model.selected == nil || model.coin(model.selected!) == nil { model.selected = st.coins.first?.symbol }
      render()
    case "detail":
      guard let s = msg.symbol else { return }
      if let d = msg.data {
        model.details[s] = d
        model.detailErrors[s] = nil
      } else {
        model.detailErrors[s] = msg.error ?? "No data"
      }
    case "error":
      model.message = msg.message
    default:
      break
    }
  }

  // Mỗi coin đang hiện là một mục; không còn coin nào hiện thì để một biểu tượng ₿ để vẫn mở được bảng
  func render() {
    guard let st = model.state else { return }
    let visible = st.coins.filter { !st.hidden.contains($0.symbol) }
    let keys = visible.isEmpty ? ["_"] : visible.map(\.symbol)
    if keys != order {
      let reopen = popover.isShown
      popover.close()
      items.values.forEach { NSStatusBar.system.removeStatusItem($0) }
      items = [:]
      // mục tạo sau nằm bên trái, nên tạo ngược để coin đầu danh sách đứng trái cùng
      for k in keys.reversed() {
        let it = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        it.button?.target = self
        it.button?.action = #selector(clicked(_:))
        it.button?.identifier = NSUserInterfaceItemIdentifier(k)
        it.button?.imagePosition = .imageLeft
        items[k] = it
      }
      order = keys
      if reopen, let k = order.first, let b = items[k]?.button { show(from: b, key: k) }
    }
    if visible.isEmpty, let b = items["_"]?.button {
      b.image = NSImage(systemSymbolName: "bitcoinsign.circle", accessibilityDescription: "Coin prices")
      b.title = ""
      b.toolTip = "Coin prices"
      return
    }
    for c in visible {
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
    if key != "_" { model.selected = key }
    show(from: sender, key: key)
  }

  func show(from button: NSStatusBarButton, key: String) {
    lastClose.key = key
    NSApp.activate(ignoringOtherApps: true)
    popover.show(relativeTo: button.bounds, of: button, preferredEdge: .minY)
    popover.contentViewController?.view.window?.makeKey()
    model.requestDetail()
    timer?.invalidate()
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
