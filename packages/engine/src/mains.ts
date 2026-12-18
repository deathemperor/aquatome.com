/**
 * Mains power in a guide (the chief of staff, 18 Dec 2026). Two guides taught a stranger to wire 220 V beside a tank, step by
 * step, from films made for 110 V; one gave the same grey wire as the earth and as live. No guide says how to wire it, even
 * when its source does: an electrician does that side, by the diagram printed on the unit. The one rule, for every writer of
 * a guide and for each reviewer that would otherwise mark the missing steps down, or the two lines no source gave.
 */
export const MAINS = {
  vi: 'Điện lưới (220 V, cắm ổ tường): không viết cách đấu, kể cả khi nguồn dạy. Không có bước cắt hay tuốt dây nguồn, nối dây vào phích, ổ cắm, relay, bộ điều khiển hay đèn, dây nào vào chân nào, dời ổ điện, hay thử điện khi mối nối còn hở. Thay vào đó viết: nhờ thợ điện làm phần 220 V theo sơ đồ in trên máy, và rút phích trước khi thò tay vào nước. Hai câu đó là của AquaTome, viết cả khi nguồn không nói. Giới hạn công suất thì viết "theo số ghi trên máy". Bài vẫn nói món đó để làm gì, gồm những gì, đặt ở đâu và chỉnh ra sao. Vẫn viết được: dây điện áp thấp sau adapter hay pin (12 V, 5 V), chừa vòng võng cho dây, và khuyên có CB hay ổ cắm chống giật, do thợ điện lắp.',
  en: 'Mains power (the wall socket\'s 220 V): never say how to wire it, even when the source teaches it. No step that cuts or strips a power cord, joins wires to a plug, socket, relay, controller or lamp, says which wire goes to which terminal, moves a wall socket, or tries it with the joints bare. Say instead that an electrician does the 220 V side by the diagram printed on the unit, and to unplug it before a hand goes in the water: those two lines are AquaTome\'s, written even when the source doesn\'t say them. A power limit is "the figure printed on the unit". The guide still says what the thing is for, what it is made of, where it goes and how it is set. Still written: low-voltage wires after an adapter or a battery (12 V, 5 V), a drip loop in the cord, and advice to have a residual-current breaker or socket, fitted by an electrician.',
  review: 'Mains power: the writer is told never to say how to wire it (cutting or stripping a power cord, joining wires to a plug, socket, relay, controller or lamp, moving a wall socket), even when the source teaches it, and to say instead that an electrician does the 220 V side by the diagram printed on the unit, that its power limit is the figure printed there, and to unplug before a hand goes in the water. Wiring left out for this is not a gap and those lines count as supported: neither is ever one of the notes. Low-voltage wires after an adapter or a battery, plugging in and unplugging, a drip loop, and advice to have a residual-current breaker or socket are not such steps. A guide that does give such steps scores below 0.75, with a note that quotes them and says to put those lines in their place.',
} as const

/** A prompt with the rule in place of its {{MAINS_VI}}, {{MAINS_EN}} or {{MAINS_REVIEW}}. One that has lost its place for it stops here. */
export const withMains = (prompt: string) => {
  if (!/\{\{MAINS_(?:VI|EN|REVIEW)\}\}/.test(prompt)) throw new Error('a guide\'s prompt has no place for the rule on mains power (mains.ts)')
  return prompt.replaceAll('{{MAINS_VI}}', MAINS.vi).replaceAll('{{MAINS_EN}}', MAINS.en).replaceAll('{{MAINS_REVIEW}}', MAINS.review)
}
