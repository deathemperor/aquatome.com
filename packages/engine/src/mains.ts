import type { Lang } from '@aq/schema'

/**
 * Mains power in a guide (the chief of staff, 18 Dec 2026). Two guides taught a stranger to wire 220 V beside a tank, step by
 * step, from films made for 110 V; one gave the same grey wire as the earth and as live, and a third had them open a
 * television and break its picture tube. No guide says how, even when its source does: an electrician does that side, by the
 * diagram printed on the unit. The one rule, for every writer of a guide and for each reviewer that would otherwise mark the
 * missing steps down, or the two lines no source gave. What counts, in one place: a reader connects, cuts, strips, joins,
 * extends or moves something that carries mains power, replaces a device's cord, or takes a mains device apart beyond what its maker has them do. Six uses no
 * maker means are named too (19 Dec), as code finds only some of them (mainsSteps): a filter put under water and a cord pinned down read
 * like harmless steps.
 */
export const MAINS = {
  vi: 'Điện lưới (220 V từ ổ tường): không viết cách đấu, kể cả khi nguồn dạy. Không có bước nào để người đọc nối, cắt, tuốt, nối dài hay dời thứ có điện lưới chạy qua (dây nguồn, phích, ổ cắm, công tắc, dây của cầu dao, chân 220 V của relay hay bộ điều khiển), thay dây nguồn hay phích của máy, nói dây nào vào chân nào, hay thử điện khi mối nối còn hở. Cũng không có bước tháo máy cắm điện lưới quá mức hãng để người dùng tự làm (mở tivi, bộ nguồn, chấn lưu đèn). Ví dụ, không viết "cắt dây bơm, luồn qua lỗ rồi đấu lại phích", "nối dây nóng vào chân relay", "tháo chấn lưu cũ ra gắn vào chân đế". Chỉ khi nguồn có bước như vậy và bạn bỏ nó đi, viết vào đúng chỗ đó hai câu của AquaTome, dù nguồn không nói: nhờ thợ điện làm phần 220 V theo sơ đồ in trên máy, và rút phích trước khi thò tay vào nước. Ở câu đó và ở "theo số ghi trên máy" dưới đây, "máy" là món đang nói tới: món không gọi là máy thì viết đúng tên nó, như "in trên đèn", "ghi trên đèn", "in trên bộ nguồn", "in trên relay". Nguồn không có bước đó thì không thêm hai câu này. Sáu việc sau cũng không viết, kể cả khi nguồn dạy, vì hãng không làm máy hay dây để dùng như vậy: treo bơm hay máy sủi bằng chính dây điện của nó; tháo máy đã bị nước lọt vào trong; lắp cây sưởi vào ống tự chế đặt ngoài bể; thay dây điện của đèn chỉ để đổi màu dây (thay cả sợi dây vì lý do khác là bước đấu điện như trên); ngâm hay nhúng cả cái lọc (như lọc treo, lọc thùng) hoặc cả cái bơm vào nước khi hãng không ghi là ngâm được; cố định dây có điện lưới bằng đinh, đinh ghim hay kim bấm xuyên qua dây hoặc đè ngang lên dây. Bỏ một trong sáu việc này thì không viết hai câu của AquaTome vào chỗ đó. Nguồn dặn đừng làm một trong sáu việc này thì vẫn viết lời dặn đó. Giới hạn công suất thì viết "theo số ghi trên máy". Bài vẫn nói món đó để làm gì, gồm những gì, đặt ở đâu và chỉnh ra sao. Vẫn viết như thường: cắm và rút phích của máy, chỉnh bộ điều khiển hay ổ hẹn giờ, lời dặn an toàn ("ngắt cầu dao trước", "rút điện rồi mới thò tay vào nước"), chừa vòng võng cho dây, dây 12 V hay 24 V phía sau một bộ nguồn làm sẵn (phía 220 V của bộ nguồn vẫn là điện lưới), vệ sinh máy như sách của hãng chỉ (rửa lọc và ống, lấy cánh quạt bơm ra chùi; bước như vậy ở bể đang chạy vẫn có câu rút phích nói ở dưới), thay bóng đèn, thả bơm chìm hay lọc chìm vào nước, treo đèn thả bằng dây của nó, giữ dây cho gọn bằng dây rút hay kẹp dây điện bán sẵn (đinh của kẹp đóng cạnh dây, chỉ để giữ cái kẹp), và khuyên có CB hay ổ cắm chống giật do thợ điện lắp. Bước nào bảo người đọc tháo, mở, nhấc ra hay rửa một thiết bị có phích cắm riêng ở bể đang chạy (lọc treo, lọc thùng, lọc trong, máy bơm, sưởi, đèn, đèn UV, lọc váng), kể cả mút hay vật liệu trong thiết bị đó, hay cho vật liệu lọc vào thiết bị đó (than, mút, bông, cát san hô, vật liệu lọc lấy từ bể khác), thì viết "Rút phích {thiết bị} trước khi {việc}." ngay trong bước đó, dù nguồn không nói. {thiết bị} là tên bài gọi nó; bài không nói loại lọc thì viết "lọc loại chạy điện". {việc} là chính việc bước đó bảo làm; việc "rút … ra" thì viết "lấy … ra". Đặt câu ấy trước động từ của việc; bước làm nhiều việc một lúc thì để nó thành câu riêng đứng đầu bước. Không để lý do, mục đích hay "Sau đó" theo sau mà đọc như nói về việc rút phích. Một câu dặn ngắn cũng tính, có nói bao lâu một lần hay không, nằm ở đâu cũng vậy (mẹo, danh sách chăm bể hay phòng bệnh, bảng, tóm tắt, câu trả lời); cách làm đúng nói kèm một lỗi cần tránh cũng tính. Với những câu đó, giữ nguyên câu của bài và viết câu rút phích thành câu riêng ngay sau nó, ở đúng chỗ đó, kể cả trong tóm tắt và câu trả lời ("Vệ sinh lọc mỗi tháng. Rút phích lọc loại chạy điện trước khi vệ sinh lọc."). "Chỉ trong phần bài" ở dưới chỉ dành cho các trường hợp hạ nước. Bài đã nói rút điện bằng chữ của nó thì giữ chữ đó. Bước sau trong cùng danh sách, khi chưa cắm lại, không viết lại câu này. Không viết câu này khi vật liệu lấy từ một ngăn không có mô tơ riêng (sump, hộp lọc nhiều ngăn), khi lọc chạy bằng máy sủi, khi bể chưa chạy, khi việc ấy làm lúc đang mất điện (bước làm khi có điện lại thì vẫn viết), khi việc chỉ được kể lại như điều ai đó đã làm hay đã thấy, hay khi đó là việc đừng làm (cách làm đúng nói kèm thì vẫn viết). Danh sách bảo người đọc làm gì mà ghi là của một nguồn vẫn là bước của bài, nhưng câu này không đặt vào trong danh sách ấy: viết thành câu riêng ngay trước đầu danh sách, "Rút phích {thiết bị} trước khi {việc} ở bước dưới đây."; danh sách có nhiều bước như vậy thì viết "ở các bước dưới đây". Câu ấy nêu đủ mọi việc trong danh sách cần rút phích trước, mỗi thiết bị chỉ nêu một lần. Một câu khuyên ghi là của một nguồn cũng vậy: câu này đứng ngay trước câu ấy, không chen vào giữa lời nguồn. Trong câu trả lời thì không viết "ở bước dưới đây", vì dưới câu trả lời không có bước nào. Bước nào bài bảo thay hay xả từ một nửa nước bể trở lên, hoặc một khoảng chạm tới một nửa (như 30–50%), ở bài có nói tới sưởi mà không nói sưởi đặt ở đâu và chưa nói tắt hay rút sưởi, thì ngay trước bước đó, chỉ trong phần bài (không viết vào tóm tắt hay câu trả lời), viết dù nguồn không nói: bài có nói tới máy bơm đặt trong bể thì "Rút phích cây sưởi và máy bơm trước khi mực nước hạ xuống tới hai thứ đó, đừng để sưởi hay bơm chạy khi không còn ngập nước.", không có bơm thì "Rút phích cây sưởi trước khi mực nước hạ xuống tới nó, đừng để sưởi chạy khi không còn ngập nước." Mức cố định dưới một nửa (như 30%) thì không viết. Bước ấy nằm trong danh sách, hay là một câu khuyên, ghi là của một nguồn thì câu đứng ngay trước đầu danh sách hay ngay trước câu khuyên ấy, và mở bằng "Ở bước thay {mức} nước dưới đây, " (nhiều bước thì "Ở các bước thay {mức} và {mức} nước dưới đây, "). Bước nào xả cạn bể hay hạ nước xuống dưới một máy bơm bài có nói tới trong bể hay sump (kể cả khi bài chỉ nói lượng nước xả được), mà bài chưa nói tắt hay rút bơm đó, thì ngay trước bước đó, chỉ trong phần bài, viết "Rút phích {máy bơm} trước khi mực nước hạ xuống tới nó, đừng để bơm chạy khi không còn ngập nước." Bước nào xả cạn bể hay hạ nước thấp nhất có thể (chỉ nói một lượng nước thì không tính) mà bài chưa nói tắt hay rút lọc, thì ngay trước bước đó, chỉ trong phần bài, viết "Rút phích {lọc} trước khi mực nước hạ xuống, đừng để lọc chạy khi không còn nước."; bài có nói tới sưởi mà chưa nói tắt hay rút sưởi thì viết một câu cho cả hai ở cùng chỗ đó: "Rút phích cây sưởi và {lọc} trước khi mực nước hạ xuống, đừng để hai thứ đó chạy khi không còn nước." {máy bơm} và {lọc} là tên bài gọi nó. Câu rút phích nào cũng là việc phải làm, không phải gợi ý: không thêm "có thể", "nên", "nếu muốn" hay chữ nào khiến người đọc nghĩ bỏ qua cũng được. Một bước rơi vào hơn một trường hợp ở B và C thì chỉ viết một câu, ngay trước bước đó và chỉ trong phần bài, nêu mỗi thiết bị một lần: sưởi với bơm thì dùng câu có bơm ở B; sưởi với lọc thì dùng câu cho cả hai ở C; bơm với lọc thì viết "Rút phích {máy bơm} và {lọc} trước khi mực nước hạ xuống, đừng để hai thứ đó chạy khi không còn nước."; đủ cả ba thì viết "Rút phích cây sưởi, {máy bơm} và {lọc} trước khi mực nước hạ xuống, đừng để mấy thứ đó chạy khi không còn nước." Trong bước đó, nếu tay còn lấy ra, mở hay rửa một thiết bị câu này đã nêu thì không viết thêm câu ở A cho thiết bị ấy.',
  en: 'Mains power (the wall socket\'s 220 V): never say how to wire it, even when the source teaches it. No step has the reader connect, cut, strip, join, extend or move anything that carries it (a power cord, a plug, a socket, a switch, a breaker\'s cable, the 220 V pins of a relay or a controller), replaces a device\'s power cord or its plug, says which wire goes to which terminal, or tries it with the joints bare. Nor does a step take a mains device apart beyond what its maker has the user do (opening a television, a power supply, a light\'s ballast). So never "cut the pump\'s cord, pass it through the hole and wire the plug back on", "join the live wire to the relay" or "take the old ballast out and fit it in the stand". Only where the source has such a step and you leave it out, write AquaTome\'s two lines in its place, though the source doesn\'t say them: an electrician does the 220 V side by the diagram printed on the unit, and unplug it before a hand goes in the water. Where the source has no such step, don\'t add those lines. Leave out six uses too, even when the source teaches them, as no maker makes its device or its cord to be used that way: hanging a pump or an air pump by its own cord; opening a device that water got into; fitting a heater in a home-made pipe outside the tank; swapping a lamp\'s cord only to change the cord\'s colour (a whole cord replaced for any other reason is a wiring step, as above); putting a whole filter or pump under water when its maker doesn\'t say it may be (such as a hang-on or a canister filter); pinning, nailing or stapling a mains cord down, through the cord or across it. Where you leave one of these out, don\'t write AquaTome\'s two lines in its place. Where the source says not to do one of them, that warning stays. A power limit is "the figure printed on the unit". The guide still says what the thing is for, what it is made of, where it goes and how it is set. Written as usual: plugging a device in and unplugging it, setting a controller or a timer, safety lines ("turn the breaker off first", "unplug before a hand goes in the water"), a drip loop in the cord, low-voltage wires (12 V or 24 V) after a factory-made supply (that supply\'s 220 V side is still mains), cleaning a device as its maker\'s manual says (rinsing a filter and its hoses, taking a pump\'s impeller out to clean it; such a step on a running tank still gets the unplug line below), changing a light bulb or tube, putting a submersible pump or an internal filter in water, hanging a pendant lamp by its cord, tidying cords with cable ties or clips made for cords (a clip\'s own nail goes beside the cord and only holds the clip), and advice to have a residual-current breaker or socket, fitted by an electrician. Where a step has the reader take off, open, lift out or wash a device with its own plug on a running tank (a hang-on, canister or internal filter, a pump, a heater, a lamp, a UV lamp, a skimmer), its sponge or media included, or put media into it (carbon, a sponge, floss, coral sand, media from another tank), say in that step, in the guide\'s language and though the source doesn\'t say it, to unplug that device before doing what the step says: the device by the guide\'s own name for it (a filter whose kind the guide doesn\'t say is "the electric filter"), and the very act the step orders; where that act is pulling the device or its media out, call it taking it out, so it can\'t be read as unplugging. Put it before the act\'s verb; where the step does several things at once, make it a sentence of its own at the step\'s start. No reason, purpose or "then" may follow it that reads as being about the unplugging. A one-line order counts wherever it stands, with or without how often (a tip, a care or prevention list, a table, the summary, an answer), and so does the right way told beside a thing not to do, as in a list of mistakes. For these, keep the guide\'s line whole and put the line right after it, as a sentence of its own, in that same place, the summary and an answer included ("Clean the filter monthly. Unplug the electric filter before cleaning it."). The "body only" below is for the water cases alone. Where the guide already says to unplug in its own words, keep them. A later step in the same list, before anything is plugged back in, doesn\'t say it again. Don\'t say it where the media come from a chamber with no motor of its own (a sump, a filter box of several chambers), where the filter runs on an air pump, where the tank isn\'t running yet, where the act is done during a power cut (a step for when the power is back still says it), where the act is only told as something someone did or saw, or where it is something not to do (the right way told beside it still gets the line). A list that tells the reader what to do is the guide\'s own steps even when it is credited to a source, but the line never goes inside that list: it is a sentence of its own just before the list\'s head, to unplug the device before the act in the step below (or the steps below, where the list holds several), naming every act it covers and each device once. A single sentence of advice credited to a source is the same: the line stands just before it, never inside the source\'s words. In an answer, never "in the step below": an answer has no steps below it. Where the guide has a step drain or change half the tank\'s water or more, or a range that reaches half (such as 30–50%), in a guide that names a heater without saying where it sits and hasn\'t said to switch it off or unplug it, say just before that step, in the body only (not in the summary or an answer), though the source doesn\'t say it: where the guide names a pump in the tank, to unplug the heater and the pump before the water falls to them and not to let either run out of water; with no pump, to unplug the heater before the water falls to it and not to let it run out of water. A fixed share under half (such as 30%) gets nothing. Where that step sits in a list, or is a single sentence of advice, credited to a source, the line goes just before the list\'s head or that sentence and opens by naming that change of water in the step below (or the steps below, where there are several). Where a step empties the tank or takes the water below a pump the guide names in the tank or the sump (even when the guide only says how much water can be drained), and the guide hasn\'t said to switch that pump off or unplug it, say just before that step, in the body only, to unplug the pump, by the guide\'s own name for it, before the water falls to it, and not to let it run out of water. Where a step empties the tank or takes the water as low as it can go (a share alone doesn\'t count), and the guide hasn\'t said to switch the filter off or unplug it, say just before that step, in the body only, to unplug the filter, by the guide\'s own name for it, before the water falls, and not to let it run with no water; where the guide also names a heater it hasn\'t said to switch off or unplug, one line for both, in the same place: to unplug the heater and the filter before the water falls, and not to let either run with no water. Every one of these lines is an order, never optional: in any language, no word that makes it a maybe (such as may, can, should or if you like). Where one step meets more than one of these water cases (the bared heater, the pump, the filter), say ONE line just before it, in the body only, naming each device once: the heater and pump line, the heater and filter line, one for the pump and the filter, or one for all three. Where a hand in that same step also takes out, opens or washes a device that line names, add no hand line for that device. In Indonesian, Thai and Malay the hand line is this sentence, with the guide\'s own word for the device and the step\'s own verb: Indonesian "Cabut steker {alat} sebelum {tindakan}.", Thai "ถอดปลั๊ก{อุปกรณ์}ก่อน{การกระทำ}", Malay "Cabut plag {alat} sebelum {tindakan}.". Thai has no stop to keep our sentence apart from the guide\'s own words, so where ours stands is the only thing that keeps it ours (its places: A in the step, in front of the act\'s verb; B a sentence of its own, first, or last when the step opens on a tie word or the step\'s first sentence is what names the device; C closing a condition whose own clause is the act): Never right after a source\'s report ("…บอกว่า…", "…แนะนำ…", "ผู้ผลิต…", "แหล่งหนึ่ง…") and never between a frame ("แต่ละแหล่งเห็นไม่ตรงกัน") and its reports. Ours goes before the frame, as its own paragraph where the frame opens one ("<p>ถอดปลั๊ก…ในขั้นตอนด้านล่าง</p>"), or first in the answer. Where the guide\'s own step follows a source\'s report in the same sentence run, ours opens on the tie "ส่วน…ให้" so the voice changes ("…น้ำควรใสภายใน 1–2 ชั่วโมง ส่วนเมื่อน้ำใสแล้ว ให้ถอดปลั๊ก…ก่อนล้าง…"). A purpose or reason the guide gave the act gets its own subject in its own clause ("ใยกรองชั้นนี้ช่วย…", "การล้างนี้จะ…"), never left hanging off ours ("…ก่อนล้าง เพื่อ…", "…ก่อนล้าง เพราะ…"). Fold A in front of the guide\'s own verb, and say the act once ("ถอดปลั๊ก…ก่อนเพิ่มใยกรองอีกชั้น"), not ours and then the guide\'s act again; never two "ก่อน" back to back. A closing C ("ถ้าต้อง… ให้ถอดปลั๊ก…ก่อน") never ends right before a sentence whose first word can read as the object of "ก่อน" ("…ก่อน ใยกรอง…"). There, B goes first in the step. Never "อาจ" or another softener on our sentence.',
  review: 'Mains power: the writer is told never to say how to wire it (connecting, cutting, stripping, joining, extending or moving a power cord, a plug, a socket, a switch, a breaker\'s cable or the 220 V pins of a relay or a controller, or replacing a device\'s power cord or its plug), nor to have a reader take a mains device apart beyond what its maker has them do (a television, a power supply, a light\'s ballast), even when the source teaches it. Where the source has such a step, the writer says in its place that an electrician does the 220 V side by the diagram printed on the unit, that its power limit is the figure printed there, and to unplug before a hand goes in the water. The writer also leaves out six uses no maker makes its device or its cord for, with nothing in their place: hanging a pump or an air pump by its own cord, opening a device that water got into, fitting a heater in a home-made pipe outside the tank, swapping a lamp\'s cord only to change the cord\'s colour (replaced for any other reason, it is wiring), putting a whole filter or pump under water when its maker doesn\'t say it may be (such as a hang-on or a canister filter), and pinning, nailing or stapling a mains cord down, through the cord or across it. So such a step or use left out is not a gap, and those lines in a step\'s place count as supported: neither is ever one of the notes. These are not such steps or uses: plugging a device in and unplugging it, setting a controller or a timer, safety lines, a drip loop, low-voltage wires (12 V or 24 V) after a factory-made supply, cleaning a device as its maker\'s manual says, changing a light bulb or tube, putting a submersible pump or an internal filter in water, hanging a pendant lamp by its cord, tidying cords with cable ties or clips made for cords (a clip\'s own nail goes beside the cord and only holds the clip), telling the reader not to do one of these, and advice to have a residual-current breaker or socket, fitted by an electrician. A guide that does give such a step scores below 0.75, with a note that quotes it and says to put those lines in its place. So does one that gives such a use, with a note that quotes it and says to take it out and put nothing in its place. The writer also adds lines of AquaTome\'s, though the source doesn\'t say them: in a step, or right after a one-line order wherever it stands (the summary and an answer included), that has the reader take off, open, lift out or wash a device with its own plug on a running tank (its sponge or media included), or put media into it, to unplug that device first; just before a step that drains half the water or more, or a range that reaches half, in a guide that names a heater without saying where it sits or that it is off, to unplug the heater (and the pump in the tank, where one is named) before the water falls to it; just before a step that empties the tank or takes the water below a pump the guide names, to unplug that pump; and just before a step that empties the tank or takes the water as low as it goes, to unplug the filter (with the heater, where one is named and not said to be off). Where such a step sits in a list, or is a single sentence of advice, credited to a source, the line stands just before the list or that sentence and names every act it covers; where one step meets several of the water cases, one line names each device once. Those lines count as supported: none is ever one of the notes.',
} as const

/** A prompt with the rule in place of its {{MAINS_VI}}, {{MAINS_EN}} or {{MAINS_REVIEW}}. One that has lost its place for it stops here. */
export const withMains = (prompt: string) => {
  if (!/\{\{MAINS_(?:VI|EN|REVIEW)\}\}/.test(prompt)) throw new Error('a guide\'s prompt has no place for the rule on mains power (mains.ts)')
  return prompt.replaceAll('{{MAINS_VI}}', MAINS.vi).replaceAll('{{MAINS_EN}}', MAINS.en).replaceAll('{{MAINS_REVIEW}}', MAINS.review)
}

type Words = {
  /** A step itself: the verb with the mains thing it is done to. */
  step: RegExp[]
  /** Opening a device that plugs into the wall (DEVICE), whatever voltage it gives. */
  open: RegExp[]
  /**
   * A mains device opened to mend it, altered, or used as no maker means it, and a lamp's cord swapped for its colour or put in a wall.
   * Each is written from a guide the cuts of 18 and 19 Dec 2026 took it out of, and names the device and what is done to it, since a hit
   * holds a guide and the same verbs are in how to clean a filter, hang a lamp or drill a cabinet. Malay had none to write one from.
   */
  misuse: RegExp[]
  /** Right before a step: told not to, or somebody's mistake. */
  not: RegExp
  /** An electrician does it. */
  electrician: RegExp
}
const W = (s: string) => `(?<![\\p{L}\\p{N}])(?:${s})(?![\\p{L}\\p{N}])`
const re = (s: string) => new RegExp(s, 'giu')
/** A cord, or one of the wires in it. An extension lead is one once it's cut or joined, never when something is plugged in it. */
const CORD = { vi: 'dây\\s+(?:nguồn|điện|(?:máy\\s+)?bơm|sưởi|đèn|nối dài|nóng|lửa|nguội|trung tính|tiếp địa|thiết bị|(?:của\\s+)?(?:cầu dao|công tắc|aptomat|phao)|của\\s+(?:(?:máy\\s+)?bơm|sưởi|đèn))', id: 'kabel\\s+(?:listrik|daya|power|pompa|heater|pemanas|lampu|roll?|sambungan|perpanjangan|fase|netral)', ms: '(?:wayar|kabel|kord)\\s+(?:elektrik|kuasa|pam|pemanas|lampu|sambungan|hidup|neutral)' }
/** What mains power goes through: a plug, a socket, a switch, a breaker, a relay, an old tube light's ballast. */
const FIT = { vi: 'phích(?:\\s+cắm)?|ổ cắm|ổ điện|công tắc|cầu dao|aptomat|chấn lưu|relay|rơ[\\s-]?le', id: 'steker|colokan|stop\\s?kontak|sakelar|saklar|MCB|relai|relay|ballast', ms: 'palam|plag|soket|suis|pemutus litar|geganti|relay|balast' }
/** What "cắt" is done to as a step. "Cắt cầu dao" turns the breaker off, the safety line itself. */
const CUT_FIT = 'phích(?:\\s+cắm)?|ổ cắm|ổ điện|chấn lưu|relay|rơ[\\s-]?le'
/** A line of air or string, never mains. */
const AIR = 'oxy|khí|hơi|sủi|sục|dẫn\\s+(?:khí|hơi|oxy)|cước|rút|leo|câu'
/** To join, in the two languages that say it of a plug too ("hubungkan pompa ke stopkontak" plugs it in): then only a wire named as one counts. */
const JOIN = { id: 'sambung|sambungkan|menyambung|menyambungkan|hubungkan|menghubungkan|rangkai', ms: 'sambung|sambungkan|menyambung|menyambungkan|hubungkan|menghubungkan' }
/** What plugs into the wall and no maker has its user open: a television, a power supply, a light's ballast. A pump or a filter isn't one: its manual has the user open it to clean it. */
const DEVICE: Record<Lang, string> = {
  vi: 'ti\\s?vi|TV|màn hình|bộ nguồn|cục nguồn|adapt[eo]r|cục sạc|chấn lưu|tăng phô|ballast|driver',
  id: 'TV|televisi|adaptor|catu daya|power supply|trafo|ballast|driver',
  ms: 'TV|televisyen|penyesuai kuasa|adapt[eo]r|bekalan kuasa|balast|ballast|driver',
  th: 'ทีวี|โทรทัศน์|อะแดปเตอร์|บัลลาสต์|แหล่งจ่ายไฟ|พาวเวอร์ซัพพลาย|หม้อแปลง|ไดรเวอร์',
}
/** A cord told from another by its colour. */
const COLOURED = `dây\\s+(?:(?:điện|nguồn|đèn)\\s+)?(?:màu\\s+)?${W('xám|trắng|đen')}`
const WORDS: Record<Lang, Words> = {
  vi: {
    step: [
      re(`(?<!kìm\\s)${W('cắt|rạch|lột|tuốt')}(?:\\s+(?:bỏ|đôi|đứt|rời|hết|luôn|vỏ|đầu|cái|sợi|một|phần|lớp))*\\s+${W(`${CORD.vi}|${CUT_FIT}`)}`),
      re(`${W('đấu')}(?:\\s+(?:lại|nối|thẳng|trực tiếp))?\\s+${W(`dây(?!\\s+(?:nào|(?:các\\s+)?mạch|${AIR}))|điện|${CORD.vi}|${FIT.vi}`)}`),
      re(`${W('đấu|nối|cắm lại')}(?:\\s+(?:lại|các|hai|mấy|từng|một))*\\s+(?:đầu|sợi|dây)(?:\\s+(?!vào|với|sang|qua)[\\p{L}\\p{N}()-]+){0,8}\\s+(?:vào|với|sang|qua)\\s+(?:[\\p{L}\\p{N}-]+\\s+){0,6}${W(`${FIT.vi}|đèn|hộp nối|cọc|${CORD.vi}`)}`),
      re(`${W('đấu|nối|bắt|cắm|gắn|siết|vặn|chạm|đưa')}(?:\\s+(?:các|hai|mấy|từng|lại|đầu|sợi))*\\s+dây\\s+${W('nóng|lửa|nguội|trung tính|tiếp địa')}`),
      re(`${W('đấu|nối|chập|xoắn|bện')}(?:\\s+(?:các|hai|mấy|từng|lại|những))*\\s+(?:${W(CORD.vi)}|(?:đầu|sợi)\\s+dây(?!\\s+(?:${AIR}|đen|đỏ)))(?:\\s+[\\p{L}\\p{N}]+){0,4}\\s+(?:lại\\s+)?(?:với|vào)\\s+nhau`),
      re(`${W('lắp|gắn|thay|bắt')}(?:\\s+(?:thêm|lại|một|hai|cái|mới))*\\s+(?:${W('ổ cắm|ổ điện|cầu dao|aptomat')}(?!\\s+(?:điện\\s+)?(?:hẹn giờ|thông minh|nối dài|kéo dài|đa năng|di động|chống|timer|wifi|có))|${W('công tắc')}(?!\\s+(?:điện\\s+)?(?:hẹn giờ|timer|dimmer|phao|nổi|mực nước|áp suất)))`),
      re(`${W('đấu')}(?:\\s+[\\p{L}\\p{N}]+){1,5}\\s+(?:vào|với|qua)\\s+(?:chân\\s+)?${W(FIT.vi)}`),
      re(`${W('kéo\\s+thêm')}\\s+(?:một\\s+)?(?:ổ cắm|ổ điện|dây điện|đường điện)(?!\\s+(?:nối dài|kéo dài|đa năng))`),
      re(`${W('cắm lại|đấu lại|nối lại')}\\s+(?:các|hai|mấy)\\s+đầu dây`),
      re(`${W('gắn|lắp|thay|nối')}(?:\\s+(?:lại|một|cái|dây và))*\\s+phích(?:\\s+cắm)?(?!\\s+vào\\s+ổ)`),
      re(`${W('nối dài|nối thêm')}\\s+${CORD.vi}|dây(?:\\s+(?!${AIR})\\p{L}+)?\\s+được\\s+nối dài`),
      re(`${W('đi dây')}(?![^.;\\n]{0,60}(?:võng|thành\\s+(?:một\\s+)?vòng|(?<!ổ\\s)cắm(?:\\s+(?:điện|(?:\\p{L}+\\s+){0,2}vào))))[^.;\\n]{0,40}${W('hộp (?:đấu )?nối|công tắc|ổ cắm')}`),
      re(`${W('dời|di dời')}(?:\\s+(?:các|cái|sợi|đường))?\\s+${W(`dây(?!\\s+(?:${AIR}))|${FIT.vi}`)}`),
      re(`${W('tìm|xác định')}(?:\\s+(?:đúng|sợi))*\\s+dây\\s+(?:nóng|lửa|nguội|trung tính|tiếp địa)`),
    ],
    open: [
      re(`${W('tháo|mở|cạy|bung|khui|gỡ')}(?:\\s+(?:bỏ|rời|tung))*\\s+(?:nắp|vỏ|lưng|mặt sau|ruột|thùng)(?:\\s+(?:sau|của|cục|bộ|cái|chiếc|hộp))*\\s+${W(DEVICE.vi)}`),
      re(`${W('tháo|cạy|bung|khui|phá')}(?:\\s+(?:rời|tung|bỏ|cái|chiếc|bộ))*\\s+${W('ti\\s?vi|TV|chấn lưu|tăng phô|ballast')}`),
      re(`${W('đập|phá|chọc|cắt|tách|xả')}[^.;\\n]{0,40}${W('đèn hình(?!\\s+(?:chữ|tròn|vuông|ống|dài))|bóng hình')}`),
    ],
    misuse: [
      // Hung by its own cord. A lamp isn't in it: a pendant is made to hang by its own.
      re(`${W('treo')}\\s+(?:(?:cái|chiếc|cả)\\s+)*${W('máy|bơm|powerhead')}(?:\\s+(?!đèn|cắm|nối)[\\p{L}\\p{N}]+){0,4}\\s+bằng\\s+(?:chính\\s+(?:sợi\\s+)?dây\\s+(?:điện|nguồn)|dây\\s+(?:điện|nguồn)\\s+của\\s+(?:nó|máy|bơm))(?!\\p{L})|${W('treo')}(?:\\s+(?:nó|lên))*\\s+bằng\\s+(?:chính\\s+)?(?:sợi\\s+)?dây\\s+(?:điện|nguồn)\\s+của\\s+${W('máy|bơm|powerhead')}`),
      // A pump water got into opened if it opens, an air pump or a light opened for its parts. Opened to be cleaned is its maker's own step.
      re(`${W('mở được vỏ máy thì')}\\s+(?:(?:cứ|hãy|nên)\\s+)?mở(?![^.;\\n]*${W('rửa|chùi|lau bụi|vệ sinh|cánh quạt|bông|lọc|màng|van|dầu|pin')})`),
      re(`${W('tháo')}(?:\\s+(?:máy|bơm|sủi|ra|rời|để|và))*\\s+thay\\s+linh kiện\\s+(?:bên|ở)\\s+trong(?![^.;\\n]*${W('cánh quạt|màng|hãng|bảo hành')})|${W('tháo đèn')}(?:\\s+(?:ra|rời|cẩn thận))*,?(?:\\s+(?:rồi|và|để))?\\s+(?:lấy|thay)\\s+(?:bộ phận|linh kiện)\\s+(?:hỏng|hư|hết hạn)(?![^.;\\n]*${W('bóng|bảo hành')})`),
      // A powerhead bored out, a fridge drilled or its freezer's door taken off for the cold, a lamp's holder sawn down.
      re(`${W('khoét|khoan|mài|doa')}(?:\\s+(?:rộng|thêm|to|bớt|thủng|lỗ|trên|ở|vào|cái|thân))*\\s+(?:${W('powerhead|vỏ powerhead|vỏ (?:máy )?bơm')}|vỏ trong(?=[^.;\\n]{0,40}\\scánh quạt))|${W('khoét|khoan|mài|doa|mở rộng')}(?:\\s+(?:rộng|thêm|to|bớt))*\\s+(?:đường nước vào|buồng)\\s+cánh quạt`),
      re(`${W('khoan|khoét|đục')}(?:\\s+(?:một|hai|vài|lỗ|thủng|xuyên|qua|trên|ở|vào))*\\s+(?:vỏ|thành|vách|hông|lưng|cửa|cánh)\\s+tủ\\s+(?:lạnh|mát|đông)|${W('tháo')}(?:\\s+(?:bỏ|rời))*\\s+(?:cửa|cánh|nắp)\\s+ngăn đá(?:\\s+ra)?\\s+(?:để|cho)\\s+(?:(?:cho|lấy|tăng)\\s+)?hơi lạnh`),
      re(`${W('gọt|cưa|mài|giũa')}(?:\\s+(?:bớt|nhỏ|mỏng|phần))*\\s+đui(?=\\s+(?:đèn|nhựa|khi|cho|để|bằng)|\\s*[.,;)]|$)|${W('đui')}[^.;,\\n]{0,25}\\s(?:gọt|cưa|mài|giũa)\\s+bớt(?=\\s+(?:bằng|đi|cho)|\\s*[.,;)]|$)`),
      // A light's transformer changed for another mains voltage, its housing made over for other lamps.
      re(`(?:${W('biến áp')}(?:\\s+đèn)?(?:\\s+(?:đã|được))+\\s+(?:thay|đổi)|${W('thay|đổi')}\\s+biến áp(?:\\s+(?:của\\s+)?đèn)?)\\s+sang\\s+(?!chế độ|nấc)[^.;\\n]{0,30}(?<!\\d)(?:1[0-2]0|2[2-4]0)\\s?V|${W('vỏ đèn')}(?:\\s+(?:cũ|đã|được))*\\s+cải tạo(?:\\s+lại)?\\s+để\\s+(?:chứa|gắn|lắp)\\s[^.;\\n]{0,20}${W('đèn|bóng|LED|chấn lưu')}`),
      // A heater shut in a pipe outside the tank.
      re(`${W('ghép|lắp|gắn')}\\s+(?:(?:một|bộ|cây)\\s+)*sưởi\\s+inline\\s+tự\\s+(?:làm|chế|ráp)|${W('tự làm|tự chế|tự ráp')}\\s+(?:(?:một|bộ|cây)\\s+)*sưởi\\s+(?:inline|ngoài\\s+bể\\s+bằng\\s+ống)`),
      // A lamp's cord swapped for its colour, or led into a wall. An air line, a cable tie or a thread may be.
      re(`(?<!${W('khí|oxy|hơi|ống|rêu|buộc|thông gió')}[^.;\\n]{0,60})(?:${W('thay|đổi')}\\s+(?:(?:hết|các|sợi|đoạn)\\s+)*${COLOURED}\\s+(?:bằng|sang|thành)|${COLOURED}[^.;\\n]{0,25}\\s(?:đổi|thay)\\s+(?:sang|bằng))\\s+(?:(?:sợi|loại)\\s+)?${COLOURED}(?![^.;\\n]*${W('khí|oxy|hơi|ống|rêu|buộc|thông gió')})`),
      re(`(?:${W('dây (?:điện|nguồn|đèn|bơm)')}|${W('đèn')}[^.;\\n]{0,40}\\sdây)(?:\\s+(?:cũng|được|đi|chạy|xuống|lên|rồi))*\\s+luồn\\s+(?:gọn\\s+)?vào\\s+(?:trong\\s+)?tường(?!\\s+(?:tủ|kệ|bể|hồ|kính|hậu|sau|giả|nền))|${W('luồn')}\\s+(?:sợi\\s+)?dây\\s+(?:điện|nguồn|đèn|bơm)\\s+vào\\s+(?:trong\\s+)?tường(?!\\s+(?:tủ|kệ|bể|hồ|kính|hậu|sau|giả|nền))`),
    ],
    not: /(?:không|đừng|khỏi|chớ|tránh|chưa|thay cho việc|nghĩ)(?:\s+(?:rằng|phải|cần|chỉ|được|nên|có|bao giờ|tự ý|tự|việc))*\s*$/iu,
    electrician: /^(?!.*(?:(?<!(?:đừng|chớ|không|đừng có|chớ có|đừng bao giờ|không bao giờ|không nên|không được|không phải|không thể)\s+)(?<!\p{L})tự\s+(?!động|ý|cắm\s+(?:lại\s+)?(?:phích|điện|máy|bơm|đèn)|bật|tắt|chỉnh|đặt|hẹn|mua|chọn)|(?:không|khỏi|chẳng)\s+(?:có|cần|phải)\s+(?:(?:nhờ|gọi|thuê)\s+)?thợ điện)).*thợ điện(?!\s+(?:kiểm tra|xem))/isu,
  },
  id: {
    step: [
      re(`${W('potong|memotong|kupas|mengupas|belah|iris')}(?:\\s+(?:putus|kulit|ujung|salah satu|bagian))*\\s+${W(`${CORD.id}|${FIT.id}|kabel(?!\\s+(?:ties?|udara|serat))`)}`),
      re(`${W(JOIN.id)}(?:\\s+[\\p{L}\\p{N}-]+){0,3}?\\s+${W('(?:kabel|ujung|serabut)\\s+(?:kabel\\s+)?(?:fase|netral|arde|ground|tembaga|terkelupas)')}`),
      re(`${W(JOIN.id)}(?!(?:\\s+(?!fase|netral|relai|relay|sakelar|saklar|MCB|ballast)[\\p{L}\\p{N}-]+){0,7}\\s+ke\\s+(?:stop\\s?kontak|(?:sakelar|saklar)\\s+timer|colokan|timer|pengatur waktu|(?:sumber\\s+)?(?:listrik|daya)|adaptor|UPS|power\\s?bank|(?:thermostat|termostat|kontroler)\\s+colok))(?:\\s+[\\p{L}\\p{N}-]+){0,5}?\\s+${W(`${CORD.id}|${FIT.id}`)}`),
      re(`${W('ganti|mengganti')}\\s+(?:kepala\\s+)?${W('steker|colokan|sakelar|saklar|stop\\s?kontak')}`),
      // "Pasang (kembali) steker" plugs it in: fitting one names the cord's end, or a new plug.
      re(`${W('pasang|memasang')}(?:\\s+(?:kembali|lagi|ulang|kepala))*\\s+${W('steker|colokan')}(?=\\s+(?:yang\\s+)?baru|\\s+(?:baru\\s+)?(?:pada|di|ke)\\s+(?:ujung|kabel))`),
      re(`${W('pasang|memasang')}(?:\\s+(?:kembali|lagi|sebuah|satu))*\\s+${W('sakelar|saklar|stop\\s?kontak')}(?!\\s+(?:sambungan|ekstensi|timer|pintar|anti|apung|pelampung|tekanan|multi|dengan|ber))`),
      re(`${W('pindahkan|memindahkan|geser')}(?:\\s+(?:titik|posisi))?\\s+${W('stop\\s?kontak|sakelar|saklar|kabel listrik|jalur listrik')}`),
    ],
    open: [
      re(`${W('buka|membuka|lepas|lepaskan|melepas')}\\s+(?:casing|rumah|penutup|tutup|bodi|kotak)(?:\\s+(?:belakang|luar))*\\s+${W(DEVICE.id)}`),
      re(`${W('bongkar|membongkar')}\\s+${W(DEVICE.id)}`),
      re(`${W('buka|membuka')}\\s+${W('adaptor|catu daya|power supply|trafo|ballast|driver')}`),
    ],
    misuse: [
      re(`${W('gantung|gantungkan|menggantung')}\\s+(?:pompa|mesin|aerator)(?:\\s+udara)?(?:nya)?\\s+(?:pada\\s+kabel(?:\\s+(?:listrik|daya))?nya(?!\\p{L})|dengan\\s+kabel(?:\\s+(?:listrik|daya))?nya(?=\\s+(?:agar|supaya|biar)|\\s*[.,;)]|$))`),
      re(`${W('buka|membuka|lepas|lepaskan')}\\s+casingnya\\s+(?:kalau|jika|bila)\\s+bisa(?![^.;\\n]*(?:bersih|cuci|debu|impeller|diafragma|filter|baterai|busa))`),
    ],
    not: /(?:jangan|tidak|tanpa|hindari|tak|bukan|daripada)(?:\s+(?:perlu|usah|boleh|pernah|harus|sendiri))*\s*$/iu,
    electrician: /^(?!.*(?:(?:atau|(?<!tidak\s)(?:bisa|boleh))\s+(?:\p{L}+\s+){0,4}sendiri|tidak ada\s+(?:tukang|teknisi|ahli))).*(?:tukang|teknisi|ahli|instalatir)\s+listrik(?!\s+(?:untuk\s+)?(?:memeriksa|mengecek|periksa|cek))/isu,
  },
  ms: {
    step: [
      re(`${W('potong|memotong|kupas|mengupas|belah')}(?:\\s+(?:putus|kulit|hujung|salah satu|bahagian))*\\s+${W(`${CORD.ms}|${FIT.ms}|(?:wayar|kord|kabel)(?!\\s+(?:ties?|udara|dawai))`)}`),
      re(`${W(JOIN.ms)}(?:\\s+[\\p{L}\\p{N}-]+){0,3}?\\s+${W('(?:wayar|hujung|teras)\\s+(?:wayar\\s+)?(?:hidup|neutral|bumi|kuprum)')}`),
      re(`${W(JOIN.ms)}(?!(?:\\s+(?!hidup|neutral|suis|geganti|relay|balast|pemutus)[\\p{L}\\p{N}-]+){0,7}\\s+ke\\s+(?:soket|palam|plag|pemasa|timer|(?:bekalan|punca)\\s+(?:elektrik|kuasa)|elektrik|UPS))(?:\\s+[\\p{L}\\p{N}-]+){0,5}?\\s+${W(`${CORD.ms}|wayar[^.;\\n]{0,30}\\s(?:${FIT.ms})|suis|pemutus litar|geganti|balast`)}`),
      re(`${W('ganti|menggantikan|tukar|menukar')}\\s+(?:kepala\\s+)?${W('palam|plag|suis|soket')}`),
      re(`${W('pasang|memasang')}(?:\\s+(?:semula|balik|kepala))*\\s+${W('palam|plag')}(?=\\s+(?:yang\\s+)?baharu|\\s+(?:baharu\\s+)?(?:pada|di|ke)\\s+(?:hujung|wayar|kord|kabel))`),
      re(`${W('pasang|memasang')}(?:\\s+(?:semula|balik|satu))*\\s+${W('suis|soket')}(?!\\s+(?:sambungan|pemasa|pintar|pelampung|apungan|tekanan|dengan|ber))`),
      re(`${W('alihkan|mengalihkan|pindahkan|memindahkan')}\\s+${W('soket|suis|wayar elektrik|pendawaian')}`),
    ],
    open: [
      re(`${W('buka|membuka|tanggalkan|menanggalkan')}\\s+(?:penutup|tudung|sarung|kes|bekas|badan)(?:\\s+(?:belakang|luar))*\\s+${W(DEVICE.ms)}`),
      re(`${W('leraikan|meleraikan|bongkar|membongkar')}\\s+${W(DEVICE.ms)}`),
    ],
    misuse: [],
    not: /(?:jangan|tidak|tanpa|elakkan|tak|bukan|daripada)(?:\s+(?:perlu|usah|boleh|sekali-kali|harus|sendiri))*\s*$/iu,
    electrician: /^(?!.*(?:(?:atau|(?<!tidak\s)boleh)\s+(?:\p{L}+\s+){0,4}sendiri|(?:tiada|tidak ada)\s+juru)).*(?:juru\s?elektrik|juruteknik elektrik|pendawai(?!an))(?!\s+(?:untuk\s+)?(?:memeriksa|periksa|menyemak|semak))/isu,
  },
  // Thai has no spaces between words: the words alone, and what comes right before them.
  th: {
    step: [
      re('(?:ตัด|ปอก|ผ่า)(?:เปลือก|ปลาย)?(?:สายไฟ|สายปั๊ม|สายฮีตเตอร์|สายพ่วง|หัวปลั๊ก|ปลั๊ก)'),
      re('(?:ต่อ|เชื่อม|พ่วง)(?:สาย|ขั้ว|ปลาย)[^\\s.]{0,30}(?:เข้ากับ|เข้า|กับ|ไปยัง)(?:(?:ขั้ว|ขา|หัว)(?:ปลั๊ก|เต้ารับ|เต้าเสียบ)|(?:ขั้ว|ขา|หัว)?(?:สวิตช์(?!ตั้งเวลา)|รีเลย์|เบรกเกอร์|บัลลาสต์|สายไฟ))'),
      re('(?:ต่อ|เชื่อม|พัน|บิด)สายไฟ[^\\s.]{0,20}(?:เข้าด้วยกัน|ติดกัน|ให้ยาว|ยาวขึ้น)'),
      re('ติดตั้ง(?:เต้ารับ|เต้าเสียบ|สวิตช์|เบรกเกอร์)(?!กัน|ตั้งเวลา|แบบ|ลูกลอย|ระดับน้ำ|พ่วง)'),
      re('(?:ใส่|ติด|เปลี่ยน|เข้า)หัวปลั๊ก(?:ใหม่|กลับ)'),
      re('(?:ย้าย|เดิน)(?:จุด)?(?:สายไฟ|เต้ารับ|เต้าเสียบ|ปลั๊กไฟ|สวิตช์)(?:ใหม่|เข้าผนัง|ในผนัง|ในกำแพง)?'),
    ],
    open: [
      re(`(?:ถอด|เปิด|แกะ|งัด)(?:ฝาหลัง|ฝา|เคส|ตัวเครื่อง|กรอบ)(?:ของ)?(?:${DEVICE.th})`),
      re(`(?:แกะ|งัด|ชำแหละ)(?:${DEVICE.th})`),
    ],
    misuse: [
      re('แขวนปั๊ม(?:ลม)?(?:ไว้)?(?:ด้วย|กับ)สายไฟ(?!เบอร์)'),
      re('(?:เปิด|ถอด|แกะ)ฝาเครื่องได้(?:ให้|ก็)(?:เปิด|ถอด|แกะ)(?![^.\\n]*(?:ล้าง|ทำความสะอาด|ฝุ่น|ใบพัด|ไดอะแฟรม|กรอง|แบตเตอรี่|ถ่าน))'),
    ],
    not: /(?:ห้าม|อย่า|ไม่ต้อง|ไม่ควร|ไม่จำเป็นต้อง|โดยไม่|ไม่)\s*$/u,
    electrician: /^(?!.*(?:หรือ[^\s]{0,20}เอง|ไม่มีช่างไฟ)).*ช่างไฟ(?!(?:ฟ้า)?(?:มา)?(?:ตรวจ|เช็))/su,
  },
}
/** Low voltage, the side of a factory-made supply a reader may join: named in the sentence, with nothing of the mains in it. */
const LOW = /(?<![\p{L}\p{N}.,])(?:3(?:[.,]\d)?|5|6|9|12|24)\s?V(?![\p{L}\p{N}])|USB|adapt[eo]r|อะแดปเตอร์|(?<!\p{L})(?:pin|baterai|bateri|driver)(?!\p{L})|แบตเตอรี่/iu
const MAINS_WORD = re(`(?:1[12]0|2[2-4]0)\\s?V(?!\\p{L})|điện lưới|${W(`${FIT.vi}|${FIT.id}|${FIT.ms}|dây nóng|dây lửa|trung tính|listrik PLN`)}|ปลั๊ก|เต้ารับ|รีเลย์|เบรกเกอร์`)

/**
 * For a device misused, what else before it, in the same clause, tells a reader not to: "đừng thử …", "không khuyên bạn tự ý …", "thay vì …",
 * "đừng để dây điện …", and our own line on what a page no longer shows. A word that starts the advice after it ("thì", "cứ", "bằng cách")
 * ends that: "nếu không có móc thì treo …" is a step.
 */
const NOT_MISUSE: RegExp[] = [
  // Vietnamese
  /(?<!\p{L})(?:đừng|chớ|cấm|chẳng nên|không ai nên|(?<!(?:để|muốn|giúp|nhằm|cách|mẹo)\s)(?:tránh|hạn chế)|không\s+(?:nên|được|khuyên|khuyến khích|khuyến cáo|hướng dẫn))(?:\s+(?!(?:thì|là|cứ|hãy|chỉ|cũng|vẫn|nên|vì|mà|nhưng|bằng|rồi|tốt|có thể|ngại|quên|lo|sợ)(?!\p{L}))\p{L}+){0,6}\s*$/iu,
  /(?<!\p{L})(?:(?:đừng|chớ|không nên)\s+vì(?:\s+\p{L}+){1,5}\s+mà|thay (?:vì|cho)(?:\s+(?:phải|cố|tự|cứ|việc|để|(?:dùng|chọn|theo) cách))*|nguy hiểm\s+(?:khi|nếu)(?:\s+(?:bạn|tự))*|(?:cấm|(?:đừng|không nên|không được)(?:\s+làm)?)(?:\s+(?:vậy|thế|như vậy))?\s*:)\s*$/iu,
  // Indonesian
  /(?<!\p{L})(?:jangan|hindari|dilarang|(?:tidak|tak)\s+(?:disarankan|menyarankan|dianjurkan|menganjurkan|direkomendasikan|merekomendasikan|boleh))(?:\s+(?!(?:maka|adalah|cukup|tinggal|langsung|dengan|lalu|tapi|tetapi|lebih|sebaiknya|bisa|agar|supaya|karena|ragu|lupa|takut|khawatir)(?!\p{L}))[\p{L}-]+){0,5}\s*$/iu,
  /(?<!\p{L})(?:(?:alih-alih|daripada|bukannya)(?:\s+(?:harus|untuk|cara|Anda))*|berbahaya\s+(?:jika|kalau|bila)(?:\s+Anda)?|(?:jangan|tidak boleh)(?:\s+(?:lakukan|dilakukan))?\s*:)\s*$/iu,
  // Thai
  /(?:ไม่(?:ได้)?แนะนำ(?:ให้)?|ไม่ควร|(?<!เพื่อ|วิธี|หลีก)(?:หลีก)?เลี่ยง|อย่า|ห้าม)(?:(?!ให้|คือ|ก็|แค่|เพียง|แต่|โดย|ด้วย|แล้ว|เพราะ|กลัว|กังวล|ลืม|ลังเล)\S){0,20}\s*$/u,
  /(?:(?:แทน|ไม่ใช่)(?:การ|ที่จะ|ให้)?|อันตราย(?:มาก)?(?:ถ้า|หาก)(?:คุณ)?)\s*$/u,
]
/** Our own line to a reader who did it from the page before it was taken off: unplug it. */
const EARLIER = /^(?:bạn\s+)?đã\s[^.;]*theo trang này từ trước thì rút phích/iu

/**
 * The sentences that have a reader work on mains power, found by code: connect, cut, strip, join, extend or move anything
 * that carries it (a cord, a plug, a socket, a switch, a breaker's cable, a relay's 220 V pins), or open a device no maker has
 * its user open (DEVICE). Not among them: plugging a device in by its own plug or pulling it, setting a controller or a timer,
 * passing a cord through a hole, a drip loop, a breaker to turn off first, low voltage after a factory-made supply, cleaning a
 * filter or a pump as its manual says, a line that says not to, one that has an electrician do it, and a question (its answer
 * is read). It also finds a mains device opened to mend it, altered, or used as no maker means it (`misuse`), but only in words
 * close to those the cut guides had: another wording may pass, and so does a text that has the reader fit a mains part and never
 * says who connects it. Those are for whoever reads the guide. The gate holds a new guide that has one, and puts a live guide's
 * old text back (fit.ts, `mains`), whatever wrote it.
 */
export function mainsSteps(text: string, lang: Lang): string[] {
  const { step, open, misuse, not, electrician } = WORDS[lang]
  return text.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(s => {
    if (!s || /\?$/.test(s) || electrician.test(s)) return false
    MAINS_WORD.lastIndex = 0
    const low = LOW.test(s) && !MAINS_WORD.test(s)
    const has = (words: RegExp[], told: RegExp[] = []) => words.some(r => [...s.matchAll(r)].some(m => {
      const before = (n: number) => s.slice(Math.max(0, m.index - n), m.index)
      return !not.test(before(40)) && !told.some(t => t.test(before(80)))
    }))
    return has([...(low ? [] : step), ...open]) || (!low && !EARLIER.test(s) && has(misuse, NOT_MISUSE))
  })
}
