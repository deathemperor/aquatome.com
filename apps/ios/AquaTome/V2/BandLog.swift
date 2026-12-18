#if DEBUG
import Foundation
import QuartzCore

/// What a page's top bands are drawn at as it moves, for the UI tests (`-log-bands FILE`, a file in the test's own folder;
/// debug builds only): a screenshot comes long after a flick has settled, and a band that fades in late looks right by then.
/// A line each: `scroll <seconds> <points scrolled> <top inset>`, and `band <seconds> <band> <foot>` for every value drawn,
/// an animation's steps too. Under a big title of iOS's, `covers <seconds> <height covered> <the clock's strip>` before it.
enum BandLog {
  private static let file: FileHandle? = {
    let args = ProcessInfo.processInfo.arguments
    guard let i = args.firstIndex(of: "-log-bands"), i + 1 < args.count else { return nil }
    FileManager.default.createFile(atPath: args[i + 1], contents: nil)
    return FileHandle(forWritingAtPath: args[i + 1])
  }()
  static var on: Bool { file != nil }

  static func scroll(_ y: CGFloat, inset: CGFloat) { write("scroll", y, inset) }
  static func band(_ band: Double, foot: Double) { write("band", band, foot) }
  static func covers(_ height: CGFloat, strip: CGFloat) { write("covers", height, strip) }

  private static func write(_ what: String, _ a: Double, _ b: Double) {
    guard let file else { return }
    file.write(Data(String(format: "%@ %.4f %.3f %.3f\n", what, CACurrentMediaTime(), a, b).utf8))
  }
}
#endif
