import Handbook
import SwiftUI
import Tanks
import Telemetry

/// Signed out, under the tanks: they're kept on this phone alone, and (with accounts on) a way to keep them on
/// aquatome.com too, which opens the Tài khoản sheet.
private struct KeptHere: View {
  @Environment(AccountModel.self) private var account
  @Environment(\.openScreen) private var openScreen

  var body: some View {
    if account.state == .signedOut && account.canSync {
      Button { openScreen(.account) } label: {
        Text("Các bể lưu trên máy này, không cần tài khoản.") + Text(verbatim: " ")
          + Text("Đăng nhập để giữ cả trên aquatome.com").foregroundStyle(.tint)
      }
      .buttonStyle(.plain)
      .accessibilityIdentifier("keep-online-hint")
    } else {
      Text("Các bể lưu trên máy này, không cần tài khoản.")
    }
  }
}

/// "Bể của tôi": the reader's tanks and the lights on them, as on the site's page (/vi/cong-cu/be-cua-toi/).
struct TanksView: View {
  @Environment(TanksModel.self) private var tanks
  @Environment(HandbookModel.self) private var handbook
  @Environment(AccountModel.self) private var account
  /// The app opens a tank here from a page's link to it.
  @Binding var path: NavigationPath
  @State private var adding = false
  @State private var addFormToken = UUID()

  private func addTank() {
    tanks.care.showTankForm(addFormToken)
    adding = true
  }

  /// Words on the tint: white on its dark green, near-black on the pale green it is in the dark.
  private static let onTint = Color(UIColor { $0.userInterfaceStyle == .dark
    ? UIColor(red: 0, green: 0x24 / 255, blue: 0x1B / 255, alpha: 1)
    : .white })

  var body: some View {
    NavigationStack(path: $path) {
      Group {
        // A store left alone (newer, unreadable) is said so in the list; after a failed save there's still a first tank to add.
        if tanks.tanks.isEmpty && (tanks.problem == nil || tanks.problem == .saveFailed) {
          // Where the mock has it, a third of the way down; it scrolls when it runs past the tab bar (a small phone, large text).
          ScrollView {
            VStack(spacing: 0) {
              Image(systemName: "fish").font(.system(size: 41)).foregroundStyle(.secondary).accessibilityHidden(true)
              Text("Chưa có bể nào").font(.title2.bold()).accessibilityAddTraits(.isHeader).padding(.top, 18)
              Text("Thêm bể đầu tiên để ghi lại kích thước, nền và ghi chú.").foregroundStyle(.secondary).padding(.top, 8)
              Button(action: addTank) {
                Text("Thêm bể đầu tiên").fontWeight(.semibold).foregroundStyle(Self.onTint).padding(.horizontal, 3)
              }
                .buttonStyle(.borderedProminent)
                .buttonBorderShape(.capsule)
                .controlSize(.large)
                .padding(.top, 24)
                .accessibilityIdentifier("add-first")
              // A new phone: signing in, in the Tài khoản sheet, brings back tanks saved elsewhere.
              SignInHint().padding(.top, 10)
            }
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .padding(.horizontal, 32)
            .padding(.top, 88)
          }
          // The grey of the lists, as the tab has with tanks in it.
          .background(Color(.systemGroupedBackground))
        } else {
          List {
            if let p = tanks.problem {
              Section {
                ProblemText(problem: p)
                if p == .unreadable {
                  Button("Thử lại") { tanks.retryStore() }.accessibilityIdentifier("tank-store-retry")
                }
              }
            }
            Section {
              ForEach(tanks.tanks) { t in
                let showsSubstrate = t.substrate.map { !Known.substrate.contains($0) } ?? false
                NavigationLink(value: t.id) {
                  TankRow(tank: t, devices: TankSummary.deviceCount(t, in: tanks), showsSubstrate: showsSubstrate)
                }
                  .accessibilityIdentifier("tank")
                  .accessibilityValue(Text(verbatim: showsSubstrate ? "" : (t.substrate.map(Substrate.label) ?? "")))
                  .listRowInsets(EdgeInsets(top: 10, leading: 16, bottom: 10, trailing: 16))
              }
              // In the list too, where it's seen: the + in the bar above is easy to miss.
              Button(action: addTank) { Label("Thêm bể", systemImage: "plus") }
                .disabled(!tanks.canAdd)
                .accessibilityIdentifier("add-row")
            } footer: {
              // Signed in, the Tài khoản sheet says where they're kept.
              if account.user == nil { KeptHere() }
            }
            PlugKeysSection()
          }
          .task { if !tanks.tanks.isEmpty { await handbook.appear() } }
        }
      }
      #if DEBUG
      .background {
        // For the UI tests (debug builds only): the server has said whether it offers accounts, and to whom.
        if account.state != .unknown { Text(verbatim: "answered").font(.system(size: 1)).opacity(0.01).accessibilityIdentifier("account-answered") }
        if tanks.care.testsPermission {
          Text(verbatim: "\(tanks.care.refreshesForTests)").font(.system(size: 1)).opacity(0.01)
            .accessibilityIdentifier("tank-reminder-refreshes")
        }
      }
      #endif
      .modifier(ClearUnderLargeTitle(ground: Color(.systemGroupedBackground)))
      .navigationTitle("Bể của tôi")
      // Before the toolbar below: the bar shows the last toolbar's buttons first, so this one comes after them.
      .profileButton()
      .navigationDestination(for: String.self) { id in TankDetail(id: id) { path.append($0) } }
      .navigationDestination(for: HandbookIndex.Item.self) { item in PageView(item: item, url: handbook.url(item)) }
      .navigationDestination(for: Browse.self) { BrowseView(browse: $0) }
      .navigationDestination(for: VolumeTool.self) { TankVolumeView(query: $0.query) }
      .navigationDestination(for: TankMatesTool.self) { TankMatesView(query: $0.query) }
      .navigationDestination(for: ChatRoute.self) { ChatView(route: $0) }
      .toolbar {
        // Beside each other, then the account's button (the sheet's spec). A secondary action would stay last, past it.
        ToolbarItemGroup(placement: .topBarTrailing) {
          Button(action: addTank) { Label("Thêm bể", systemImage: "plus") }
            .disabled(!tanks.canAdd)
            .accessibilityIdentifier("add")
          if let data = tanks.exportData(), !tanks.tanks.isEmpty {
            Menu {
              let file = ExportFile(data: data)
              ShareLink(item: file, preview: SharePreview(file.name)) {
                Label("Tải bản sao (JSON)", systemImage: "square.and.arrow.up")
              }
            } label: {
              Label("Tải bản sao (JSON)", systemImage: "ellipsis")
            }
          }
        }
      }
      .sheet(isPresented: $adding, onDismiss: { tanks.care.closeTankForm(addFormToken) }) {
        TankForm(editing: nil).ownerScreen("sheet tank-form")
      }
      #if DEBUG
      .task {
        // UI tests: open a saved-tank chat whose tank id is missing from `TanksModel` to verify deleted-tank fallback.
        if ProcessInfo.processInfo.arguments.contains("-open-deleted-tank-chat"), path.isEmpty {
          let missingId = "00000000-0000-4000-8000-000000000999"
          path.append(ChatRoute(start: Chat.Start(from: .tank, tank: missingId),
                                subject: ChatSubject(plant: false, name: "Bể cũ đã xóa", sci: nil, img: nil, guesses: nil, second: nil, fish: false, tankId: missingId)))
        }
      }
      #endif
    }
  }
}

/// Shared tank summary helpers used by `TankRow` and the saved-tank chat header & starter selector (`docs/design/chat.md`).
@MainActor
enum TankSummary {
  static func hasLife(_ tank: Tank) -> Bool {
    !tank.species.isEmpty || !tank.plants.isEmpty || !tank.unlisted.isEmpty
  }

  static func deviceCount(_ tank: Tank, in tanks: TanksModel) -> Int {
    tanks.devices(in: tank).count
  }

  static func plantKinds(_ tank: Tank, handbook: HandbookModel) -> Int {
    var known = Set(tank.plants)
    var scientificNames = Set<String>()
    var withoutScientificName = 0
    for entry in tank.unlisted where entry.isPlant {
      if let id = handbook.page(for: entry)?.contentId {
        known.insert(id)
      } else if let name = entry.sci.map(PageMatcher.sciKey), name.contains(" ") {
        scientificNames.insert(name)
      } else {
        withoutScientificName += 1
      }
    }
    return known.count + scientificNames.count + withoutScientificName
  }

  static func animalSummary(_ tank: Tank, handbook: HandbookModel) -> String? {
    let listed = tank.species
    let unlisted = tank.unlisted.filter { !$0.isPlant }
    let quantities = listed.map(\.count) + unlisted.map(\.count)
    guard !quantities.isEmpty else { return nil }
    let known = quantities.compactMap { $0 }
    let subtotal = known.reduce(0, +)
    guard known.count != quantities.count else { return String(localized: "\(subtotal) con", bundle: .app) }

    let missingAreFish = listed.filter { $0.count == nil }.allSatisfy { confirmedFish(handbook.page($0.id), handbook: handbook) }
      && unlisted.filter { $0.count == nil }.allSatisfy { confirmedFish(handbook.page(for: $0), handbook: handbook) }
    if known.isEmpty {
      return missingAreFish ? String(localized: "Chưa ghi số lượng cá", bundle: .app) : String(localized: "Chưa ghi số lượng", bundle: .app)
    }
    return missingAreFish
      ? String(localized: "Ít nhất \(subtotal) con · còn cá chưa ghi số lượng", bundle: .app)
      : String(localized: "Ít nhất \(subtotal) con · chưa ghi đủ số lượng", bundle: .app)
  }

  static func hasWarning(_ tank: Tank, handbook: HandbookModel, using savedCheck: SavedTankCheck) -> Bool {
    guard let report = savedCheck.read(tank, handbook: handbook) else { return false }
    return report.verdict?.level == "no" || report.stocking?.level == "over"
  }

  /// Compact summary subtitle for `ChatHeader` (`docs/design/chat.md`, "Asking from a saved tank"): size/litres,
  /// animal count, non-zero plant kinds, non-zero devices, and empty/bare fallbacks, keeping numbers bound to units.
  static func chatSubtitle(_ tank: Tank, devices: Int, handbook: HandbookModel) -> String {
    var parts = facts(tank, includeSubstrate: false)
    if let animals = animalSummary(tank, handbook: handbook) { parts.append(animals) }
    let plants = plantKinds(tank, handbook: handbook)
    if plants > 0 { parts.append(String(localized: "\(plants) loại cây", bundle: .app)) }
    if devices > 0 { parts.append(String(localized: "\(devices) thiết bị", bundle: .app)) }
    if !hasLife(tank) {
      if parts.isEmpty { return String(localized: "Chưa ghi cá hay kích thước", bundle: .app) }
      parts.append(String(localized: "Chưa ghi cá hay cây", bundle: .app))
    }
    return bindNumberUnits(parts.joined(separator: " · "))
  }

  /// Replaces spaces between digits and following unit letters with non-breaking spaces (`64,8 lít` → `64,8\u{00A0}lít`).
  static func bindNumberUnits(_ text: String) -> String {
    let chars = Array(text)
    guard chars.count >= 3 else { return text }
    var out = ""
    out.reserveCapacity(text.count)
    for i in chars.indices {
      if chars[i] == " ", i > 0, i + 1 < chars.count, chars[i - 1].isNumber, chars[i + 1].isLetter {
        out.append("\u{00A0}")
      } else {
        out.append(chars[i])
      }
    }
    return out
  }

  private static func confirmedFish(_ item: HandbookIndex.Item?, handbook: HandbookModel) -> Bool {
    guard let item, item.isFish else { return false }
    let species = item.of.flatMap(handbook.page) ?? item
    // The handbook's fish category also holds animals with no recorded order.
    return species.tax?.first?.isEmpty == false && species.isFish
  }
}

private struct TankRow: View {
  let tank: Tank
  let devices: Int
  let showsSubstrate: Bool
  @Environment(HandbookModel.self) private var handbook
  @Environment(\.dynamicTypeSize) private var textSize
  @State private var savedCheck = SavedTankCheck()

  var body: some View {
    let plants = TankSummary.plantKinds(tank, handbook: handbook)
    let animalText = TankSummary.animalSummary(tank, handbook: handbook).map { Text(verbatim: $0) }
    let plantsText = plants > 0 ? Text("\(plants) loại cây") : nil
    let devicesText = devices > 0 ? Text("\(devices) thiết bị") : nil
    HStack(alignment: .top, spacing: 8) {
      if !textSize.isAccessibilitySize { TankRowDrawing(tank: tank, plants: plants) }
      VStack(alignment: .leading, spacing: 2) {
        Text(tank.name).font(.headline)
        let f = facts(tank, includeSubstrate: showsSubstrate)
        if !f.isEmpty {
          Text(f.joined(separator: " · ")).font(.subheadline).foregroundStyle(.secondary)
        }
        if animalText != nil || plantsText != nil || devicesText != nil {
          ViewThatFits(in: .horizontal) {
            HStack(spacing: 12) {
              count(animalText, icon: "fish.fill")
              count(plantsText, icon: "leaf")
              count(devicesText, icon: "powerplug")
            }
            VStack(alignment: .leading, spacing: 2) {
              ViewThatFits(in: .horizontal) {
                HStack(spacing: 12) {
                  count(animalText, icon: "fish.fill")
                  count(plantsText, icon: "leaf")
                }
                VStack(alignment: .leading, spacing: 2) {
                  count(animalText, icon: "fish.fill")
                  count(plantsText, icon: "leaf")
                }
              }
              count(devicesText, icon: "powerplug")
            }
          }
          .foregroundStyle(.secondary)
        }
        if let warning = warningText() {
          rowPart(warning, icon: "exclamationmark.triangle.fill").foregroundStyle(Color.warning)
        }
      }
      .fixedSize(horizontal: false, vertical: true)
    }
    .accessibilityElement(children: .combine)
  }

  @ViewBuilder private func count(_ text: Text?, icon: String) -> some View {
    if let text { rowPart(text, icon: icon) }
  }

  private func rowPart(_ text: Text, icon: String) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 4) {
      Image(systemName: icon).font(.caption).accessibilityHidden(true)
      text.font(.subheadline).fixedSize(horizontal: false, vertical: true)
    }
  }

  private func warningText() -> Text? {
    let report = savedCheck.read(tank, handbook: handbook)
    let incompatible = report?.verdict?.level == "no"
    let overload = report?.stocking.flatMap { $0.level == "over" ? $0.percent : nil }
    let warning = Text("Không nên nuôi chung")
    guard let overload else { return incompatible ? warning : nil }
    let percent = (overload / 100).formatted(.percent.locale(.app).precision(.fractionLength(0)))
    let stocking = Text("quá tải \(percent)")
    return incompatible ? warning + Text(verbatim: " · ") + stocking : stocking
  }
}

/// Proportional tank sketch shared by `TankRow` (`64 × 48`) and saved-tank `ChatHeader` (`52 × 40`).
/// Pass `tank: nil` for a deleted tank's 2:1 empty outline (no substrate band or plant strokes).
struct TankRowDrawing: View {
  let tank: Tank?
  var plants: Int = 0
  var width: CGFloat = 64
  var height: CGFloat = 48
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    Canvas { context, size in
      let aspect = tank?.dims.map { $0.l / $0.h }.flatMap { $0.isFinite && $0 > 0 ? $0 : nil }
      let ratio = CGFloat(aspect ?? 2)
      let width = min(size.width - 2, (size.height - 2) * ratio)
      let height = width / ratio
      let box = CGRect(x: (size.width - width) / 2, y: (size.height - height) / 2, width: width, height: height)
      let glass = Path(roundedRect: box, cornerRadius: 2)
      let rim: Color = scheme == .dark ? .secondary : .accentColor
      var inside = context
      inside.clip(to: glass)
      inside.fill(glass, with: .color(.accentColor.opacity(0.09)))
      let band = substrateColor
      let bandHeight = band == nil ? 0 : height * 0.15
      if let band {
        inside.fill(Path(CGRect(x: box.minX, y: box.maxY - bandHeight, width: width, height: bandHeight)), with: .color(band))
      }
      let strokes = tank == nil ? 0 : min(plants, 5)
      for i in 0..<strokes {
        let x = box.minX + width * CGFloat(i + 1) / CGFloat(strokes + 1)
        let y = box.maxY - bandHeight
        let stem = height * (i.isMultiple(of: 2) ? 0.58 : 0.46)
        let sway = min(3, width * 0.07)
        var path = Path()
        path.move(to: CGPoint(x: x, y: y))
        path.addQuadCurve(to: CGPoint(x: x + sway, y: y - stem), control: CGPoint(x: x - sway, y: y - stem * 0.45))
        inside.stroke(path, with: .color(.accentColor), style: StrokeStyle(lineWidth: 1.3, lineCap: .round))
      }
      context.stroke(glass, with: .color(rim), lineWidth: 1.5)
    }
    .frame(width: width, height: height)
    .accessibilityHidden(true)
  }

  private var substrateColor: Color? {
    switch tank?.substrate {
    case "soil": Color(red: 0.32, green: 0.22, blue: 0.15)
    case "sand": Color(red: 0.80, green: 0.71, blue: 0.51)
    case "gravel": Color(red: 0.54, green: 0.51, blue: 0.46)
    case "lava": Color(red: 0.47, green: 0.29, blue: 0.22)
    case "other": .secondary
    default: nil
    }
  }
}

/// The line under a tank's name: size, litres, substrate (what it has of them), as the site writes it.
func facts(_ t: Tank, includeSubstrate: Bool = true) -> [String] {
  var out: [String] = []
  let num = { (n: Double) in n.formatted(.number.locale(.app).rounded(rule: .toNearestOrAwayFromZero).precision(.fractionLength(0...1))) }
  if let d = t.dims { out.append("\(num(d.l)) × \(num(d.w)) × \(num(d.h)) cm") }
  if let l = t.totalLitres { out.append(litresText(l)) }
  if includeSubstrate, let s = t.substrate { out.append(Substrate.label(s)) }
  return out
}

private struct TankDetail: View {
  let id: String
  let openChat: (ChatRoute) -> Void
  @Environment(TanksModel.self) private var tanks
  @Environment(HandbookModel.self) private var handbook
  @Environment(ChatStore.self) private var chat
  @Environment(\.dismiss) private var dismiss
  @State private var sheet: DetailSheet?
  @State private var dismissingSheet = false
  @State private var formToken = UUID()
  @State private var confirmDelete = false
  /// The chat's check of this tank, opened from its answer.
  @State private var trial: TankTrial?
  @Environment(TelemetryModel.self) private var telemetry

  private enum DetailSheet: Identifiable {
    case editTank
    case life(LifeSheet)
    case plug(TankPlugSheet)
    case reminder(TankReminder)

    var id: String {
      switch self {
      case .editTank: "edit"
      case .life(let life): "life:\(life.id)"
      case .plug(let plug): "plug:\(plug.id)"
      case .reminder(let reminder): "reminder:\(reminder.id)"
      }
    }
  }

  private var lifeSheet: Binding<LifeSheet?> {
    Binding {
      if case .life(let life) = sheet { return life }
      return nil
    } set: {
      if let life = $0 { presentForm(.life(life)) }
      else { presentedSheet.wrappedValue = nil }
    }
  }

  private func presentForm(_ form: DetailSheet) {
    tanks.care.showTankForm(formToken)
    sheet = form
  }

  private var presentedSheet: Binding<DetailSheet?> {
    Binding { sheet } set: {
      if $0 == nil && sheet != nil { dismissingSheet = true }
      sheet = $0
    }
  }

  private func openReminder() {
    let care = tanks.care
    guard let target = care.notification, target.tankID == id, !dismissingSheet else { return }
    if case .reminder(let editing) = sheet, editing.id == target.id {
      _ = care.takeNotification(for: id)
    } else if case .reminder(_) = sheet {
      presentedSheet.wrappedValue = nil
    } else if sheet == nil, let reminder = care.takeNotification(for: id) {
      sheet = .reminder(reminder)
    }
  }

  var body: some View {
    ScrollViewReader { proxy in
      tank.onAppear {
        telemetry.telemetry.record(.view(.tank))
        guard let t = tanks.trial, t.tank == id else { return }
        tanks.trial = nil
        trial = t
        Task {
          try? await Task.sleep(for: .milliseconds(100))
          withAnimation { proxy.scrollTo(t.added != nil && t.check != nil ? TankTrial.addedRow : TankTrial.verdictRow, anchor: .top) }
        }
      }
    }
    .ownerScreen("tank")
  }

  @ViewBuilder private var tank: some View {
    if let t = tanks.tanks.first(where: { $0.id == id }) {
      // The Love Ecology lamp is on Đèn's own card and the master button: nothing to connect to here.
      let lights = tanks.devices(in: t).filter { $0.kind == "light" && !$0.isLoveEcology }
      List {
        Section("Thông tin bể") {
          let f = facts(t)
          Text(f.isEmpty ? String(localized: "Chưa có kích thước.", bundle: .app) : f.joined(separator: " · ")).accessibilityIdentifier("facts")
          if let n = t.notes { Text(n).accessibilityIdentifier("notes") }
        }
        if chat.on {
          Section {
            let route = ChatRoute(tank: t)
            AskEntry(route: route) { openChat(route) }
              .listRowBackground(Color.clear)
              .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 4, trailing: 0))
          }
        }
        TankCareSection(tank: t) { sheet = .reminder($0) }
        // As the site lists them: fish (with how many), then plants, each opening its page (TankLife.swift).
        TankLifeSections(tank: t, sheet: lifeSheet)
        // Whether its fish go together and fit the tank, as the site's tank-mates tool says (TankCheckView.swift): after
        // them, so a long answer never hides what's in the tank.
        TankCheckSection(tank: t, trial: trial)
        // Guides that name its fish and plants (TankGuides.swift).
        TankGuidesSection(tank: t)
        if !lights.isEmpty {
          Section("Đèn") { ForEach(lights) { d in LightButton(device: d, tankLights: lights) } }
        }
        PlugsSection(tank: t) { presentForm(.plug($0)) }
        Section {
          // On the button: iOS shows the question as a popover from the view it's on.
          Button("Xóa bể", role: .destructive) { confirmDelete = true }.accessibilityIdentifier("delete")
            .confirmationDialog(
              lights.isEmpty ? String(localized: "Xóa bể “\(t.name)”?", bundle: .app) : String(localized: "Xóa bể “\(t.name)” cùng \(lights.count) đèn đã lưu trên bể?", bundle: .app),
              isPresented: $confirmDelete, titleVisibility: .visible
            ) {
              Button("Xóa", role: .destructive) {
                try? tanks.delete(id)
                dismiss()
              }
            }
        }
      }
      .readsPlugs()
      .modifier(ClearUnderLargeTitle(ground: Color(.systemGroupedBackground)))
      .navigationTitle(t.name)
      // Fish and plants are named from the handbook's index, which may not be loaded yet if the Tìm tab wasn't opened.
      .task { if !t.species.isEmpty || !t.plants.isEmpty || !t.unlisted.isEmpty { await handbook.appear() } }
      .toolbar { Button("Sửa") { presentForm(.editTank) }.accessibilityIdentifier("edit") }
      .onChange(of: tanks.care.notification, initial: true) { openReminder() }
      .sheet(item: presentedSheet, onDismiss: {
        dismissingSheet = false
        tanks.care.closeTankForm(formToken)
        openReminder()
      }) { shown in
        switch shown {
        case .editTank: TankForm(editing: t).ownerScreen("sheet tank-form")
        case .life(let life): LifeSheetView(sheet: life, tankId: t.id).ownerScreen("sheet tank-life")
        case .plug(.add): AddPlug(tankId: t.id).ownerScreen("sheet add-plug")
        case .plug(.setup): PlugSetup().ownerScreen("sheet plug-setup")
        case .plug(.edit(let device)):
          NavigationStack { PlugForm(deviceId: device) { presentedSheet.wrappedValue = nil } }.ownerScreen("sheet plug-form")
        case .reminder(let item):
          TankReminderEditor(item: item, saved: tanks.care.items.contains { $0.id == item.id }) {
            tanks.care.showTankForm(formToken)
          }
          .ownerScreen("sheet tank-reminder")
        }
      }
    } else {
      ContentUnavailableView("Bể này đã bị xóa.", systemImage: "trash")
    }
  }
}

/// A light on the tank opens on the Đèn tab: connected to, as from Đèn's saved lights, when no light is; the one
/// connected, or another light that is, is shown as it is (connecting one more would leave that one hanging). A Week
/// Aqua light opens the Week Aqua screen, connecting the tank's Week Aqua lights together, as the group they are.
private struct LightButton: View {
  let device: Device
  let tankLights: [Device]
  @Environment(LightsModel.self) private var lights
  @Environment(\.openScreen) private var openScreen

  var body: some View {
    Button {
      openScreen(.lights)
      if device.isWeekAqua {
        let wa = lights.weekAqua
        wa.isOpen = true
        if !wa.isConnected && !wa.isConnecting { Task { await wa.connect(saved: tankLights.filter(\.isWeekAqua)) } }
      } else if lights.card == .idle {
        Task { await lights.connect(saved: device) }
      }
    } label: {
      HStack {
        LightRow(device: device).foregroundStyle(Color.primary)
        Spacer()
        // It goes somewhere, as the list's other rows that do show.
        Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary).accessibilityHidden(true)
      }
    }
    .accessibilityHint(Text("Mở trong tab Đèn"))
    .accessibilityIdentifier("tank-light")
  }
}

private struct LightRow: View {
  let device: Device

  var body: some View {
    if device.isWeekAqua { weekAqua } else { chihiros }
  }

  /// What AquaTome last sent it: the light can't say what it shows.
  private var weekAqua: some View {
    VStack(alignment: .leading, spacing: 2) {
      // Two can share a name: the end of the address tells them apart.
      Text(verbatim: [device.nickname ?? device.bleName ?? "Week Aqua", device.bleAddress.map { "…\(WeekAquaModel.tail($0))" }].compactMap { $0 }.joined(separator: " · "))
      if let s = device.weekAquaSent {
        Text(verbatim: WeekAquaModel.label(s)).font(.caption).foregroundStyle(.secondary)
      } else {
        Text("AquaTome chưa gửi gì tới đèn này.").font(.caption).foregroundStyle(.secondary)
      }
    }
  }

  private var chihiros: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(device.nickname ?? device.model ?? device.bleName ?? String(localized: "Đèn", bundle: .app))
      if let s = device.schedules.first(where: { $0.id == device.activeScheduleId }) {
        // As the site writes it: on → off · ramp · the preset's name.
        let parts = [s.ramp > 0 ? String(localized: "sáng dần \(s.ramp) phút", bundle: .app) : nil, s.name].compactMap { $0 }
        Text(verbatim: (["\(s.on) → \(s.off)"] + parts).joined(separator: " · "))
          .font(.caption).foregroundStyle(.secondary)
      } else {
        Text("Chưa lưu lịch nào cho đèn này.").font(.caption).foregroundStyle(.secondary)
      }
    }
  }
}

private struct ProblemText: View {
  let problem: TanksModel.Problem
  var body: some View {
    switch problem {
    case .newerStore: Text("Các bể trên máy này được lưu bằng bản ứng dụng mới hơn. Cập nhật AquaTome để xem và sửa.")
    case .unreadable: Text("Không mở được danh sách bể")
    case .saveFailed: Text("Chưa lưu được thay đổi. Thử lại.")
    }
  }
}

/// The store as a file to share, named as the site names its download (aquatome-be-<UTC date>.json).
struct ExportFile: Transferable {
  let data: Data
  var name: String { "aquatome-be-\(Date().formatted(.iso8601.year().month().day())).json" }
  static var transferRepresentation: some TransferRepresentation {
    DataRepresentation(exportedContentType: .json) { $0.data }.suggestedFileName { $0.name }
  }
}
