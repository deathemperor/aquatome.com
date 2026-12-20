import Foundation
import Tanks
import Testing

struct TankReminderTests {
  private let calendar: Calendar = {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(secondsFromGMT: 7 * 3600)!
    return calendar
  }()

  @Test func aOneOffStaysDoneUntilReopened() throws {
    let due = try day(2026, 11, 27, 18)
    let finished = try day(2026, 11, 28, 12)
    var reminder = TankReminder(tankID: "one", due: due)
    reminder.complete(at: finished, in: calendar)
    reminder.complete(at: try day(2026, 11, 29, 10), in: calendar)
    #expect(reminder.finished)
    #expect(reminder.lastDone == finished)
    #expect(reminder.due == due)
    reminder.reopen()
    #expect(!reminder.finished)
    #expect(reminder.lastDone == finished)
  }

  @Test func weeklyReminderUsesTheCompletionDayAndItsOwnTimeOfDay() throws {
    var reminder = TankReminder(tankID: "one", due: try day(2026, 11, 27, 18))
    reminder.interval = .weekly
    let finished = try day(2026, 11, 30, 20)
    reminder.complete(at: finished, in: calendar)
    let next = try day(2026, 12, 7, 18)
    #expect(!reminder.finished)
    #expect(reminder.lastDone == finished)
    #expect(reminder.due == next)
  }

  @Test func seasonalReminderUsesTheNextCalendarYear() throws {
    var reminder = TankReminder(tankID: "one", due: try day(2026, 12, 17, 7))
    reminder.kind = .heater
    reminder.interval = .yearly
    reminder.complete(at: try day(2026, 12, 17, 8), in: calendar)
    let next = try day(2027, 12, 17, 7)
    #expect(reminder.due == next)
    let decoded = try JSONDecoder().decode(TankReminder.self, from: JSONEncoder().encode(reminder))
    #expect(decoded == reminder)
  }

  @Test func resumingACompletedOneOffKeepsItsHistoryAndTime() throws {
    let done = try day(2026, 11, 28, 12)
    var reminder = TankReminder(tankID: "one", due: try day(2026, 11, 27, 18))
    reminder.complete(at: done, in: calendar)
    let id = reminder.id
    reminder.interval = .weekly
    reminder.resumeRecurrence(at: try day(2026, 11, 30, 20), in: calendar)
    let next = try day(2026, 12, 7, 18)
    #expect(reminder.id == id)
    #expect(reminder.lastDone == done)
    #expect(!reminder.finished)
    #expect(reminder.due == next)
  }

  @Test func changingARepeatingReminderToOneOffKeepsItsCompletionHistory() throws {
    let completed = try day(2026, 11, 27, 9)
    var reminder = TankReminder(tankID: "one", due: try day(2026, 11, 27, 7))
    reminder.interval = .weekly
    reminder.complete(at: completed, in: calendar)
    reminder.interval = .once
    #expect(!reminder.finished)
    #expect(reminder.lastDone == completed)
  }

  @Test func aClockGapShiftsOneOccurrenceAndKeepsTheSelectedTimeAfterRelaunch() throws {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = try #require(TimeZone(identifier: "America/New_York"))
    let saturday = try #require(calendar.date(from: DateComponents(year: 2026, month: 3, day: 7, hour: 2, minute: 30)))
    var reminder = TankReminder(tankID: "one", due: saturday)
    reminder.interval = .daily

    // A saved reminder from before the selected time was stored has only its due date.
    let oldData = try JSONEncoder().encode(reminder)
    reminder = try JSONDecoder().decode(TankReminder.self, from: oldData)
    reminder.complete(at: saturday, in: calendar)
    let sunday = calendar.dateComponents([.day, .hour, .minute], from: reminder.due)
    #expect(sunday.day == 8)
    #expect(sunday.hour == 3 && sunday.minute == 0)

    reminder = try JSONDecoder().decode(TankReminder.self, from: JSONEncoder().encode(reminder))
    reminder.complete(at: reminder.due, in: calendar)
    let monday = calendar.dateComponents([.day, .hour, .minute], from: reminder.due)
    #expect(monday.day == 9)
    #expect(monday.hour == 2 && monday.minute == 30)
  }

  private func day(_ year: Int, _ month: Int, _ day: Int, _ hour: Int) throws -> Date {
    try #require(calendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour)))
  }
}
