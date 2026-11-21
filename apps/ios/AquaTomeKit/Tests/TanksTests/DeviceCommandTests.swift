import Foundation
import Testing
@testable import Tanks

// The command the master button's steps and the chat share (protocols/device-command.schema.json), and the master button's
// own rules: what goes back at the end, and when.

private struct Vectors: Decodable {
  struct Case: Decodable {
    let note: String
    let value: JSON
    let path: [String]?
  }
  let valid: [Case]
  let invalid: [Case]
  let results: [Case]

  static let shared: Vectors = {
    // Tests/TanksTests/DeviceCommandTests.swift → the repository root, six levels up.
    var url = URL(fileURLWithPath: #filePath)
    for _ in 0..<6 { url.deleteLastPathComponent() }
    return try! JSONDecoder().decode(Vectors.self, from: Data(contentsOf: url.appendingPathComponent("protocols/device-command-vectors.json")))
  }()
}

@Test("The schema's commands: each valid one read and written back as it was; each invalid one refused for its field")
func deviceCommandVectors() throws {
  let v = Vectors.shared
  #expect(v.valid.count >= 5 && v.invalid.count >= 5)
  for c in v.valid {
    let data = try c.value.data()
    let command = try JSONDecoder().decode(DeviceCommand.self, from: data)
    #expect(command.problem == nil, "\(c.note)")
    #expect(try JSON.parse(JSONEncoder().encode(command)) == c.value, "\(c.note)")
  }
  for c in v.invalid {
    let command = try JSONDecoder().decode(DeviceCommand.self, from: c.value.data())
    #expect(command.problem == c.path?.first, "\(c.note)")
  }
  let results = try v.results.map { try JSONDecoder().decode(SwitchResult.self, from: $0.value.data()) }
  #expect(results == [.done, .failed("Không tới được ổ CO2: kiểm tra mạng rồi thử lại")])
  #expect(try JSON.parse(JSONEncoder().encode(results[1])) == v.results[1].value)
}

private let m0 = Date(timeIntervalSince1970: 1_800_000_000)

private func store() throws -> TankStore {
  var s = TankStore()
  let t = try s.addTank(name: "Bể 60", now: m0)
  try s.addPlug(tankId: t.id, brand: "tuya", remoteId: "fake-strip-1", name: "Ổ cắm bể 60",
                outlets: [("switch_1", "Đèn"), ("switch_2", "CO2"), ("switch_3", "Quạt"), ("switch_4", "Sưởi"), ("switch_5", nil)], now: m0)
  let p = s.liveDevices[0]
  try s.updateDevice(p.id, now: m0) { d in
    var o = d.outlets
    for (i, role) in ["light", "co2", "fan", "heater"].enumerated() { o[i].role = role }
    d.outlets = o
  }
  return s
}

@Test("The chat may switch the lamp (where the app offers it), CO2 and fans: never a heater, a light's outlet or one with no role")
func offerable() throws {
  var s = try store()
  let plug = s.liveDevices[0].id
  #expect(DeviceCommand.offerable(s, lamp: true) == [DeviceTarget(device: plug, outlet: "switch_2"), DeviceTarget(device: plug, outlet: "switch_3")])
  let lamp = try s.keepLoveEcology(tankName: "Bể của tôi", now: m0)
  #expect(DeviceCommand.offerable(s, lamp: true).first == DeviceTarget(device: lamp.id, outlet: nil))
  #expect(DeviceCommand.offerable(s, lamp: false).count == 2)
}

@Test("The Love Ecology lamp is kept once, on the first tank or a new one, as a light that isn't a Chihiros")
func keepsTheLamp() throws {
  var empty = TankStore()
  let d = try empty.keepLoveEcology(tankName: "Bể của tôi", now: m0)
  #expect(empty.liveTanks.map(\.name) == ["Bể của tôi"] && d.tankId == empty.liveTanks[0].id)
  #expect(d.isLoveEcology && d.bleName == nil && d.brand == "loveecology")
  #expect(try empty.keepLoveEcology(tankName: "Bể của tôi", now: m0).id == d.id && empty.liveDevices.count == 1)
  var s = try store()
  #expect(try s.keepLoveEcology(tankName: "Bể của tôi", now: m0).tankId == s.liveTanks[0].id && s.liveTanks.count == 1)
  #expect(Known.brand.contains(loveEcologyBrand))
}

private let plug = "00000000-0000-4000-8000-000000000040"
private let lampId = "00000000-0000-4000-8000-000000000041"
private let co2On = DeviceCommand(device: plug, outlet: "switch_2", on: true)
private let fanOff = DeviceCommand(device: plug, outlet: "switch_3", on: false)
private let lightOn = DeviceCommand(device: plug, outlet: "switch_1", on: true)
private let lampWhite = DeviceCommand(device: lampId, on: true, colour: "white")
private let button = MasterButton(name: "Ngắm bể", steps: [lampWhite, co2On, fanOff, lightOn], minutes: 120)

@Test("A step may switch CO2 off, never on, and never a heater; anything else either way")
func whatAStepMayDo() {
  #expect(MasterButton.allows(fanOff, role: "fan") && MasterButton.allows(lightOn, role: "light") && MasterButton.allows(lampWhite, role: nil))
  #expect(MasterButton.allows(DeviceCommand(device: plug, outlet: "switch_2", on: false), role: "co2"))
  #expect(!MasterButton.allows(co2On, role: "co2"))
  #expect(!MasterButton.allows(DeviceCommand(device: plug, outlet: "switch_4", on: false), role: "heater"))
  #expect(!MasterButton.allows(DeviceCommand(device: plug, outlet: "switch_4", on: true), role: "heater"))
}

@Test("A strip saved twice: any live copy that marks an outlet a heater or CO2 counts, whichever copy a step was made from")
func anyCopysRoleCounts() throws {
  // The strip's first record marks switch_2 CO2 and switch_4 a heater (store()); a second record of the same strip (two
  // phones each adding it) marks nothing, and a third strip's record marks its switch_1 a heater.
  var s = try store()
  let marked = s.liveDevices[0]
  let tank = marked.tankId
  let bare = try s.addPlug(tankId: tank, brand: "tuya", remoteId: "fake-strip-1", name: "Ổ cắm bể 60",
                           outlets: [("switch_1", nil), ("switch_2", nil), ("switch_3", nil), ("switch_4", nil), ("switch_5", nil)], now: m0)
  let other = try s.addPlug(tankId: tank, brand: "tuya", remoteId: "fake-strip-2", name: "Ổ khác", outlets: [("switch_1", nil)], now: m0)
  try s.updateDevice(other.id, now: m0) { d in
    var o = d.outlets
    o[0].role = "heater"
    d.outlets = o
  }
  #expect(s.liveDevices.filter { $0.remoteId == "fake-strip-1" }.count == 2)
  for d in [marked.id, bare.id] {
    #expect(s.strictestRole(device: d, outlet: "switch_4") == "heater")
    #expect(s.strictestRole(device: d, outlet: "switch_2") == "co2")
    // The heater never switched, either way; CO2 never on.
    #expect(!MasterButton.allows(DeviceCommand(device: d, outlet: "switch_4", on: false), role: s.strictestRole(device: d, outlet: "switch_4")))
    #expect(!MasterButton.allows(DeviceCommand(device: d, outlet: "switch_4", on: true), role: s.strictestRole(device: d, outlet: "switch_4")))
    #expect(!MasterButton.allows(DeviceCommand(device: d, outlet: "switch_2", on: true), role: s.strictestRole(device: d, outlet: "switch_2")))
    #expect(MasterButton.allows(DeviceCommand(device: d, outlet: "switch_2", on: false), role: s.strictestRole(device: d, outlet: "switch_2")))
  }
  // Otherwise each record's own: the marked copy's light and fan, the bare copy's nothing; another strip's heater no
  // outlet of this one's.
  #expect(s.strictestRole(device: marked.id, outlet: "switch_3") == "fan" && s.strictestRole(device: bare.id, outlet: "switch_3") == nil)
  #expect(s.strictestRole(device: bare.id, outlet: "switch_1") == nil && s.strictestRole(device: other.id, outlet: "switch_1") == "heater")
  // The chat's list goes by it too: the second copy now marks the heater's outlet a fan, and it isn't offered from either
  // copy; the CO2 outlet is, from both.
  try s.updateDevice(bare.id, now: m0) { d in
    var o = d.outlets
    o[3].role = "fan"
    d.outlets = o
  }
  let chat = DeviceCommand.offerable(s, lamp: false)
  #expect(!chat.contains(DeviceTarget(device: bare.id, outlet: "switch_4")) && !chat.contains(DeviceTarget(device: marked.id, outlet: "switch_4")))
  #expect(chat.contains(DeviceTarget(device: bare.id, outlet: "switch_2")) && chat.contains(DeviceTarget(device: marked.id, outlet: "switch_2")))
  // A copy taken off its tank no longer counts: the second copy's own role is left.
  try s.deleteDevice(marked.id, now: m0.addingTimeInterval(60))
  #expect(s.strictestRole(device: bare.id, outlet: "switch_4") == "fan" && s.strictestRole(device: marked.id, outlet: "switch_4") == nil)
}

@Test("A record that lists an outlet's code twice: a heater or CO2 on any entry counts, whichever comes first")
func aCodeListedTwice() throws {
  var s = TankStore()
  let t = try s.addTank(name: "Bể 60", now: m0)
  let p = try s.addPlug(tankId: t.id, brand: "tuya", remoteId: "fake-strip-1", name: "Ổ cắm bể 60",
                        outlets: [("switch_1", nil), ("switch_1", nil), ("switch_2", nil), ("switch_2", nil), ("switch_3", nil)], now: m0)
  // Each code's first entry bare; its second a heater (switch_1), CO2 (switch_2).
  try s.updateDevice(p.id, now: m0) { d in
    var o = d.outlets
    o[1].role = "heater"
    o[3].role = "co2"
    d.outlets = o
  }
  #expect(s.strictestRole(device: p.id, outlet: "switch_1") == "heater")
  #expect(s.strictestRole(device: p.id, outlet: "switch_2") == "co2")
  #expect(!MasterButton.allows(DeviceCommand(device: p.id, outlet: "switch_1", on: false), role: s.strictestRole(device: p.id, outlet: "switch_1")))
  #expect(!MasterButton.allows(DeviceCommand(device: p.id, outlet: "switch_2", on: true), role: s.strictestRole(device: p.id, outlet: "switch_2")))
  // A code listed once reads as before.
  #expect(s.strictestRole(device: p.id, outlet: "switch_3") == nil)
}

@Test("The master button's press, its CO2 held, its end and its sheet read an outlet's role through TankStore.strictestRole, as each command leaves")
func theButtonReadsEveryCopysRole() throws {
  // apps/ios/AquaTomeKit/Tests/TanksTests/this file → apps/ios/AquaTome/Master.
  let master = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    .deletingLastPathComponent().appendingPathComponent("AquaTome/Master")
  let files = try FileManager.default.contentsOfDirectory(atPath: master.path).filter { $0.hasSuffix(".swift") }
  var code = ""
  for f in files.sorted() { code += try String(contentsOf: master.appendingPathComponent(f), encoding: .utf8) }
  #expect(!code.isEmpty, "read nothing from \(master.path)")
  // One record's own role, read anywhere in the button: none.
  #expect(!code.contains("?.outlets.first { $0.code == code }?.role"))
  #expect(!code.contains("role: o.role)"))
  // The two reads, through the lookup: the role each command is checked against as it leaves (Switcher.role, which the
  // press, CO2 held, the end and the sheet go by), and the sheet's list.
  #expect(code.components(separatedBy: "strictestRole(device: c.device, outlet: code)").count - 1 == 1)
  #expect(code.components(separatedBy: "role: store.strictestRole(device: p.id, outlet: o.code))").count - 1 == 1)
  #expect(code.contains("func role(_ c: DeviceCommand) -> String? { switcher.role(c) }"))
  // Right before each command leaves, the same reasons as when it was sent, and a record no longer on a tank refused: its
  // role can't be read then (Fable, 19 Nov: a copy deleted mid-press, the other marking the outlet a heater).
  #expect(code.contains("{ [unowned self] in self.withdrawal(c, still: still) == nil }"))
  #expect(code.contains("if gone(c) != nil || !MasterButton.allows(c, role: role(c)) { return .role }"))
}

@Test("At the end each outlet goes back to how it was; one already as asked, nowhere; one not known, the other way")
func whatGoesBack() {
  let before: [String: Bool] = ["switch_2": false, "switch_3": true, "switch_1": true]
  let run = MasterRun(button, at: m0, before: { before[$0.outlet ?? ""] }, lamp: DeviceCommand(device: "old", on: true, colour: "yellow"))
  #expect(run.ends == m0.addingTimeInterval(7200) && run.isRunning)
  #expect(run.back.map(\.command) == [
    DeviceCommand(device: lampId, on: true, colour: "yellow"),
    DeviceCommand(device: plug, outlet: "switch_2", on: false),
    DeviceCommand(device: plug, outlet: "switch_3", on: true),
  ])
  // Not known: the other way.
  #expect(MasterRun(button, at: m0, before: { _ in nil }, lamp: nil).back.map(\.command.on) == [false, false, true, false])
}

@Test("The lamp goes back to the last command this phone sent it, or the other way; nothing when that is what the button sends")
func theLampGoesBack() {
  func back(_ step: DeviceCommand, _ last: DeviceCommand?) -> DeviceCommand? {
    MasterRun(MasterButton(name: "x", steps: [step], minutes: 60), at: m0, before: { _ in nil }, lamp: last).back.first?.command
  }
  #expect(back(lampWhite, nil) == DeviceCommand(device: lampId, on: false))
  #expect(back(DeviceCommand(device: lampId, on: false), nil) == DeviceCommand(device: lampId, on: true))
  #expect(back(lampWhite, DeviceCommand(device: lampId, on: false)) == DeviceCommand(device: lampId, on: false))
  #expect(back(lampWhite, DeviceCommand(device: lampId, on: true, colour: "white")) == nil)
  #expect(back(DeviceCommand(device: lampId, on: false), DeviceCommand(device: lampId, on: false, colour: "red")) == nil)
}

@Test("The lamp goes back at the card's level or in its wheel colour, even when the button sends the same colour")
func theLampGoesBackAtTheCardsLevel() {
  func back(_ step: DeviceCommand, _ last: DeviceCommand?, _ look: LampLook?) -> MasterRun.Back? {
    MasterRun(MasterButton(name: "x", steps: [step], minutes: 60), at: m0, before: { _ in nil }, lamp: last, look: look).back.first
  }
  let yellow35 = LampLook(colour: "yellow", level: 35), white35 = LampLook(colour: "white", level: 35)
  let wheel = LampLook(hue: 200, saturation: 0.8, level: 60)
  // The card's yellow at 35%: back on, yellow, at 35%.
  let b = back(lampWhite, DeviceCommand(device: lampId, on: true, colour: "yellow"), yellow35)
  #expect(b?.command == DeviceCommand(device: lampId, on: true, colour: "yellow") && b?.look == yellow35)
  // The card's white at 35%, the button's white (its recording, 100%): the lamp changed, so it goes back, at 35%.
  let w = back(lampWhite, DeviceCommand(device: lampId, on: true, colour: "white"), white35)
  #expect(w?.command == DeviceCommand(device: lampId, on: true, colour: "white") && w?.look == white35)
  // The wheel's colour: on, no recorded colour, in the wheel's.
  #expect(back(lampWhite, DeviceCommand(device: lampId, on: true), wheel)?.look == wheel)
  // Left off, a look kept from before says nothing: back off.
  let off = back(lampWhite, DeviceCommand(device: lampId, on: false), yellow35)
  #expect(off?.command == DeviceCommand(device: lampId, on: false) && off?.look == nil)
  // A look kept with another colour than the command's says nothing of it: back to red, as its recording.
  let red = back(lampWhite, DeviceCommand(device: lampId, on: true, colour: "red"), yellow35)
  #expect(red?.command == DeviceCommand(device: lampId, on: true, colour: "red") && red?.look == nil)
  // No look: as before, nothing when it's what the button sends.
  #expect(back(lampWhite, DeviceCommand(device: lampId, on: true, colour: "white"), nil) == nil)
  // A run kept before the look decodes, and reads it as none (not passed by failing to decode, Codex, 21 Nov).
  let old = #"{"command":{"device":"x","on":true,"colour":"yellow"},"done":false}"#
  let kept = try? JSONDecoder().decode(MasterRun.Back.self, from: Data(old.utf8))
  #expect(kept?.command == DeviceCommand(device: "x", on: true, colour: "yellow"))
  #expect(kept != nil && kept?.look == nil)
  // Owed from an earlier press, it keeps its look through the next press (Fable, 21 Nov).
  let owed = MasterRun.Back(command: DeviceCommand(device: lampId, on: true, colour: "yellow"), look: yellow35)
  let again = MasterRun(MasterButton(name: "x", steps: [lampWhite], minutes: 60), at: m0, before: { _ in nil },
                        lamp: DeviceCommand(device: lampId, on: true, colour: "white"), owed: [owed]).back
  #expect(again.count == 1 && again.first?.command == owed.command && again.first?.look == yellow35)
  // And through a save of the run, as the phone keeps it across a launch.
  let saved = (try? JSONEncoder().encode(owed)).flatMap { try? JSONDecoder().decode(MasterRun.Back.self, from: $0) }
  #expect(saved == owed)
}

@Test("What an earlier press still owes stays owed, and for a device this press sets too it is what goes back")
func whatIsOwed() {
  // Owed from an end while the app was away: the lamp back off, the fan back on.
  let owed = [DeviceCommand(device: lampId, on: false), DeviceCommand(device: plug, outlet: "switch_3", on: true)]
  let b = MasterButton(name: "x", steps: [lampWhite, DeviceCommand(device: plug, outlet: "switch_1", on: false)], minutes: 60)
  // The phone last sent the lamp the earlier press's white: off still goes back. The light's outlet was on.
  var held = MasterRun.Back(command: owed[1])
  held.held = true
  held.problem = "Không tới được ổ Quạt"
  let run = MasterRun(b, at: m0, before: { _ in true }, lamp: lampWhite, owed: [MasterRun.Back(command: owed[0]), held])
  #expect(run.back.map(\.command) == owed + [DeviceCommand(device: plug, outlet: "switch_1", on: true)])
  // Held as it was; the last try's line goes (this press's own come anew).
  #expect(run.back[1].held == true && run.back[1].problem == nil)
}

@Test("A failed step that reads as it was has nothing to put back, nor a lamp step that failed; one not known, or that may have gone, stays owed")
func whatFailed() {
  let b = MasterButton(name: "x", steps: [lampWhite, fanOff], minutes: 60)
  let all = [MasterRun.Failed(target: lampWhite.target, line: "a"), .init(target: fanOff.target, line: "b")]
  // The fan's plug didn't answer but switched: it goes back. The lamp sent nothing.
  var reached = MasterRun(b, at: m0, before: { _ in true }, lamp: nil)
  reached.settle(all, now: { _ in false }, keeping: [], at: m0)
  #expect(reached.back.map(\.command) == [DeviceCommand(device: plug, outlet: "switch_3", on: true)] && reached.isRunning)
  // Nothing changed: it ends with nothing to put back, the lines kept.
  var none = MasterRun(b, at: m0, before: { _ in true }, lamp: nil)
  none.settle(all, now: { _ in true }, keeping: [], at: m0)
  #expect(none.back.isEmpty && !none.isRunning && none.failed == all)
  // Not known after it (its answer and the list read again both failed): the fan, on before, may be off now. It stays
  // owed and it runs on; the end reads it again (MasterRun.end) and sends nothing if it is on (Codex, 17 Nov: dropping it
  // left a fan off).
  var unknown = MasterRun(b, at: m0, before: { _ in true }, lamp: nil)
  unknown.settle(all, now: { _ in nil }, keeping: [], at: m0)
  #expect(unknown.back.map(\.command) == [DeviceCommand(device: plug, outlet: "switch_3", on: true)] && unknown.isRunning)
  // A lamp step half sent ("on" went, its colour didn't): it goes back.
  var half = MasterRun(b, at: m0, before: { _ in true }, lamp: nil)
  half.settle(all, now: { _ in true }, keeping: [lampWhite.target], at: m0)
  #expect(half.back.map(\.command) == [DeviceCommand(device: lampId, on: false)] && half.isRunning)
  // Owed by an earlier press: kept, and it runs on.
  var owing = MasterRun(b, at: m0, before: { _ in true }, lamp: nil, owed: [.init(command: DeviceCommand(device: lampId, on: false))])
  owing.settle(all, now: { _ in true }, keeping: [lampWhite.target], at: m0)
  #expect(owing.back.map(\.command) == [DeviceCommand(device: lampId, on: false)] && owing.isRunning)
  // Only the lamp failed: the fan goes back.
  var some = MasterRun(b, at: m0, before: { _ in true }, lamp: nil)
  some.settle([all[0]], now: { _ in false }, keeping: [], at: m0)
  #expect(some.back.map(\.command) == [DeviceCommand(device: plug, outlet: "switch_3", on: true)] && some.isRunning)
  // The fan's answer lost or not reported, read after it as it was: counted gone, as a plug can switch late (the chief,
  // 18 Nov). It stays owed, as asked and only guessed, and it runs on: the end reads it again.
  var late = MasterRun(b, at: m0, before: { _ in true }, lamp: nil)
  late.settle(all, now: { _ in true }, keeping: [], at: m0, uncertain: [fanOff.target])
  #expect(late.back.map(\.command) == [DeviceCommand(device: plug, outlet: "switch_3", on: true)] && late.isRunning)
  #expect(late.back[0].left == false && late.back[0].guessed == true)
}

@Test("At the end an outlet no longer as this press left it is left, whatever an earlier press owes; CO2 never back on")
func whatTheEndDoes() throws {
  let fanOn = MasterRun.Back(command: DeviceCommand(device: plug, outlet: "switch_3", on: true))
  // This press's own put-back: the fan it switched off goes back on; one found on already needs nothing.
  #expect(MasterRun.end(fanOn, now: false, left: false, role: "fan") == .send)
  #expect(MasterRun.end(fanOn, now: true, left: false, role: "fan") == .already)
  // Owed by an earlier press (the fan back on), and this press switched the fan on: a hand switched it off since. Left
  // off, not switched on against the hand (Codex, 17 Nov).
  #expect(MasterRun.end(fanOn, now: false, left: true, role: "fan") == .leave)
  // Not read at the end: nothing sent, and it stays owed (Codex, 17 Nov: a state the phone only guessed isn't sent).
  #expect(MasterRun.end(fanOn, now: nil, left: false, role: "fan") == .unread)
  #expect(MasterRun.end(fanOn, now: nil, left: nil, role: "fan") == .unread)
  // Its step didn't go, or this press didn't set it: as the put-back says.
  #expect(MasterRun.end(fanOn, now: false, left: nil, role: "fan") == .send)
  // CO2 back on, held at the press or CO2 now: never sent. A heater now: left, its own case (Fable, 18 Nov).
  var held = MasterRun.Back(command: DeviceCommand(device: plug, outlet: "switch_2", on: true))
  #expect(MasterRun.end(held, now: false, left: false, role: "co2") == .hold)
  held.held = true
  #expect(MasterRun.end(held, now: false, left: false, role: "light") == .hold)
  #expect(MasterRun.end(fanOn, now: false, left: false, role: "heater") == .heater)
  #expect(MasterRun.end(fanOn, now: nil, left: false, role: "heater") == .heater)
  // After a put-back try that may have gone (its answer lost): that try could still land on the heater's outlet, so
  // its own case, for the note that it isn't known (the chief, 18 Nov). Nothing sent either way.
  var tried = fanOn
  tried.mayHaveGone = true
  #expect(MasterRun.end(tried, now: false, left: false, role: "heater") == .heaterAfterTry)
  #expect(MasterRun.end(tried, now: nil, left: false, role: "heater") == .heaterAfterTry)
  #expect(MasterRun.end(tried, now: false, left: false, role: "fan") == .send)
  // CO2 switched off by a step whose answer was lost, read after it as still on: counted gone (the chief, 18 Nov), so
  // it stays owed. Found off at the end, or not read: held, never sent on, whether held at the press or CO2 now; found
  // on, nothing to send.
  let co2Off = DeviceCommand(device: plug, outlet: "switch_2", on: false)
  var lost = MasterRun(MasterButton(name: "x", steps: [co2Off], minutes: 60), at: m0, before: { _ in true }, lamp: nil)
  lost.back[0].held = true
  lost.settle([.init(target: co2Off.target, line: "b")], now: { _ in true }, keeping: [], at: m0, uncertain: [co2Off.target])
  let co2 = try #require(lost.back.first)
  #expect(co2.command.on && co2.left == false && co2.guessed == true && lost.isRunning)
  for role in ["co2", "light", nil] as [String?] {
    #expect(MasterRun.end(co2, now: false, left: co2.left, role: role) == .hold)
    #expect(MasterRun.end(co2, now: nil, left: co2.left, role: role) == .hold)
    #expect(MasterRun.end(co2, now: true, left: co2.left, role: role) == .already)
  }
  // Made a heater since: its own case, before the hold (the note says what it is now); nothing sent either way.
  #expect(MasterRun.end(co2, now: false, left: co2.left, role: "heater") == .heater)
  #expect(MasterRun.end(co2, now: nil, left: co2.left, role: "heater") == .heater)
  var unheld = co2
  unheld.held = nil
  #expect(MasterRun.end(unheld, now: false, left: unheld.left, role: "co2") == .hold)
  #expect(MasterRun.end(unheld, now: nil, left: unheld.left, role: "co2") == .hold)
}

@Test("How a press left each outlet goes with what it owes: as asked; lost or not reported, as asked (counted gone); refused, as it was")
func howAPressLeftEach() {
  let lightOff = DeviceCommand(device: plug, outlet: "switch_1", on: false)
  let fanOn = DeviceCommand(device: plug, outlet: "switch_3", on: true)
  let b = MasterButton(name: "x", steps: [lightOff, fanOn], minutes: 60)
  // An earlier press owes the fan back off, and left it on.
  var owedFan = MasterRun.Back(command: DeviceCommand(device: plug, outlet: "switch_3", on: false))
  owedFan.left = true
  func run() -> MasterRun { MasterRun(b, at: m0, before: { $0.outlet == "switch_1" }, lamp: nil, owed: [owedFan]) }
  func left(_ r: MasterRun, _ c: DeviceCommand) -> Bool? { r.back.first { $0.command.target == c.target }?.left }
  // Both went: as asked.
  var went = run()
  went.settle([], now: { _ in nil }, keeping: [owedFan.command.target], at: m0)
  #expect(left(went, lightOff) == false && left(went, fanOn) == true)
  // The fan's answer lost or not reported, read after it as not switched: counted gone, as asked, since a plug can
  // switch late (the chief, 18 Nov); only guessed.
  let fanFailed = [MasterRun.Failed(target: fanOn.target, line: "b")]
  var lost = run()
  lost.settle(fanFailed, now: { $0.target == fanOn.target ? false : nil }, keeping: [owedFan.command.target], at: m0, uncertain: [fanOn.target])
  #expect(left(lost, fanOn) == true && lost.back[0].guessed == true)
  // Read after it as switched: it went, not guessed.
  var seen = run()
  seen.settle(fanFailed, now: { $0.target == fanOn.target ? true : nil }, keeping: [owedFan.command.target], at: m0, uncertain: [fanOn.target])
  #expect(left(seen, fanOn) == true && seen.back[0].guessed == nil)
  // Lost and not read after it: counted gone, as asked (the end leaves an outlet found otherwise, rather than undo a hand).
  var unread = run()
  unread.settle(fanFailed, now: { _ in nil }, keeping: [owedFan.command.target], at: m0, uncertain: [fanOn.target])
  #expect(left(unread, fanOn) == true && unread.back[0].guessed == true)
  // Refused before anything went: as the earlier press left it.
  var refused = run()
  refused.settle(fanFailed, now: { _ in nil }, keeping: [owedFan.command.target], at: m0)
  #expect(left(refused, fanOn) == true && left(refused, lightOff) == false)
  // This press's own step refused (by Tuya, its role or a sign-out) and not read after it: as it was, so the end never
  // switches it (Fable, 17 Nov). The light, on before, asked off and refused, found off at the end: a hand did it; left.
  var ownRefused = run()
  ownRefused.settle([.init(target: lightOff.target, line: "a")], now: { _ in nil }, keeping: [owedFan.command.target], at: m0)
  let light = ownRefused.back.first { $0.command.target == lightOff.target }!
  #expect(light.left == true && light.guessed == nil)
  #expect(MasterRun.end(light, now: false, left: light.left, role: "light") == .leave)
  // The end then: the lost step counted gone, so the fan found on (it switched late) goes back off, as owed, as where
  // this press's step went; found off, nothing to send (the end's note says it isn't known whether the command reached
  // it).
  #expect(MasterRun.end(lost.back[0], now: true, left: left(lost, fanOn), role: "fan") == .send)
  #expect(MasterRun.end(lost.back[0], now: false, left: left(lost, fanOn), role: "fan") == .already)
  #expect(MasterRun.end(went.back[0], now: true, left: left(went, fanOn), role: "fan") == .send)
  // An earlier press switched the fan off and still owes it back on; this press, the button edited, asks it on, its
  // answer lost, read after still off (Fable, 18 Nov). Found off at the end: the step may never have gone, so it isn't
  // taken as a hand's change: it goes back on, as owed. Where the step went, a hand switched it off since: left.
  var owedOn = MasterRun.Back(command: DeviceCommand(device: plug, outlet: "switch_3", on: true))
  owedOn.left = false
  func again() -> MasterRun { MasterRun(MasterButton(name: "x", steps: [fanOn], minutes: 60), at: m0, before: { _ in false }, lamp: nil, owed: [owedOn]) }
  var guessedOn = again()
  guessedOn.settle(fanFailed, now: { _ in false }, keeping: [owedOn.command.target], at: m0, uncertain: [fanOn.target])
  #expect(guessedOn.back.count == 1 && left(guessedOn, fanOn) == true && guessedOn.back[0].guessed == true)
  #expect(MasterRun.end(guessedOn.back[0], now: false, left: left(guessedOn, fanOn), role: "fan") == .send)
  var wentOn = again()
  wentOn.settle([], now: { _ in nil }, keeping: [owedOn.command.target], at: m0)
  #expect(MasterRun.end(wentOn.back[0], now: false, left: left(wentOn, fanOn), role: "fan") == .leave)
}

@Test("An end that sent a put-back nothing (the tanks unread) gives it a line, not a try that may have gone")
func anEndThatSentNothing() {
  let fanOn = DeviceCommand(device: plug, outlet: "switch_3", on: true)
  // Never tried: its line isn't taken for a try (Fable, 18 Nov), nor once carried into the next press.
  var never = MasterRun.Back(command: fanOn)
  never.unsent("Các bể…")
  #expect(!never.earlier && never.mayHaveGone == false && never.problem == "Các bể…")
  let next = MasterRun(MasterButton(name: "x", steps: [], minutes: 60), at: m0, before: { _ in nil }, lamp: nil, owed: [never])
  #expect(!next.back[0].earlier)
  // So a heater found not back gets the plain heater note, not that a try of its own may still land.
  never.guessed = true
  #expect(MasterRun.end(never, now: false, left: false, role: "heater") == .heater)
  // Tried before: still one that may have gone.
  var tried = MasterRun.Back(command: fanOn)
  _ = tried.trying(notKnown: "x")
  tried.unsent("Các bể…")
  #expect(tried.earlier && tried.mayHaveGone == true)
  // Kept by build 390 with a line (no mayHaveGone): counted, as before (the over-count the chief accepted).
  var old = MasterRun.Back(command: fanOn)
  old.problem = "Không tới được ổ Quạt"
  old.unsent("Các bể…")
  #expect(old.earlier && old.mayHaveGone == nil)
}

@Test("A put-back tried again: after a try that may have gone, or one the app was closed during, a failed one says the state isn't known, never what of it didn't go")
func aPutBackTriedAgain() throws {
  let notKnown = "Không rõ ổ Quạt đã đổi chưa: xem trong Bể của tôi."
  let mayHave = "Ổ Quạt chưa báo đã đổi.", notSent = "Chưa gửi vì bạn đã đăng xuất."
  // Every run of up to five tries: one that may have reached the device, one that sent nothing, or one the app was
  // closed during (kept as it was about to go, then read back).
  enum Try: CaseIterable { case mayHave, notSent, closed }
  var runs: [[Try]] = [[]]
  for _ in 0..<5 { runs = runs.flatMap { r in Try.allCases.map { r + [$0] } } }
  for run in runs {
    var b = MasterRun.Back(command: fanOff)
    var went = false
    for (n, t) in run.enumerated() {
      let hadLine = b.problem != nil
      let before = b.trying(notKnown: notKnown)
      switch t {
      case .closed:
        // Read back as kept while it went: a line from a try before says it isn't known; none, none.
        b = try JSONDecoder().decode(MasterRun.Back.self, from: JSONEncoder().encode(b))
        went = true
        #expect(b.problem == (hadLine ? notKnown : nil), "\(run), try \(n + 1), the app closed: \(b.problem ?? "")")
        continue
      case .mayHave: b.failed(mayHave, mayHaveSent: true, notKnown: notKnown, before: before)
      case .notSent: b.failed(notSent, mayHaveSent: false, notKnown: notKnown, before: before)
      }
      // After one that may have gone, its own line would say what of it didn't go (nothing, or the lamp's colour when
      // only its "on" went this time), and the one before may have sent it (Codex, 18 Nov).
      #expect(b.problem == (went ? notKnown : t == .mayHave ? mayHave : notSent), "\(run), try \(n + 1): \(b.problem ?? "")")
      went = went || t == .mayHave
    }
  }
  // A run kept before `mayHaveGone`, a line from a try before: it may have gone. Never tried: its own line.
  let old = #"{"command":{"device":"\#(plug)","outlet":"switch_3","on":false},"done":false,"problem":"Không rõ ổ Quạt đã đổi chưa: xem trong Bể của tôi."}"#
  var kept = try JSONDecoder().decode(MasterRun.Back.self, from: Data(old.utf8))
  #expect(kept.mayHaveGone == nil)
  let wasKept = kept.trying(notKnown: notKnown)
  kept.failed(notSent, mayHaveSent: false, notKnown: notKnown, before: wasKept)
  #expect(kept.problem == notKnown)
  var fresh = MasterRun.Back(command: fanOff)
  let wasFresh = fresh.trying(notKnown: notKnown)
  fresh.failed(notSent, mayHaveSent: false, notKnown: notKnown, before: wasFresh)
  #expect(fresh.problem == notSent && fresh.mayHaveGone == false)
  // Owed into the next press: its line goes, and whether it may have gone stays.
  var owed = try JSONDecoder().decode(MasterRun.Back.self, from: Data(old.utf8))
  owed.command = DeviceCommand(device: plug, outlet: "switch_3", on: true)
  let next = MasterRun(MasterButton(name: "x", steps: [fanOff]), at: m0, before: { _ in true }, lamp: nil, owed: [owed])
  #expect(next.back.first?.problem == nil && next.back.first?.mayHaveGone == true)
}

@Test("The end sets a put-back's line only through Back.trying and Back.failed, or clears it; the tanks not read, the one other")
func theEndSetsPutBackLinesByTheRule() throws {
  // apps/ios/AquaTomeKit/Tests/TanksTests/this file → apps/ios/AquaTome/Master/MasterModel.swift.
  let file = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    .deletingLastPathComponent().appendingPathComponent("AquaTome/Master/MasterModel.swift")
  let code = try String(contentsOf: file, encoding: .utf8)
  let sets = code.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }.filter { $0.contains(".problem = ") }
  #expect(!sets.isEmpty, "read nothing from \(file.path)")
  for line in sets {
    #expect(line.hasSuffix(".problem = nil") || line.hasSuffix(".problem = unread } }"), "a put-back's line set outside the rule: \(line)")
  }
  #expect(code.components(separatedBy: ".trying(notKnown:").count - 1 == 1 && code.components(separatedBy: "].failed(").count - 1 == 3)
}

@Test("A run kept by build 390, before `Back.left`, is read as it was")
func aRunKeptBeforeLeft() throws {
  let kept = #"{"started":800000000,"ends":800007200,"steps":[{"device":"\#(plug)","outlet":"switch_3","on":false}],"back":[{"command":{"device":"\#(plug)","outlet":"switch_3","on":true},"done":false,"held":false}],"failed":[]}"#
  let r = try JSONDecoder().decode(MasterRun.self, from: Data(kept.utf8))
  #expect(r.pending.count == 1 && r.back[0].left == nil && r.back[0].command.on && r.isRunning)
}

@Test("It's due at its end, not before; one ended on a tap never is; what's back leaves what's pending; kept as it is")
func whenItEnds() throws {
  var run = MasterRun(button, at: m0, before: { _ in nil }, lamp: nil)
  #expect(!run.isDue(at: m0.addingTimeInterval(7199)) && run.isDue(at: m0.addingTimeInterval(7200)))
  #expect(run.left(at: m0.addingTimeInterval(5)) == 7195 && run.left(at: m0.addingTimeInterval(9000)) == 0)
  let onTap = MasterRun(MasterButton(name: "x", steps: [co2On], minutes: nil), at: m0, before: { _ in nil }, lamp: nil)
  #expect(onTap.ends == nil && onTap.left(at: m0) == nil && !onTap.isDue(at: m0.addingTimeInterval(86_400)))
  run.back[0].done = true
  run.back[1].held = true
  #expect(run.pending.count == 3)
  run.ended = m0.addingTimeInterval(7200)
  #expect(!run.isRunning && !run.isDue(at: m0.addingTimeInterval(9000)))
  #expect(try JSONDecoder().decode(MasterRun.self, from: JSONEncoder().encode(run)) == run)
}
