import Foundation

/// A species' facts written as the site's pages write them (apps/site/src/lib/format.ts, KeyFacts.astro): one decimal at
/// most, in the reader's language; a range as "min–max", one figure when both ends are the same.
extension HandbookIndex.Facts {
  /// Difficulty in the site's three steps: 1–3 easy, 4–5 medium, 6–8 hard (`difficultyLevel`).
  public enum Level: String, Sendable { case easy, mid, hard }
  public static func level(_ difficulty: Double) -> Level { difficulty <= 3 ? .easy : difficulty <= 5 ? .mid : .hard }

  public static func number(_ n: Double, _ locale: Locale) -> String {
    // Halves away from zero, as the browser rounds (7.25 → 7,3), not to even.
    n.formatted(.number.locale(locale).precision(.fractionLength(0...1)).rounded(rule: .toNearestOrAwayFromZero))
  }

  public static func range(_ r: Range, _ locale: Locale) -> String {
    r.min == r.max ? number(r.min, locale) : "\(number(r.min, locale))–\(number(r.max, locale))"
  }

  /// A species' size in the page's language: plain "4 cm" for fish, and the site's non-fish wording ("con dài 3 cm")
  /// for crabs, shrimps, snails and other non-fish species.
  public static func size(_ cm: Double, _ locale: Locale, nonFish: Bool, formatNonFish: (String) -> String) -> String {
    let length = "\(number(cm, locale)) cm"
    return nonFish ? formatNonFish(length) : length
  }

  /// Whether the card has anything to show: one of the site's data card's figures. A temperament isn't one: the site shows
  /// it with the tank-mates.
  public var any: Bool {
    sizeCm != nil || tempC != nil || ph != nil || gh != nil || tankCm != nil || difficulty != nil || lifeYears != nil
  }
}

extension HandbookIndex.Item {
  /// True for species pages that aren't fish (crabs, shrimps, snails, frogs, newts, corals), whose size line uses
  /// the site's non-fish wording rather than a bare fish length.
  public var usesNonFishSizeWording: Bool { kind == .fish && !isFish }
}

extension HandbookIndex.Plant {
  /// Whether a plant's card has anything to show.
  public var any: Bool { difficulty != nil || light != nil || co2 != nil || growth != nil || !placement.isEmpty }
}
