import XCTest

/// The app's waits the test moves on itself (`TestGate`): a folder of its own, where opening one writes its file. Shared
/// by the flows that hold one (the fish-ID flows, the master button's, the light's and the tank flow's), so a file of its
/// own: to the flow lists a helper in a flow's file is that class's alone, and flow_lists.py names this file's flows in
/// its row.
struct Gates {
  let path = FileManager.default.temporaryDirectory.appending(path: "gates-\(UUID().uuidString)").path

  init() { try? FileManager.default.createDirectory(atPath: path, withIntermediateDirectories: true) }

  func open(_ name: String) {
    XCTAssertTrue(FileManager.default.createFile(atPath: (path as NSString).appendingPathComponent(name), contents: Data()), "gate \(name) not opened")
  }
}
