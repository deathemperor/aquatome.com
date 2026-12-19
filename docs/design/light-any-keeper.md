# Love Ecology light, for any keeper who owns one

iOS, the Đèn tab, and the tank's page in the app and on the website (section 8). Drawn on 18 December 2026 from the app lead's brief. Nothing is built and nothing has been sent to anyone's light; it stays behind a switch that is off until the owner says yes. Today the light's card (`LoveEcologyCard`, `apps/ios/AquaTome/Lights/LoveEcology.swift`) is the owner's account's alone.

![The way through, light: the row on Đèn, before trying, sending, the question, a first no, a second no, and the light kept](img/light-any-keeper.webp)

![Bluetooth off, not allowed and missing; the first Tắt; and the row, the try, the question and the card in dark](img/light-any-keeper-more.webp)

![The largest text: the row, before trying, sending, the question, a second no and the card, each drawn whole](img/light-any-keeper-ax5.webp)

The screen's schedule bar, pinned above the tab bar, is left out of the drawings. It stays.

## 1. What every word here rests on

The app broadcasts a command and hears nothing back ([what is known of the light](../research/aquarium-device-control.md)). So:

- **Never say** the light took a command, is on, is off or is a colour. Say what this phone sent, and when.
- **The keeper's eyes are the only test.** The app asks, and believes the answer.
- **Another light of the same kind in range may change too**, and the app can't tell. The keeper reads that before the first send.
- **The app can't put the old colour back**: it doesn't know it. So the words don't promise a change "for a moment"; they say where to change it back.

## 2. The way through

Orange and blue below are a first try's. Each page names the sheet's **next** colour, whichever it is (after the table).

| Step | Words | What it does |
| --- | --- | --- |
| **1. The way in** | **`Đèn Love Ecology`** · `Đổi màu và độ sáng, cho đèn dùng ứng dụng Fish lamp` | A panel of its own with Week Aqua's row's shape, under the Week Aqua row, or under the Chihiros card when Week Aqua has moved to the top. Signed-in keepers only. Gone while a Love Ecology light is kept: commands go to one number, so a second light can't be told from the first. Opens a sheet. |
| **2. Before trying** | **`Thử với đèn của bạn`** · `AquaTome mới thử được một chiếc đèn, nên đèn của bạn có thể không nhận lệnh.` | A full-height sheet, titled `Đèn Love Ecology`, with X. |
| | `Đèn ở bể` · the tank's name | A menu of the keeper's tanks. With one tank it shows the name and no arrows. With none the row isn't there, and a light that's kept makes a tank, as a Chihiros light does. |
| | `1. Bật đèn rồi đứng cạnh bể.` `2. Bấm “Gửi thử” rồi nhìn đèn: AquaTome gửi lệnh đổi sang màu cam.` `3. Trả lời đèn có đổi màu không. Đèn không báo lại cho ứng dụng.` | `màu cam` is the next colour's name. The light must be on: whether a colour lights one that is off isn't known. |
| | Warning icon: `Đèn cùng loại ở gần (bể khác, nhà bên) cũng có thể đổi màu.` Palette icon: `AquaTome không trả lại màu cũ được. Bạn đổi lại trong ứng dụng Fish lamp.` | Both in view above the button at the default size. |
| | **`Gửi thử`** | The one prominent button, pinned at the foot. iOS asks for Bluetooth at the first tap. |
| **3. Sending** | A large circle of the colour, **`Nhìn đèn của bạn`**, `Đang gửi lệnh đổi sang màu cam…`, `Đứng cạnh bể, giữ ứng dụng mở.`, a thin bar that fills in the three seconds | X stops the send and closes the sheet; nothing is kept. |
| **4. The question** | **`Đèn có chuyển sang màu cam không?`** · `Đã gửi lệnh lúc 20:15.` · **`Có`** **`Không`** · `Chưa kịp nhìn, gửi lại` | The circle stays exactly where it was. `Có` and `Không` are the same size and the same grey: a prominent `Có` invites a wrong yes, and a wrong yes leaves a card that does nothing. |
| **5. A first `Không`** | **`Thử lại ở gần hơn`** · `Lệnh đi bằng Bluetooth, xa vài mét có thể không tới.` · `1. Cầm điện thoại lại sát đèn.` `2. Xem đèn đã bật chưa.` `3. Lần này là màu xanh dương` + its dot · **`Gửi thử lần nữa`** · `Để sau` | `màu xanh dương` and its dot are the next colour's. Then steps 3 and 4 again. `Để sau` closes the sheet; nothing is kept. |
| **6. A second `Không`** | **`Đèn của bạn chưa dùng được với AquaTome`** · `Chưa có gì được lưu. Bạn vẫn chỉnh đèn bằng ứng dụng Fish lamp như trước.` · **`Đóng`** · `Thử lại từ đầu` | Nothing is kept and the row stays on Đèn. `Thử lại từ đầu` goes to step 2 and counts the noes from nothing, still with the next colour. |
| **7. `Có`** | On Đèn: the light's card, and the notice `Đã lưu đèn vào Bể 60 phòng ngủ.` | The light is kept on that tank, the sheet closes, and Đèn is at its top with the card first, where the owner's is today. |

**Two colours, always the other one next.** The sheet opens with orange next, or with blue when the last colour this phone sent, or may have sent, was orange: a sheet closed after a send and opened again must not repeat it. Once a send has gone out, or may have (one cut part-way), the next is the other colour: after a `Không`, after `Chưa kịp nhìn, gửi lại`, after a cut, after `Thử lại từ đầu`. A send that never started keeps its colour. Steps 2, 3, 4 and 5 all take the name and the dot from that one value, so no page can name a colour that isn't the one sent. A light that took the first orange would show nothing at a second one, and the keeper would answer `Không` about a light that works. Orange and blue, because neither is a colour a tank light usually shows, and they stay apart for most people who see red and green alike. The name is always written beside the colour. The two-second gap between broadcasts stands (`LampRadio.gap`); while it runs, step 3 shows its bar empty.

**The level is 50%**, so a dim tank isn't met with full light. The card's slider then starts at 50%, and its line reads `Đã gửi “Cam”, 50% lúc 20:15.`, with the colour the keeper said yes to.

`Chưa kịp nhìn, gửi lại` doesn't count as a `Không`.

## 3. The card another keeper gets

The owner's card as it is, with the tank's name under the title and **`Quên đèn này`** at its foot. The brief asked whether any of it is left out for other keepers:

- **`Thử lệnh tự tạo` is left out.** It is the owner's experiment, and its result means nothing to anyone else.
- **`Bật` and `Tắt` stay, with one question the first time `Tắt` is sent.** The try shows that a light takes a colour. On and off are another kind of command, played back from recordings of the owner's light, and no other light has been tried with them. Without the question a keeper could be left with two buttons that do nothing and no word why.
- **The colours, `Khác`, `Độ sáng`, the line of what was sent and the sentence about Fish lamp's timer stay.** They are what the try showed, and what the app truly knows.

**The first `Tắt`**, when its send has ended, shows under the two buttons:

- **`Đèn có tắt không?`** · `Đã gửi “Tắt” lúc 20:17. Hỏi một lần, vì chưa rõ đèn của bạn có nhận lệnh này không.` · **`Có`** **`Không`**, the same size and grey.
- `Có`: the question goes and isn't asked again for this light.
- `Không`: `Bật` and `Tắt` go, and in their place stands `Đèn của bạn chưa nhận lệnh bật tắt của AquaTome. Bật tắt trong ứng dụng Fish lamp.` The colours stay. Forgetting the light and trying it again brings the two buttons back.
- Sending anything else first takes the question away unanswered; the next `Tắt` asks again. A first `Bật` asks nothing, since a light that is already on would show no change.

**Signed out**, the card goes and so does the row; the light stays on its tank, and the card is back at the next sign-in. The tank's own page keeps the light's row, which then leads to signing in (section 8).

**The owner's own card doesn't change**: no question, the trial row where it is.

**`Quên đèn này`** is the caption-sized button other lights have, 44 pt tall, with no confirmation, since trying the light again brings it back. The card goes, the row comes back, and the notice is today's: `Đã quên đèn trên máy này.`

## 4. When it can't send

The sheet goes back to the page the try belongs to: step 2, or step 5 once there has been a `Không`, also when the send came from `Chưa kịp nhìn, gửi lại`. The line stands in a panel right above that page's button (`Gửi thử` on step 2, `Gửi thử lần nữa` on step 5, which keeps `Để sau`). The page names the next colour, as always. None of these counts as a `Không`, and the question isn't asked. The first four lines are the card's own.

| Why | Words | Button |
| --- | --- | --- |
| Bluetooth off | `Bật Bluetooth để gửi lệnh tới đèn.` | The page's button stays |
| Not allowed | `AquaTome chưa được dùng Bluetooth. Bật trong Cài đặt → AquaTome → Bluetooth.` | `Mở Cài đặt` in place of the page's button, which returns once Bluetooth is allowed |
| This phone has none | `Máy này không có Bluetooth.` | None |
| It didn't start | `Không gửi được lệnh tới đèn. Thử lại.` | The page's button stays |
| The app was left while sending | `Lệnh bị ngắt vì bạn rời ứng dụng.` Not the card's `Gửi “Cam” bị ngắt…`, since the next send is the other colour. | The page's button stays |

## 5. Sizes, dark and VoiceOver

- **Colours and parts are the app's own:** accent `#2F6B4F` in light and `#6FD6BE` in dark with `#00241B` words, the warning colour on the neighbour's line's icon and on section 4's icons, Đèn's panels, large capsule buttons, the swatches' ring. The large circle has that ring too, since blue on the dark sheet is faint without it.
- **Text styles:** headings `.title2` bold, the card's title `.title3`, steps `.body`, explanations `.subheadline`, the card's line `.footnote`.
- **Accessibility sizes:** icons stand above their words; the tank's name goes under its label; `Có` and `Không` stand one above the other (`Bật` and `Tắt` stay side by side, as today); every button is in the page after the words, not pinned, so the neighbour's warning is read before `Gửi thử` is reached. On steps 3 and 4 the page starts at its top, with the circle in view.
- **VoiceOver:** the circle is decoration, hidden, since the words name the colour. At step 3 `Nhìn đèn của bạn. Đang gửi lệnh đổi sang màu cam` is announced; at step 4 the focus goes to the question. `Đèn có tắt không?` is announced when it appears.
- **Reduce Motion:** steps change with a cross-fade; the three-second bar still fills.

## 6. Not in this drawing

- Choosing the light's number (I, II, III): only once it is known how they are numbered.
- The master button and the chat's switch card: the owner's alone for now.
- Moving a kept light to another tank: forget it and try it there.

## 7. Parity checklist

The pull request that builds this carries `## Parity` against the three boards above and section 8's, on iPhone 13 Pro Max (iOS 27.2), with the app's fake light, in light and dark at L, and at AX5:

- Đèn with the row, under Week Aqua's; with a light kept, the card first and no row.
- The sheet's steps 2 to 6, and that the circle doesn't move between 3 and 4.
- Every send's colour differs from the last one that went or may have gone, and steps 2 to 5 name the colour sent: after `Không`, after one and two `gửi lại`, after a cut, after `Thử lại từ đầu`.
- The card for a keeper who isn't the owner: the tank's name, no `Thử lệnh tự tạo`, `Quên đèn này`; the first `Tắt`'s question and both its answers.
- Each line of section 4, on step 2 and on step 5.
- The tank's page: the row beside another light's, its four second lines, where a tap goes signed in and signed out, and `Xóa bể`'s count.
- With the switch off, Đèn and the tank's page are as they are today, for the owner and for everyone else.

The website's row has its own pull request and its own `## Parity`, against section 8's board at a phone's and a computer's width, in light and dark.

## 8. The tank's page

![The light's row on its tank's page: in the app, its second line in four states, at the largest text, and on the website in light and dark](img/light-any-keeper-tank.webp)

Bể của tôi counts this light (`1 thiết bị`), but the tank it opens has no row for it. This is that row.

### In the app

Part of the same switch as the rest: on, the row shows for every keeper whose tank has the light, the owner too. Off, the page is as it is today.

| | Signed in | Signed out |
| --- | --- | --- |
| **Where** | The section `Đèn`, with the tank's other lights, in the order they were saved. A tank whose only light is this one gets the section. | The same |
| **Icon** | None, since no light's row has one. A chevron at the end, as theirs. | The same |
| **Title** | `Đèn Love Ecology` | The same |
| **Second line** | What this phone last sent (below) | `Đăng nhập để dùng đèn này.` |
| **A tap opens** | Đèn, with the light's card in view | The Tài khoản sheet. Đèn has no card to show then. |
| **VoiceOver hint** | `Mở trong tab Đèn`, as the other lights' | `Mở Tài khoản` |

**The second line** is in the card's own words, and like the card it never says the light is on, is off or is a colour:

- `Lần cuối máy này gửi: “Cam”, 50% · 20:15`, or `Lần cuối máy này gửi: “Tắt” · hôm qua 20:17`. The card's `Đã gửi “Cam”, 50% lúc 20:15.` reads this way here.
- `Chưa gửi lệnh nào từ máy này`, when this phone has sent the light nothing, as when it was kept on another phone.
- While the card says a send was cut (`Gửi “Cam”, 50% bị ngắt vì bạn rời ứng dụng.`, or `Không rõ đèn Love Ecology đã nhận lệnh chưa. Bạn xem lại đèn.`), the row says the same, in the row's grey and without the card's warning icon. An older send isn't the last one then.
- Nothing else of the card's line comes here. While a send is under way, or after one that didn't start (Bluetooth off, not allowed, missing, or failed), the row keeps the line it had: the last sent, the cut one or `Chưa gửi lệnh nào từ máy này`.

**A tap sends nothing and connects to nothing.** The other lights' rows connect to their light; this one has nothing to connect to. If the Week Aqua screen is open on Đèn, it closes. Đèn then scrolls until the top of the card is in view, at every text size: the owner's master button and Week Aqua's row can stand above it.

**`Xóa bể`** counts this light with the others: `Xóa bể “Bể 60 phòng ngủ” cùng 2 đèn đã lưu trên bể?` Today it's deleted with the tank and not counted.

**`Quên đèn này`** on the card takes the row away too.

**Sizes:** title `.body`, second line `.caption`, as the other lights'. At accessibility sizes both wrap whole, and the chevron stays at the side. At the largest, iOS draws a caption at 43 pt beside the title's 53, so the two look close, as the board shows.

### On the website

On Bể của tôi (`/cong-cu/be-cua-toi/`) the light is already in its tank's `Đèn` list and in the count of the delete question. But it reads `Love Ecology loveecology`, then `Chưa lưu lịch nào cho đèn này.`, though this light has no schedule AquaTome could save. It becomes:

| | |
| --- | --- |
| **Where** | Where it is now: the tank's `Đèn` list, in the order the lights were saved |
| **Icon** | None, as the other lights |
| **Title** | **`Đèn Love Ecology`**, with no brand after it |
| **Under it** | `Đổi màu và độ sáng trong ứng dụng AquaTome trên iPhone, ở tab Đèn.`, in the faint colour of the line it replaces |
| **A tap opens** | Nothing: no link and no button. A web page can't send to this light. |

It doesn't say what was last sent, since each phone knows only its own sends. Signed in or out, the row is the same. It needs no switch: a tank has this light only if the app kept it there.

In the same change, a Week Aqua light's brand reads `Week Aqua`, not `weekaqua`.
