import Handbook
import SwiftUI
import Tanks

/// A switch an answer offers (Chat.Offer), as the reader takes it (docs/design/chat-equipment-confirm.md): nothing goes to
/// the device until they confirm it, then one command goes, once. Held by the live turn alone, never kept on the phone.
@MainActor @Observable
final class ChatSwitch {
  enum Step: Equatable {
    case offered, sending, cancelled
    /// The device reports the state asked for.
    case done
    /// The lamp's command went out: it answers nothing.
    case sent
    /// The command may have reached the device, which didn't say so.
    case noAnswer
    /// Nothing was sent, and why, in a line shown as it is.
    case notSent(String)
    /// The reader's account or records no longer hold the offer: nothing was sent.
    case gone
  }

  let offer: Chat.Offer
  /// The tank's name as it was offered, for a tank deleted since.
  let tankName: String
  private(set) var step = Step.offered
  @ObservationIgnored private let switcher: Switcher
  @ObservationIgnored private let command: DeviceCommand
  @ObservationIgnored private let holds: @MainActor @Sendable () -> Bool
  /// Whether the app went to the background since the command was confirmed.
  @ObservationIgnored private var left = false

  /// Nil when the reader's own records don't hold it: no card then.
  init?(_ offer: Chat.Offer, switcher: Switcher, account: AccountModel) {
    let command = DeviceCommand(device: offer.device, outlet: offer.outlet, on: offer.on)
    let user = account.user?.id
    self.offer = offer
    self.switcher = switcher
    self.command = command
    tankName = switcher.tanks.store.tank(offer.tank)?.name ?? ""
    holds = {
      user != nil && account.user?.id == user
        && command.mayGo(for: offer.role.rawValue, on: offer.tank, in: switcher.tanks.store, lamp: LoveEcologyModel.owns(account))
    }
    if !holds() { return nil }
  }

  func cancel() { if step == .offered { step = .cancelled } }

  /// The one send, checked again by `holds` as it goes (Switcher.send).
  func confirm() async {
    guard step == .offered else { return }
    guard holds() else { return step = .gone }
    step = .sending
    let leaving = NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
      MainActor.assumeIsolated { self?.left = true }
    }
    defer { NotificationCenter.default.removeObserver(leaving) }
    if !command.isLamp { await switcher.plugs.refresh() }
    let (result, mayHaveSent) = await switcher.send(command, holds: holds)
    switch result {
    // iOS stops a broadcast as the app goes to the background: the lamp may not have heard it whole.
    case .done: step = !command.isLamp ? .done : left ? .noAnswer : .sent
    case .failed where mayHaveSent: step = .noAnswer
    case .failed(let why): step = holds() ? .notSent(why) : .gone
    }
  }
}

struct ChatSwitchCard: View {
  let offered: ChatSwitch
  @Environment(TanksModel.self) private var tanks
  @Environment(\.openScreen) private var openScreen
  @Environment(\.dynamicTypeSize) private var size
  @Environment(\.colorScheme) private var scheme

  private var offer: Chat.Offer { offered.offer }
  private var on: Bool { offer.on }

  var body: some View {
    let large = size.isAccessibilitySize
    VStack(alignment: .leading, spacing: 12) {
      // At the largest sizes the icon stands above, so the words get the card's full width (Design, 18 Dec).
      let header = large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12)) : AnyLayout(HStackLayout(alignment: .top, spacing: 12))
      header {
        Image(systemName: warns ? "exclamationmark.triangle.fill" : offered.step == .done ? "checkmark" : symbol)
          .font(.system(size: 17, weight: .semibold))
          .foregroundStyle(tone ?? .primary)
          .frame(width: 38, height: 38)
          .background(tone.map { AnyShapeStyle($0.opacity(0.12)) } ?? AnyShapeStyle(.fill.tertiary), in: .circle)
          .accessibilityHidden(true)
        VStack(alignment: .leading, spacing: 2) {
          Text(title.inApp).font(.headline).foregroundStyle(warns ? Color.warning : .primary).accessibilityIdentifier("chat-switch-title")
          Text(verbatim: place).font(.subheadline).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
      if let line { Text(verbatim: line).font(.subheadline).foregroundStyle(.secondary).accessibilityIdentifier("chat-switch-line") }
      switch offered.step {
      case .offered, .sending:
        Divider()
        let stack = large ? AnyLayout(VStackLayout(spacing: 10)) : AnyLayout(HStackLayout(spacing: 10))
        stack {
          Button { offered.cancel() } label: { label(Text("Hủy")) }.buttonStyle(SwitchButton()).accessibilityIdentifier("chat-switch-cancel")
          Button { Task { await offered.confirm() } } label: {
            if offered.step == .sending {
              // The spinner in the words' colour: disabled, it would be grey (as the master button's).
              label(HStack(spacing: 8) { ProgressView().tint(SwitchButton.ink(scheme)).environment(\.isEnabled, true); Text("Đang gửi…") })
            } else {
              label(Text(confirm.inApp))
            }
          }
          .buttonStyle(SwitchButton(prominent: true))
          .accessibilityIdentifier("chat-switch-confirm")
        }
        .disabled(offered.step == .sending)
      case .cancelled:
        Divider()
        Text("Đã hủy").font(.subheadline.weight(.semibold)).foregroundStyle(.secondary).accessibilityIdentifier("chat-switch-cancelled")
      case .noAnswer, .notSent:
        Divider()
        Button { openScreen(offer.role == .lamp ? .lights : .tanks(offer.tank)) } label: { label(Text("Xem thiết bị")) }
          .buttonStyle(SwitchButton()).accessibilityIdentifier("chat-switch-open")
      case .done, .sent, .gone:
        EmptyView()
      }
    }
    .padding(16)
    .background(Color(uiColor: .secondarySystemGroupedBackground), in: .rect(cornerRadius: 18))
    .overlay { RoundedRectangle(cornerRadius: 18).strokeBorder(Color(uiColor: .separator), lineWidth: 0.5) }
    .accessibilityElement(children: .contain)
    .accessibilityIdentifier("chat-switch")
    .onChange(of: offered.step) { _, now in
      switch now {
      case .offered, .sending, .cancelled: break
      case .done, .sent, .noAnswer, .notSent, .gone:
        AccessibilityNotification.Announcement([String(localized: title.inApp), line].compactMap { $0 }.joined(separator: " ")).post()
      }
    }
  }

  private func label(_ words: some View) -> some View {
    words.font(.body.weight(.semibold)).multilineTextAlignment(.center)
      .padding(.horizontal, 12).padding(.vertical, 8)
      .frame(maxWidth: .infinity, minHeight: size.isAccessibilitySize ? 48 : 44)
  }

  private var warns: Bool {
    switch offered.step { case .noAnswer, .notSent, .gone: true; case .offered, .sending, .cancelled, .done, .sent: false }
  }
  private var tone: Color? { warns ? .warning : offered.step == .done ? .accentColor : nil }

  private var symbol: String {
    switch offer.role { case .fan: "fan.fill"; case .lamp: "lightbulb.fill"; case .co2: "bubbles.and.sparkles.fill" }
  }

  /// The tank's name, and the lamp's once its command went or may have: what to go and look at.
  private var place: String {
    let tank = tanks.store.tank(offer.tank)?.name ?? offered.tankName
    return offer.role == .lamp && [.sent, .noAnswer].contains(offered.step) ? "\(tank) · \(String(localized: "Đèn Love Ecology", bundle: .app))" : tank
  }

  // MARK: Words

  private var title: LocalizedStringResource {
    switch offered.step {
    case .offered, .sending, .cancelled:
      switch offer.role {
      case .fan: on ? "Bật quạt làm mát?" : "Tắt quạt làm mát?"
      case .lamp: on ? "Bật đèn bể?" : "Tắt đèn bể?"
      case .co2: "Tắt CO₂?"
      }
    case .done: offer.role == .co2 ? "Đã tắt CO₂" : on ? "Đã bật quạt" : "Đã tắt quạt"
    case .sent: on ? "Đã gửi lệnh bật đèn. Kiểm tra đèn tại bể." : "Đã gửi lệnh tắt đèn. Kiểm tra đèn tại bể."
    case .noAnswer:
      switch offer.role {
      case .fan: "Quạt không phản hồi"
      case .lamp: "Chưa rõ đèn đã nhận lệnh chưa"
      case .co2: "Thiết bị không phản hồi"
      }
    case .notSent: "Chưa gửi được lệnh"
    case .gone: "Không còn điều khiển được thiết bị này từ đây."
    }
  }

  private var line: String? {
    switch offered.step {
    case .offered, .sending:
      switch offer.role {
      case .fan: on ? String(localized: "Quạt chỉ bật khi bạn xác nhận.", bundle: .app) : String(localized: "Quạt chỉ tắt khi bạn xác nhận.", bundle: .app)
      case .lamp: on ? String(localized: "Đèn chỉ bật khi bạn xác nhận.", bundle: .app) : String(localized: "Đèn chỉ tắt khi bạn xác nhận.", bundle: .app)
      case .co2: String(localized: "CO₂ chỉ tắt khi bạn xác nhận.", bundle: .app)
      }
    case .noAnswer:
      switch offer.role {
      case .fan: on ? String(localized: "Chưa xác nhận quạt đã bật. Kiểm tra quạt tại bể trước khi thử lại.", bundle: .app)
        : String(localized: "Chưa xác nhận quạt đã tắt. Kiểm tra quạt tại bể trước khi thử lại.", bundle: .app)
      case .lamp: String(localized: "Kiểm tra đèn tại bể trước khi thử lại.", bundle: .app)
      case .co2: String(localized: "Chưa xác nhận CO₂ đã tắt. Kiểm tra CO₂ tại bể trước khi thử lại.", bundle: .app)
      }
    // A shut-off that never went is the one that can harm the fish; on a line of its own, since Switcher's line may end
    // without a full stop (Design, 18 Dec).
    case .notSent(let why): offer.role == .co2 ? why + "\n" + String(localized: "CO₂ có thể vẫn đang mở. Kiểm tra CO₂ tại bể.", bundle: .app) : why
    case .cancelled, .done, .sent, .gone: nil
    }
  }

  private var confirm: LocalizedStringResource {
    switch offer.role {
    case .fan: on ? "Bật quạt" : "Tắt quạt"
    case .lamp: on ? "Bật đèn" : "Tắt đèn"
    case .co2: "Tắt CO₂"
    }
  }
}

/// The card's two buttons, 12 pt round: the named one in the app's green, the other quieter.
private struct SwitchButton: ButtonStyle {
  var prominent = false
  @Environment(\.isEnabled) private var enabled
  @Environment(\.colorScheme) private var scheme

  /// The named button's words, on its green.
  static func ink(_ scheme: ColorScheme) -> Color { scheme == .dark ? InkOnMint.ink : .white }

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .foregroundStyle(prominent ? Self.ink(scheme) : .primary)
      .background(prominent ? AnyShapeStyle(Color.accentColor) : AnyShapeStyle(.fill.tertiary), in: .rect(cornerRadius: 12))
      .contentShape(.rect)
      .opacity(enabled ? configuration.isPressed ? 0.7 : 1 : 0.52)
  }
}
