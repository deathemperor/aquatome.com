import CoreBluetooth
import FishLamp
import SwiftUI
import Tanks

/// The way in for a keeper with a Love Ecology light of their own (docs/design/light-any-keeper.md): a row, until one is
/// kept. Commands go to one light's number, so a second couldn't be told from the first.
struct LoveEcologyEntry: View {
  let open: () -> Void
  @Environment(AccountModel.self) private var account
  @Environment(TanksModel.self) private var tanks
  @Environment(\.dynamicTypeSize) private var size

  var body: some View {
    if LoveEcologyModel.mayUse(account), !LoveEcologyModel.owns(account), tanks.store.loveEcology == nil {
      let large = size.isAccessibilitySize
      let layout = large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: 12))
      Button(action: open) {
        layout {
          // As wide as the Week Aqua row's icon, so the two rows' words line up.
          Image(systemName: "lightbulb.2").hidden().overlay(alignment: large ? .leading : .center) { Image(systemName: "lightbulb") }
            .font(.title3).foregroundStyle(.tint).accessibilityHidden(true)
          VStack(alignment: .leading, spacing: 2) {
            Text("Đèn Love Ecology").font(.headline).foregroundStyle(.primary)
            Text("Đổi màu và độ sáng, cho đèn dùng ứng dụng Fish lamp").font(.subheadline).foregroundStyle(.secondary)
          }
          if !large {
            Spacer()
            Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary).accessibilityHidden(true)
          }
        }
        .multilineTextAlignment(.leading)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityIdentifier("lamp-try")
      .modifier(Panel())
    }
  }
}

/// A keeper tries AquaTome on their own light: one colour goes out, and they say whether the light took it, since it says
/// nothing back. Yes keeps it on the tank they picked; two noes say plainly that it doesn't work, and nothing is kept.
struct LampTrySheet: View {
  /// The light was kept.
  let kept: (Device) -> Void
  @State private var attempt: LampTry
  /// Why the last send didn't go whole: the line it left on the card.
  @State private var problem: LoveEcologyModel.Line?
  @State private var tank: String?
  /// Có, and the tanks on this phone couldn't be written.
  @State private var unsaved = false
  @State private var sentAt = Date.distantPast
  @AccessibilityFocusState private var asked: Bool
  @Environment(LoveEcologyModel.self) private var lamp
  @Environment(AccountModel.self) private var account
  @Environment(TanksModel.self) private var tanks
  @Environment(\.dismiss) private var dismiss
  @Environment(\.openURL) private var openURL
  @Environment(\.scenePhase) private var phase
  @Environment(\.colorScheme) private var scheme
  @Environment(\.dynamicTypeSize) private var size

  /// `last`: the colour this phone last sent, or may have.
  init(last: String?, kept: @escaping (Device) -> Void) {
    _attempt = State(initialValue: LampTry(last: last))
    self.kept = kept
  }

  private var large: Bool { size.isAccessibilitySize }

  var body: some View {
    NavigationStack {
      ZStack {
        switch attempt.step {
        case .before: page(id: "before") { before } foot: { sendButton("Gửi thử") }
        case .sending, .question: page(id: "look") { look } foot: { if attempt.step == .question { answers } }
        case .closer: page(id: "closer") { closer } foot: {
          sendButton("Gửi thử lần nữa")
          quiet("Để sau", id: "lamp-try-later") { dismiss() }
        }
        case .refused: page(id: "refused") { refused } foot: {
          prominent("Đóng", id: "lamp-try-close") { dismiss() }
          quiet("Thử lại từ đầu", id: "lamp-try-restart") { attempt.restart() }
        }
        }
      }
      .animation(.easeInOut(duration: 0.2), value: attempt.step)
      .background(Color(.systemGroupedBackground))
      .navigationTitle("Đèn Love Ecology")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          if #available(iOS 26, *) {
            Button("Đóng", systemImage: "xmark", role: .close) { dismiss() }.accessibilityIdentifier("lamp-try-x")
          } else {
            Button("Đóng", systemImage: "xmark") { dismiss() }.accessibilityIdentifier("lamp-try-x")
          }
        }
      }
    }
    #if DEBUG
    .background {
      // The commands broadcast, for the UI tests, as the card has them (debug builds only).
      Text(verbatim: lamp.sent.joined(separator: " ")).font(.system(size: 1)).opacity(0.01).accessibilityIdentifier("lamp-try-sent")
    }
    #endif
    .onAppear { lamp.watch(account) }
    // Closed, by X or a swipe: what is on air stops. Nothing is, once a light is kept.
    .onDisappear { lamp.stop() }
    .onChange(of: LoveEcologyModel.mayUse(account)) { _, may in if !may { dismiss() } }
    .onChange(of: phase) {
      if phase == .active, problem == .problem(.refused), CBManager.authorization == .allowedAlways { problem = nil }
    }
    .onChange(of: attempt.step) { _, step in
      switch step {
      case .sending:
        AccessibilityNotification.Announcement([String(localized: "Nhìn đèn của bạn", bundle: .app), sending].joined(separator: ". ")).post()
      case .question: asked = true
      case .before, .closer, .refused: break
      }
    }
  }

  private func send() {
    guard attempt.step != .sending else { return }
    attempt.send()
    problem = nil
    lamp.attempt(attempt.colour) { line in
      if case .sent(let s) = line {
        sentAt = s.at
      } else {
        problem = line
      }
      attempt.ended(whole: problem == nil, last: lamp.kept.out)
    }
  }

  // MARK: The steps

  private var before: some View {
    VStack(alignment: .leading, spacing: 16) {
      heading("Thử với đèn của bạn", "AquaTome mới thử được một chiếc đèn, nên đèn của bạn có thể không nhận lệnh.")
      if let t = picked { tankRow(t) }
      steps([
        Text("Bật đèn rồi đứng cạnh bể."),
        Text("Bấm “Gửi thử” rồi nhìn đèn: AquaTome gửi lệnh đổi sang \(Text(verbatim: colourName).bold())."),
        Text("Trả lời đèn có đổi màu không. Đèn không báo lại cho ứng dụng."),
      ])
      VStack(alignment: .leading, spacing: 12) {
        note("exclamationmark.triangle", .warning, "Đèn cùng loại ở gần (bể khác, nhà bên) cũng có thể đổi màu.")
        note("paintpalette", .secondary, "AquaTome không trả lại màu cũ được. Bạn đổi lại trong ứng dụng Fish lamp.")
      }
      .modifier(Panel())
    }
  }

  /// The circle stays where it is from the send to the question.
  private var look: some View {
    VStack(spacing: 0) {
      Circle().fill(colour).overlay { Circle().strokeBorder(Self.ring(scheme)) }
        .frame(width: 112, height: 112)
        .accessibilityHidden(true)
        .accessibilityIdentifier("lamp-try-circle")
        .padding(.top, large ? 8 : 132)
        .padding(.bottom, 24)
      if attempt.step == .sending {
        Text("Nhìn đèn của bạn").font(.title2.bold()).accessibilityIdentifier("lamp-try-title")
        VStack(spacing: 0) {
          Text(verbatim: sending)
          Text("Đứng cạnh bể, giữ ứng dụng mở.")
        }
        .font(.subheadline).foregroundStyle(.secondary).padding(.top, 10)
        Capsule().fill(Color(.systemFill)).frame(width: 190, height: 4)
          .overlay(alignment: .leading) {
            Capsule().fill(.tint).frame(width: lamp.airing ? 190 : 0)
              .animation(lamp.airing ? .linear(duration: 3) : nil, value: lamp.airing)
          }
          .padding(.top, 14)
          .accessibilityHidden(true)
      } else {
        Text("Đèn có chuyển sang \(colourName) không?").font(.title2.bold()).accessibilityIdentifier("lamp-try-title")
          .accessibilityFocused($asked)
        Text("Đã gửi lệnh lúc \(LoveEcologyModel.clock(sentAt)).").font(.subheadline).foregroundStyle(.secondary).padding(.top, 10)
      }
    }
    .multilineTextAlignment(.center)
    .frame(maxWidth: .infinity)
  }

  @ViewBuilder private var answers: some View {
    if unsaved { said(String(localized: "Chưa lưu được thay đổi. Thử lại.", bundle: .app)) }
    YesOrNo(yes: keep, no: { attempt.no() })
    quiet("Chưa kịp nhìn, gửi lại", id: "lamp-try-again") { send() }
  }

  private var closer: some View {
    VStack(alignment: .leading, spacing: 16) {
      heading("Thử lại ở gần hơn", "Lệnh đi bằng Bluetooth, xa vài mét có thể không tới.")
      steps([
        Text("Cầm điện thoại lại sát đèn."),
        Text("Xem đèn đã bật chưa."),
        Text("Lần này là \(Text(verbatim: colourName).bold())") + Text(verbatim: " ") + Text(Image(systemName: "circle.fill")).foregroundStyle(colour),
      ])
    }
  }

  private var refused: some View {
    VStack(spacing: 10) {
      Image(systemName: "lightbulb.slash").font(.system(size: 44)).foregroundStyle(.secondary)
        .padding(.top, large ? 8 : 132).padding(.bottom, 10)
        .accessibilityHidden(true)
      Text("Đèn của bạn chưa dùng được với AquaTome").font(.title2.bold()).accessibilityIdentifier("lamp-try-title")
      Text("Chưa có gì được lưu. Bạn vẫn chỉnh đèn bằng ứng dụng Fish lamp như trước.").font(.subheadline).foregroundStyle(.secondary)
    }
    .multilineTextAlignment(.center)
    .frame(maxWidth: .infinity)
  }

  private func keep() {
    guard let d = tanks.keepLoveEcology(on: picked?.id) else { return unsaved = true }
    kept(d)
    dismiss()
  }

  // MARK: Parts

  private var colour: Color { LoveEcologyModel.look(.swatch(attempt.colour)) ?? .clear }
  private var colourName: String {
    attempt.colour == "orange" ? String(localized: "màu cam", bundle: .app) : String(localized: "màu xanh dương", bundle: .app)
  }
  private var sending: String { String(localized: "Đang gửi lệnh đổi sang \(colourName)…", bundle: .app) }
  private var picked: Tank? { tanks.tanks.first { $0.id == tank } ?? tanks.tanks.first }

  /// A deep blue is faint on a dark ground without one.
  static func ring(_ scheme: ColorScheme) -> Color { .primary.opacity(scheme == .dark ? 0.5 : 0.25) }

  /// A step's words, its buttons pinned at the foot; at the largest text after the words, so what the neighbour's light
  /// may do is read before the button is reached.
  private func page(id: String, @ViewBuilder _ words: () -> some View, @ViewBuilder foot: () -> some View) -> some View {
    let foot = VStack(spacing: 8) { foot() }
    return ScrollView {
      VStack(spacing: 24) {
        words()
        if large { foot }
      }
      .padding()
    }
    .scrollBounceBehavior(.basedOnSize)
    .safeAreaInset(edge: .bottom) { if !large { foot.padding().background(Color(.systemGroupedBackground)) } }
    // From its top at the question too, the circle in view.
    .id(large ? id + (attempt.step == .question ? "-asked" : "") : id)
    .transition(.opacity)
  }

  private func heading(_ title: LocalizedStringKey, _ words: LocalizedStringKey) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(title).font(.title2.bold()).accessibilityIdentifier("lamp-try-title")
      Text(words).font(.subheadline).foregroundStyle(.secondary)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private func steps(_ lines: [Text]) -> some View {
    VStack(alignment: .leading, spacing: 12) {
      ForEach(Array(lines.enumerated()), id: \.offset) { i, line in
        HStack(alignment: .firstTextBaseline, spacing: large ? 6 : 12) {
          Text(verbatim: "\(i + 1).").monospacedDigit().foregroundStyle(.secondary)
          line.accessibilityIdentifier("lamp-try-step-\(i + 1)")
        }
        .accessibilityElement(children: .combine)
      }
    }
    .modifier(Panel())
  }

  private func note(_ icon: String, _ tone: Color, _ words: LocalizedStringKey) -> some View {
    let layout = large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 12))
    return layout {
      Image(systemName: icon).foregroundStyle(tone).frame(width: large ? nil : 20).accessibilityHidden(true)
      Text(words).foregroundStyle(.secondary)
    }
    .font(.subheadline)
  }

  private func tankRow(_ t: Tank) -> some View {
    let layout = large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(spacing: 12))
    return layout {
      Text("Đèn ở bể")
      if !large { Spacer() }
      if tanks.tanks.count == 1 {
        Text(verbatim: t.name).foregroundStyle(.secondary).accessibilityIdentifier("lamp-try-tank")
      } else {
        Menu {
          Picker("Đèn ở bể", selection: Binding { t.id } set: { tank = $0 }) {
            ForEach(tanks.tanks) { Text(verbatim: $0.name).tag($0.id) }
          }
        } label: {
          HStack(spacing: 6) {
            Text(verbatim: t.name).multilineTextAlignment(large ? .leading : .trailing)
            if large { Spacer() }
            Image(systemName: "chevron.up.chevron.down").font(.footnote).accessibilityHidden(true)
          }
          .padding(.vertical, 11).contentShape(Rectangle())
        }
        // Drawn at the text's height, tapped over 44 points.
        .padding(.vertical, -11)
        .tint(.secondary)
        .accessibilityIdentifier("lamp-try-tank")
      }
    }
    .modifier(Panel())
  }

  /// Why the last send didn't go, right above the page's button, which gives way to Mở Cài đặt while iOS keeps Bluetooth
  /// from AquaTome and goes where the phone has none.
  @ViewBuilder private func sendButton(_ title: LocalizedStringKey) -> some View {
    if let problem {
      let left = if case .cut = problem { true } else { false }
      said(left ? String(localized: "Lệnh bị ngắt vì bạn rời ứng dụng.", bundle: .app) : LoveEcologyModel.words(problem))
    }
    switch problem {
    case .problem(.unsupported): EmptyView()
    case .problem(.refused):
      Button { if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) } } label: { Text("Mở Cài đặt").foregroundStyle(Color.primary).frame(maxWidth: .infinity) }
        .buttonStyle(.bordered).buttonBorderShape(.capsule).controlSize(.large)
        .accessibilityIdentifier("lamp-try-settings")
    default: prominent(title, id: "lamp-try-send") { send() }
    }
  }

  private func said(_ words: String) -> some View {
    let layout = large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 12))
    return layout {
      Image(systemName: "exclamationmark.triangle").foregroundStyle(Color.warning).accessibilityHidden(true)
      Text(verbatim: words).accessibilityIdentifier("lamp-try-problem")
    }
    .font(.subheadline)
    .modifier(Panel())
    .onAppear { AccessibilityNotification.Announcement(words).post() }
  }

  private func prominent(_ title: LocalizedStringKey, id: String, action: @escaping () -> Void) -> some View {
    Button(action: action) { Text(title).fontWeight(.semibold).frame(maxWidth: .infinity).modifier(InkOnMint()) }
      .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).controlSize(.large)
      .accessibilityIdentifier(id)
  }

  private func quiet(_ title: LocalizedStringKey, id: String, action: @escaping () -> Void) -> some View {
    Button(action: action) { Text(title).frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle()) }
      .buttonStyle(.borderless)
      .accessibilityIdentifier(id)
  }
}

/// Có and Không, the same size and the same grey: a prominent Có would invite a wrong yes, which leaves a card that does
/// nothing.
struct YesOrNo: View {
  let yes: () -> Void
  let no: () -> Void
  @Environment(\.dynamicTypeSize) private var size

  var body: some View {
    let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(spacing: 12))
    layout {
      Button(action: yes) { Text("Có").foregroundStyle(Color.primary).frame(maxWidth: .infinity) }.accessibilityIdentifier("lamp-yes")
      Button(action: no) { Text("Không").foregroundStyle(Color.primary).frame(maxWidth: .infinity) }.accessibilityIdentifier("lamp-no")
    }
    .buttonStyle(.bordered).buttonBorderShape(.capsule).controlSize(.large)
  }
}
