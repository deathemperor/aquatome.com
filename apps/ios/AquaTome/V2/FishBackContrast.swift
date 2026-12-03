import SwiftUI
import UIKit

/// Gives the native Back button an opaque backing on iOS 26 light while a fish header is behind it.
/// The destination owns the appearance so pushes, pops and cancelled swipes keep their system behavior.
@available(iOS 26, *)
struct FishBackContrast: UIViewControllerRepresentable {
  static let ground = UIColor(red: 34 / 255, green: 36 / 255, blue: 40 / 255, alpha: 1)

  func makeUIViewController(context: Context) -> Holder { Holder() }
  func updateUIViewController(_ holder: Holder, context: Context) { holder.apply() }
  static func dismantleUIViewController(_ holder: Holder, coordinator: ()) { holder.restore() }

  static func backedIndicator(_ symbolName: String, flipsForRightToLeft: Bool = false) -> UIImage? {
    let configuration = UIImage.SymbolConfiguration(pointSize: 22, weight: .semibold)
    guard let symbol = UIImage(systemName: symbolName, withConfiguration: configuration)?
      .withTintColor(.white, renderingMode: .alwaysOriginal) else { return nil }
    let size = CGSize(width: 44, height: 44)
    let image = UIGraphicsImageRenderer(size: size).image { context in
      context.cgContext.setFillColor(ground.cgColor)
      context.cgContext.fillEllipse(in: CGRect(origin: .zero, size: size))
      symbol.draw(at: CGPoint(x: (size.width - symbol.size.width) / 2, y: (size.height - symbol.size.height) / 2))
    }
    return (flipsForRightToLeft ? image.imageFlippedForRightToLeftLayoutDirection() : image).withRenderingMode(.alwaysOriginal)
  }

  final class Holder: UIViewController {
    private typealias Slot = ReferenceWritableKeyPath<UINavigationItem, UINavigationBarAppearance?>
    private static let slots: [Slot] = [\.standardAppearance, \.scrollEdgeAppearance, \.compactAppearance, \.compactScrollEdgeAppearance]
    private weak var item: UINavigationItem?
    private var originals: [(slot: Slot, appearance: UINavigationBarAppearance?)] = []
    private weak var statusNavigation: UINavigationController?
    private var originalBarStyle: UIBarStyle?
    private var visible = false

    override func viewWillAppear(_ animated: Bool) {
      super.viewWillAppear(animated)
      apply()
    }

    override func viewDidAppear(_ animated: Bool) {
      super.viewDidAppear(animated)
      visible = true
      apply()
    }

    override func viewWillDisappear(_ animated: Bool) {
      super.viewWillDisappear(animated)
      visible = false
      restoreStatusBar()
    }

    func apply() {
      guard let indicator = Self.indicator else { return }
      var screen: UIViewController = self
      while let parent = screen.parent, !(parent is UINavigationController) { screen = parent }
      guard let nav = screen.navigationController, let index = nav.viewControllers.firstIndex(of: screen), index > 0 else { return }

      let destination = screen.navigationItem
      if item !== destination {
        restore()
        item = destination
      }
      for slot in Self.slots {
        let original = destination[keyPath: slot]
        if original?.backIndicatorImage === indicator { continue }
        originals.removeAll { $0.slot == slot }
        originals.append((slot, original))
        let backed = (original ?? nav.navigationBar.standardAppearance).copy()
        // SpeciesPage draws the band behind the bar itself, including in scroll-edge and compact states.
        backed.configureWithTransparentBackground()
        backed.setBackIndicatorImage(indicator, transitionMaskImage: indicator)
        destination[keyPath: slot] = backed
      }
      // A transparent scroll edge can leave the system clock dark on iOS 26 even when the toolbar scheme is dark.
      if visible, nav.topViewController === screen, originalBarStyle == nil {
        statusNavigation = nav
        originalBarStyle = nav.navigationBar.barStyle
        nav.navigationBar.barStyle = .black
        nav.setNeedsStatusBarAppearanceUpdate()
      }
    }

    func restore() {
      restoreStatusBar()
      if let item, let indicator = Self.indicator {
        for (slot, appearance) in originals where item[keyPath: slot]?.backIndicatorImage === indicator {
          item[keyPath: slot] = appearance
        }
      }
      originals.removeAll()
      item = nil
    }

    private func restoreStatusBar() {
      if let nav = statusNavigation, let originalBarStyle {
        if nav.navigationBar.barStyle == .black { nav.navigationBar.barStyle = originalBarStyle }
        nav.setNeedsStatusBarAppearanceUpdate()
      }
      originalBarStyle = nil
      statusNavigation = nil
    }

    private static let indicator = FishBackContrast.backedIndicator("chevron.backward", flipsForRightToLeft: true)
  }
}
