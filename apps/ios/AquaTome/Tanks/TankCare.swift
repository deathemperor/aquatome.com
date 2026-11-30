import SwiftUI
import Tanks
import UserNotifications

/// Reminders belong to this installation. A synced or deleted tank can disappear while a notice is pending.
@MainActor @Observable
final class TankCare {
  nonisolated static let noticePrefix = "tank.care."
  nonisolated static let tankKey = "tank"
  private static let storage = "tanks.reminders.v1"

  private(set) var items: [TankReminder] = []
  private(set) var unreadable = false
  private(set) var notificationsOff = false
  private(set) var authorizationFailed = false
  private(set) var schedulingFailed = false
  private(set) var notification: TankReminder?
  private var queuedNotification: TankReminder?
  private var tankForms: Set<UUID> = []

  var notificationToOpen: TankReminder? { tankForms.isEmpty ? queuedNotification : nil }
  @ObservationIgnored private let defaults: UserDefaults
  @ObservationIgnored private var tankNames: [String: String] = [:]
  @ObservationIgnored private var scheduling: Task<Void, Never>?
  @ObservationIgnored private var askingPermission: Task<Void, Never>?
  @ObservationIgnored private var refreshID = UUID()
  #if DEBUG
  let testsPermission = ProcessInfo.processInfo.arguments.contains("-fake-tank-reminder-permission")
  private(set) var permissionRequests = 0
  private(set) var refreshesForTests = 0
  #endif

  init(defaults: UserDefaults = .standard) {
    self.defaults = defaults
    guard let saved = defaults.data(forKey: Self.storage) else { return }
    do { items = try JSONDecoder().decode([TankReminder].self, from: saved) }
    catch { unreadable = true }
  }

  func save(_ item: TankReminder, tanks: [Tank]) throws {
    guard tanks.contains(where: { $0.id == item.tankID }) else { throw SaveError.missingTank }
    var keeping = item
    keeping.rememberTime(in: .current)
    try replace(items.filter { $0.id != item.id } + [keeping])
    UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [Self.noticeID(item)])
    refresh(tanks: tanks)
    if item.notify && !item.finished {
      requestPermission()
      #if DEBUG
      // Match a sync arriving while the opt-in is waiting for iOS.
      if testsPermission { refresh(tanks: tanks) }
      #endif
    }
  }

  func openFromNotification(tankID: String, reminderID: UUID) {
    guard let item = items.first(where: { $0.id == reminderID && $0.tankID == tankID }) else { return }
    queuedNotification = item
  }

  func showTankForm(_ token: UUID) { tankForms.insert(token) }
  func closeTankForm(_ token: UUID) { tankForms.remove(token) }

  func routeNotification(in tanks: [Tank]) -> String? {
    guard let target = notificationToOpen else { return nil }
    queuedNotification = nil
    guard tanks.contains(where: { $0.id == target.tankID }),
          let current = items.first(where: { $0.id == target.id && $0.tankID == target.tankID }) else { return nil }
    notification = current
    return current.tankID
  }

  func takeNotification(for tankID: String) -> TankReminder? {
    guard let notification, notification.tankID == tankID else { return nil }
    self.notification = nil
    return notification
  }

  func remove(_ item: TankReminder, tanks: [Tank]) throws {
    try replace(items.filter { $0.id != item.id })
    UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [Self.noticeID(item)])
    refresh(tanks: tanks)
  }

  func tankDeleted(_ id: String, tanks: [Tank]) {
    // A readable store can identify and remove the notices for a deleted tank.
    let gone = items.filter { $0.tankID == id }
    if !gone.isEmpty {
      try? replace(items.filter { $0.tankID != id })
      UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: gone.map(Self.noticeID))
    }
    refresh(tanks: tanks)
  }

  private enum SaveError: Error { case missingTank, unreadable }

  private func replace(_ next: [TankReminder]) throws {
    guard !unreadable else { throw SaveError.unreadable }
    defaults.set(try JSONEncoder().encode(next), forKey: Self.storage)
    items = next
  }

  fileprivate static func noticeID(_ item: TankReminder) -> String { noticePrefix + item.id.uuidString }

  func refresh(tanks: [Tank]) {
    #if DEBUG
    if testsPermission { refreshesForTests += 1 }
    #endif
    tankNames = Dictionary(tanks.map { ($0.id, $0.name) }, uniquingKeysWith: { first, _ in first })
    reconcileNotices()
  }

  private var wanted: [TankReminder] {
    items.filter { $0.notify && !$0.finished && tankNames[$0.tankID] != nil }
  }

  func requestPermission() {
    guard askingPermission == nil else { return }
    // This task belongs to the user's opt-in. An ordinary sync can replace the schedule without replacing the prompt.
    askingPermission = Task {
      let center = UNUserNotificationCenter.current()
      do {
        if await permissionStatus(center) == .notDetermined, !wanted.isEmpty {
          try await authorize(center)
        }
        authorizationFailed = false
      } catch {
        authorizationFailed = true
      }
      askingPermission = nil
      reconcileNotices()
    }
  }

  private func reconcileNotices() {
    guard !unreadable else { return }
    scheduling?.cancel()
    let current = UUID()
    refreshID = current
    let names = tankNames
    let active = wanted
    let detached = items.filter { names[$0.tankID] == nil }.map(Self.noticeID)
    scheduling = Task {
      let center = UNUserNotificationCenter.current()
      let permission = await permissionStatus(center)
      let pending = await center.pendingNotificationRequests()
      guard !Task.isCancelled else { return }

      let allowed = permission == .authorized || permission == .provisional || permission == .ephemeral
      notificationsOff = !active.isEmpty && permission == .denied
      authorizationFailed = !active.isEmpty && permission == .notDetermined && askingPermission == nil
      schedulingFailed = false
      let now = Date()
      let future = allowed ? active.filter { $0.due > now }.sorted { $0.due < $1.due } : []
      let ids = Set(future.map(Self.noticeID))
      let obsolete = pending.map(\.identifier).filter { $0.hasPrefix(Self.noticePrefix) && !ids.contains($0) }
      center.removePendingNotificationRequests(withIdentifiers: obsolete)
      center.removeDeliveredNotifications(withIdentifiers: detached)
      for reminder in future {
        // Add by stable id. Submitting on the main actor keeps a later refresh or cancel ordered after this one.
        let content = UNMutableNotificationContent()
        content.title = String(localized: reminder.kind.title.inApp)
        content.body = names[reminder.tankID] ?? ""
        content.userInfo = [Self.tankKey: reminder.tankID]
        content.sound = .default
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: max(1, reminder.due.timeIntervalSince(now)), repeats: false)
        center.add(UNNotificationRequest(identifier: Self.noticeID(reminder), content: content, trigger: trigger)) { error in
          guard error != nil else { return }
          Task { @MainActor [weak self] in
            if self?.refreshID == current { self?.schedulingFailed = true }
          }
        }
      }
    }
  }

  private func permissionStatus(_ center: UNUserNotificationCenter) async -> UNAuthorizationStatus {
    #if DEBUG
    if testsPermission { return permissionRequests < 2 ? .notDetermined : .denied }
    if ProcessInfo.processInfo.arguments.contains("-tank-reminder-notifications-off") { return .denied }
    #endif
    return await center.notificationSettings().authorizationStatus
  }

  private func authorize(_ center: UNUserNotificationCenter) async throws {
    #if DEBUG
    if testsPermission {
      permissionRequests += 1
      if permissionRequests == 1 { throw PermissionTestError.unavailable }
      return
    }
    #endif
    _ = try await center.requestAuthorization(options: [.alert, .sound])
  }

  #if DEBUG
  private enum PermissionTestError: Error { case unavailable }

  func seedExamples(for tank: Tank) {
    let now = Date()
    var overdue = TankReminder(tankID: tank.id, due: now.addingTimeInterval(-86_400))
    overdue.interval = .weekly
    overdue.notify = true
    var done = TankReminder(tankID: tank.id, due: now.addingTimeInterval(-172_800))
    done.kind = .trim
    done.complete(at: done.due, in: .current)
    try? replace([overdue, done])
  }
  #endif
}

struct TankCareSection: View {
  let tank: Tank
  let edit: (TankReminder) -> Void
  @Environment(TanksModel.self) private var tanks
  @Environment(\.openURL) private var openURL

  var body: some View {
    let care = tanks.care
    let items = care.items.filter { $0.tankID == tank.id }
      .sorted { ($0.finished ? 1 : 0, $0.due, $0.id.uuidString) < ($1.finished ? 1 : 0, $1.due, $1.id.uuidString) }
    Section {
      ForEach(items) { reminder in
        Button { edit(reminder) } label: {
          HStack {
            VStack(alignment: .leading, spacing: 2) {
              Text(reminder.kind.title.inApp).foregroundStyle(.primary)
              if reminder.finished {
                Text("Đã làm").font(.subheadline).foregroundStyle(.secondary)
              } else {
                TankReminderDueDate(due: reminder.due)
              }
            }
            Spacer()
            Image(systemName: "chevron.right").font(.footnote.weight(.semibold))
              .foregroundStyle(.tertiary).accessibilityHidden(true)
          }
          .contentShape(.rect)
          .accessibilityElement(children: .combine)
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("tank-reminder")
      }
      if care.unreadable {
        Text("Không đọc được lời nhắc trên máy này.").foregroundStyle(Color.warning)
      } else {
        Button {
          edit(TankReminder(tankID: tank.id, due: Calendar.current.date(byAdding: .day, value: 1, to: .now) ?? .now))
        } label: {
          Label("Thêm lời nhắc", systemImage: "plus")
        }
        .accessibilityIdentifier("tank-reminder-add")
      }
    } header: {
      Text("Việc cần làm")
    } footer: {
      VStack(alignment: .leading, spacing: 4) {
        Text("Lời nhắc lưu trên máy này.")
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-inspect-tank-notifications") {
          TankReminderNoticeAudit(tankID: tank.id)
        }
        #endif
        if items.contains(where: { $0.notify && !$0.finished }) {
          if care.notificationsOff {
            Text("AquaTome chưa được phép gửi thông báo.")
            Button("Mở Cài đặt") {
              if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
            }
            .buttonStyle(.plain).foregroundStyle(.tint)
            .accessibilityIdentifier("tank-reminder-settings")
          } else if care.authorizationFailed {
            Text("Chưa xin được quyền gửi thông báo.")
            Button("Thử lại") { care.requestPermission() }
              .buttonStyle(.plain).foregroundStyle(.tint)
              .accessibilityIdentifier("tank-reminder-permission-retry")
          }
          if care.schedulingFailed { Text("Chưa lên lịch được thông báo. Mở lại ứng dụng để thử lại.") }
        }
      }
    }
  }
}

private struct TankReminderDueDate: View {
  let due: Date
  @Environment(\.scenePhase) private var phase
  @State private var reached: Date?

  var body: some View {
    let date = due.formatted(.dateTime.day().month().year().hour().minute().locale(.app))
    let overdue = reached == due || due <= .now
    Text(verbatim: date)
      .font(.subheadline).foregroundStyle(overdue ? Color.warning : .secondary)
      .accessibilityLabel(overdue ? Text("Quá hạn") + Text(verbatim: ", " + date) : Text(verbatim: date))
      .task(id: phase == .active ? due : nil) {
        reached = nil
        guard phase == .active else { return }
        do {
          try await Task.sleep(for: .seconds(max(0, due.timeIntervalSinceNow)))
          reached = due
        } catch { /* The row or its deadline changed. */ }
      }
  }
}

#if DEBUG
/// Reads the actual pending requests in the simulator, after the system has granted notification permission.
private struct TankReminderNoticeAudit: View {
  let tankID: String
  @Environment(TanksModel.self) private var tanks
  @State private var status = "checking"

  var body: some View {
    Text(verbatim: status).accessibilityIdentifier("tank-reminder-notice-audit")
      .task {
        let center = UNUserNotificationCenter.current()
        while !Task.isCancelled {
          let requests = await center.pendingNotificationRequests()
          let own = requests.filter { $0.identifier.hasPrefix(TankCare.noticePrefix) }
          if let item = tanks.care.items.first(where: { $0.tankID == tankID && $0.notify && !$0.finished }),
             let request = own.first(where: { $0.identifier == TankCare.noticeID(item) }),
             request.content.userInfo[TankCare.tankKey] as? String == tankID,
             let trigger = request.trigger as? UNTimeIntervalNotificationTrigger, !trigger.repeats,
             let date = trigger.nextTriggerDate(), abs(date.timeIntervalSince(item.due)) <= 15 {
            status = "scheduled"
          } else {
            status = own.isEmpty ? "none" : "wrong request"
          }
          do { try await Task.sleep(for: .milliseconds(250)) } catch { return }
        }
      }
  }
}
#endif

struct TankReminderEditor: View {
  @Environment(TanksModel.self) private var tanks
  @Environment(\.dismiss) private var dismiss
  @Environment(\.dynamicTypeSize) private var textSize
  @State private var item: TankReminder
  let saved: Bool
  let edited: () -> Void
  private let originalDue: Date
  private let originalNotify: Bool

  init(item: TankReminder, saved: Bool, edited: @escaping () -> Void) {
    _item = State(initialValue: item)
    originalDue = item.due
    originalNotify = item.notify
    self.saved = saved
    self.edited = edited
  }

  @State private var failed = false
  @State private var deleting = false
  @State private var dateExpired = false

  var body: some View {
    NavigationStack {
      Form {
        Picker("Việc cần làm", selection: $item.kind) {
          ForEach(TankReminder.Kind.allCases, id: \.self) { kind in Text(kind.title.inApp).tag(kind) }
        }
        .accessibilityIdentifier("tank-reminder-kind")
        if textSize.isAccessibilitySize {
          VStack(alignment: .leading, spacing: 8) {
            Text("Ngày nhắc").accessibilityHidden(true)
            ViewThatFits(in: .horizontal) {
              dateControl
              dateControl.dynamicTypeSize(...DynamicTypeSize.accessibility1)
            }
            DatePicker("Giờ", selection: dueSelection, displayedComponents: .hourAndMinute)
              .datePickerStyle(.compact).labelsHidden()
              .accessibilityIdentifier("tank-reminder-time")
          }
          .frame(maxWidth: .infinity, alignment: .leading)
        } else {
          DatePicker("Ngày nhắc", selection: dueSelection)
        }
        if dateExpired {
          Text("Chọn thời gian nhắc trong tương lai.").foregroundStyle(Color.warning)
            .accessibilityIdentifier("tank-reminder-future-required")
        }
        Picker("Nhắc lại sau khi làm", selection: $item.interval) {
          ForEach(TankReminder.Repeat.allCases, id: \.self) { interval in Text(interval.title.inApp).tag(interval) }
        }
        .accessibilityIdentifier("tank-reminder-repeat")
        Toggle("Nhắc qua thông báo", isOn: notificationSelection)
          .accessibilityIdentifier("tank-reminder-notify")
        if let last = item.lastDone {
          LabeledContent("Lần làm gần nhất", value: last.formatted(.dateTime.day().month().year().hour().minute().locale(.app)))
        }
        if saved {
          if !item.finished {
            Section {
              Button("Đã làm") {
                var completed = item
                completed.complete(at: .now, in: .current)
                finish { try tanks.care.save(completed, tanks: tanks.tanks) }
              }
              .accessibilityIdentifier("tank-reminder-done")
            }
          }
          Section {
            Button("Xóa lời nhắc", role: .destructive) { deleting = true }
              .confirmationDialog("Xóa lời nhắc?", isPresented: $deleting, titleVisibility: .visible) {
                Button("Xóa", role: .destructive) {
                  finish { try tanks.care.remove(item, tanks: tanks.tanks) }
                }
              }
          }
        }
        if failed { Text("Chưa lưu được lời nhắc. Thử lại.").foregroundStyle(Color.warning) }
        #if DEBUG
        TankReminderTestTap(tankID: item.tankID, excluding: item.id)
        #endif
      }
      .modifier(ClearUnderTopBar(shown: true, ground: Color(.systemGroupedBackground)))
      .onChange(of: item) { edited() }
      .navigationTitle("Lời nhắc")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) { Button("Hủy") { dismiss() } }
        ToolbarItem(placement: .confirmationAction) {
          Button("Lưu") { save() }.accessibilityIdentifier("tank-reminder-save")
        }
      }
      #if DEBUG
      .task { await runExpiryTestGate() }
      #endif
    }
  }

  private var dueSelection: Binding<Date> {
    Binding { item.due } set: {
      dateExpired = false
      item.reschedule(to: $0, in: .current)
    }
  }

  private var notificationSelection: Binding<Bool> {
    Binding { item.notify } set: { notify in
      let now = Date.now
      if notify && reminderForSave(at: now).due <= now {
        dateExpired = true
        return
      }
      item.notify = notify
    }
  }

  private var dateControl: some View {
    DatePicker("Ngày nhắc", selection: dueSelection, displayedComponents: .date)
      .datePickerStyle(.compact).labelsHidden()
      .fixedSize(horizontal: true, vertical: false)
      .accessibilityIdentifier("tank-reminder-date")
  }

  private func finish(_ change: () throws -> Void) {
    do { try change(); dismiss() }
    catch { failed = true }
  }

  private func save() {
    let now = Date.now
    let reminder = reminderForSave(at: now)
    let enablingNotifications = reminder.notify && !originalNotify
    let keepingDue = saved && reminder.due == originalDue
    guard reminder.due > now || (keepingDue && !enablingNotifications) else {
      dateExpired = true
      if enablingNotifications { item.notify = false }
      return
    }
    finish { try tanks.care.save(reminder, tanks: tanks.tanks) }
  }

  private func reminderForSave(at now: Date) -> TankReminder {
    var reminder = item
    if reminder.finished {
      if reminder.due != originalDue { reminder.reopen() }
      else { reminder.resumeRecurrence(at: now, in: .current) }
    }
    return reminder
  }

  #if DEBUG
  private func runExpiryTestGate() async {
    let args = ProcessInfo.processInfo.arguments
    guard !saved, args.contains("-expire-reminder-editor-on-gate"),
          let i = args.firstIndex(of: "-test-gates"), args.indices.contains(i + 1) else { return }
    do {
      try await TestGate.wait("tank-reminder-start-expiry", or: .seconds(0))
      item.reschedule(to: .now.addingTimeInterval(4), in: .current)
      try await Task.sleep(for: .seconds(5))
      try Data().write(to: URL(fileURLWithPath: args[i + 1]).appending(path: "tank-reminder-editor-expired"))
    } catch { /* An interrupted test does not leave its gate running. */ }
  }
  #endif
}

#if DEBUG
/// Exercise the route used after iOS hands the app a tank and reminder ID, without presenting a system prompt.
struct TankReminderTestTap: View {
  let tankID: String
  var excluding: UUID? = nil
  @Environment(TanksModel.self) private var tanks

  var body: some View {
    if tanks.care.testsPermission,
       let target = tanks.care.items.first(where: { $0.tankID == tankID && $0.id != excluding && $0.kind == .trim }) {
      Button {
        tanks.care.openFromNotification(tankID: target.tankID, reminderID: target.id)
      } label: { Text(verbatim: "Open trimming reminder") }
      .accessibilityIdentifier("tank-reminder-test-notification")
    }
  }
}
#endif

private extension TankReminder.Kind {
  var title: LocalizedStringResource {
    switch self {
    case .waterChange: "Thay nước"
    case .trim: "Cắt tỉa cây"
    case .testCycling: "Đo amoniac và nitrit"
    case .heater: "Kiểm tra sưởi"
    case .chiller: "Kiểm tra máy làm mát"
    case .breeding: "Chuẩn bị mùa sinh sản"
    }
  }
}

private extension TankReminder.Repeat {
  var title: LocalizedStringResource {
    switch self {
    case .once: "Một lần"
    case .daily: "Hằng ngày"
    case .weekly: "Hằng tuần"
    case .monthly: "Hằng tháng"
    case .yearly: "Hằng năm"
    }
  }
}
