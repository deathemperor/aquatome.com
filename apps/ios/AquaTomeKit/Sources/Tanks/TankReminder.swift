import Foundation

/// A task the keeper scheduled for one tank. Completing a recurring task keeps its chosen time of day and
/// counts the next interval from the day it was done.
public struct TankReminder: Codable, Equatable, Identifiable, Sendable {
  public enum Kind: String, Codable, CaseIterable, Sendable {
    case waterChange, trim, testCycling, heater, chiller, breeding
  }

  public enum Repeat: String, Codable, CaseIterable, Sendable {
    case once, daily, weekly, monthly, yearly

    fileprivate var unit: Calendar.Component? {
      switch self {
      case .once: nil
      case .daily: .day
      case .weekly: .weekOfYear
      case .monthly: .month
      case .yearly: .year
      }
    }
  }

  public let id: UUID
  public let tankID: String
  public var kind: Kind
  public private(set) var due: Date
  public var interval: Repeat
  public var notify: Bool
  public private(set) var lastDone: Date?
  public private(set) var finished = false
  private var chosenMinute: Int?

  public init(tankID: String, due: Date) {
    id = UUID()
    self.tankID = tankID
    self.due = due
    kind = .waterChange
    interval = .once
    notify = false
  }

  /// Existing records first remember the wall time of the due date they already keep.
  public mutating func rememberTime(in calendar: Calendar) {
    if chosenMinute == nil { chosenMinute = Self.minute(of: due, in: calendar) }
  }

  public mutating func reschedule(to date: Date, in calendar: Calendar) {
    rememberTime(in: calendar)
    let minute = Self.minute(of: date, in: calendar)
    if calendar.isDate(due, inSameDayAs: date), minute != Self.minute(of: due, in: calendar) {
      chosenMinute = minute
    }
    due = date
  }

  private static func minute(of date: Date, in calendar: Calendar) -> Int {
    let local = calendar.dateComponents([.hour, .minute], from: date)
    return (local.hour ?? 0) * 60 + (local.minute ?? 0)
  }

  public mutating func complete(at now: Date, in calendar: Calendar) {
    guard !finished else { return }
    lastDone = now
    guard interval != .once else {
      finished = true
      return
    }
    scheduleNext(after: now, in: calendar)
  }

  /// Switching a completed one-off to a repeat starts its next interval without recording a new completion.
  public mutating func resumeRecurrence(at now: Date, in calendar: Calendar) {
    guard finished, interval != .once else { return }
    scheduleNext(after: now, in: calendar)
    if due > now { reopen() }
  }

  private mutating func scheduleNext(after now: Date, in calendar: Calendar) {
    guard let unit = interval.unit, let nextDay = calendar.date(byAdding: unit, value: 1, to: now) else { return }
    rememberTime(in: calendar)
    let minute = chosenMinute ?? Self.minute(of: due, in: calendar)
    due = calendar.date(bySettingHour: minute / 60, minute: minute % 60, second: 0, of: nextDay,
                        matchingPolicy: .nextTime) ?? nextDay
  }

  /// Reopening keeps the task's identity and last completion.
  public mutating func reopen() { finished = false }
}
