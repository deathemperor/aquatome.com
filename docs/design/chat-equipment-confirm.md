# Equipment confirmation card in Chat

Spec for the inline confirmation card proposed by **Hỏi AquaTome** when the assistant offers to switch a saved aquarium device (`protocols/chat.openapi.json`, draft PR `#1868` `apps/site/worker/chat/equipment.ts`). Extends [chat.md](chat.md).

![Equipment confirmation card mockups: light proposal, dark proposal, pending and cancelled with guard failure, confirmed plug vs one-way lamp and timeout, the other failures (CO₂ with no answer, nothing sent, a lamp not known to have got it), and two at the largest text in dark](img/chat-equipment-confirm.webp)

Corrected on 18 December 2026: the colours are the app's own (the first version named others), two sentences the board showed and the table didn't are gone from the board, and the failures the table lacked have their words. The board is drawn at iOS's own text sizes.

## 1. Placement, scope, and safety rules

- **Placement:** Render directly under the completed assistant answer and any `turn.blocks` (`species` / `section` / `tool` / `compare` cards), **above** `Báo sai` and the follow-up suggestion chips (`ChatView.swift:269-280`). Never appear mid-stream while the answer is still typing.
- **Request opt-in & live turn only:** The Worker evaluates and returns `turn.equipment` **only** when `POST /api/chat` includes the header **`X-AquaTome-Equipment: 1`** alongside the app bearer token and `Idempotency-Key` in a saved-tank conversation (`from: "tank"`, `tank: <uuid>`, per draft PR `#1868` `apps/site/worker/chat/api.ts:313-314`). Render **only** on the live original chat turn that proposed it. Never persist or show an equipment confirmation card in saved chat history or replayed threads (`Kept` in `protocols/chat.openapi.json` omits `equipment`).
- **Allowed devices and actions (strict):**
  - **Love Ecology lamp:** Turn on or turn off (`command.on: true | false`; `command.outlet` forbidden).
  - **Tuya smart-plug fan:** Turn on or turn off (`command.on: true | false`; `command.outlet` required on every Tuya command, single- or multi-outlet).
  - **Tuya smart-plug CO₂ solenoid:** **Turn off only (`command.on: false`; `command.outlet` required).** Never propose and never send CO₂-on — enforced at both the proposal step and the send step.
- **Server payload & local identity resolution:** `EquipmentProposal` (`protocols/chat.openapi.json`, `additionalProperties: false`) sends `{ tank, role, command: { device, outlet?, on: boolean } }` (no `action` field). The iOS app resolves the human-readable tank name and device/outlet label locally from the reader's saved tank data before rendering. If the target does not match an eligible local device under Chat's guard below, do not show the card.

## 2. Visual structure and colour tokens

- **Card container:** Native grouped card surface (`.secondarySystemGroupedBackground`: `#ffffff` on `#f6f7f9` in light; `#1c1c1e` on `#0c0d0e` in dark), `18 pt` corner radius (`15–20 pt` range), `16 pt` inset, `0.5 pt` separator hairline.
- **Header row:** Leading `38 pt` circular icon well (neutral fill at rest; green-tinted well on confirmed; warning-tinted well on timeout/guard failure) with device SF Symbol (`fan.fill`, `lightbulb.fill`, `bubbles.and.sparkles.fill`, or `exclamationmark.triangle.fill`), paired with:
  - **Action title:** Bold `.headline` (`17 pt` at L), e.g. **`Tắt quạt làm mát?`**, **`Bật đèn bể?`**, **`Tắt CO₂?`**.
  - **Tank name:** Secondary `.subheadline` (`15 pt` at L), e.g. `Bể 60 phòng ngủ`. On the lamp's cards once its command has gone or may have gone (states 4B and 5C), the tank and the lamp: `Bể 60 phòng ngủ · Đèn Love Ecology`.
- **Explanation line:** Plain secondary `.subheadline` explaining that nothing switches until confirmed, e.g. `Quạt chỉ tắt khi bạn xác nhận.` / `Đèn chỉ tắt khi bạn xác nhận.` / `CO₂ chỉ tắt khi bạn xác nhận.`
- **Action buttons:** Separated from the body by a `0.5 pt` hairline. Minimum tap height **`44 pt`** (`48 pt` at AX5), `12 pt` corner radius, side-by-side at standard sizes with `10 pt` gap:
  - **Cancel (`Hủy`):** Quieter secondary button (`rgba(120,120,128,0.14)` fill + primary ink in light; `#2c2c2e` fill + `#f5f5f7` ink in dark).
  - **Confirm (named action, e.g. `Tắt quạt`, `Bật quạt`, `Bật đèn`, `Tắt đèn`, `Tắt CO₂`):** Prominent app-green button:
    - **Fill:** the app's accent (`AccentColor`): `#2F6B4F` in light, `#6FD6BE` in dark.
    - **Label:** bold, `#FFFFFF` in light (contrast 6.3:1), `#00241B` in dark (9.5:1).
- **Warning colour** (states 2b and 5, title and icon): the app's own, `#A0522D` in light (5.6:1 on the card) and `#FF9B7F` in dark (8.3:1).
- **Dynamic Type (accessibility sizes, AX1 to AX5):** The icon stands above the title, so the title, the tank and the sentences get the card's full width. Stack buttons vertically with **`Hủy` first**, then the **named confirm button** below it; wrap all device names, tank names, and status sentences without truncation. A button grows with its label.

## 3. Required states (plus confirm-time guard check)

| State | Visuals & exact Vietnamese copy | Behaviour |
| --- | --- | --- |
| **1. Proposal** | Device icon, bold title (`Tắt quạt làm mát?`), tank name (`Bể 60 phòng ngủ`), explanation (`Quạt chỉ tắt khi bạn xác nhận.`), hairline, **`Hủy`** + named confirm button (**`Tắt quạt`**). | Only tapping the named confirm button authorizes **one** send. No swipe-to-confirm, no auto-send. |
| **2. Pending** | Same header and explanation; both buttons disabled (`0.52` opacity); confirm button replaces label with inline spinner + **`Đang gửi…`**. | Immediately before sending, run **Chat's strict confirm-time guard** (stricter than `MasterButton.allows` in `Switcher.swift:57`, which also permits `light`/`filter`/`air`): verify signed-in account, `DeviceCommand.offerable`, `device.tankId == proposal.tank`, unique `remoteId` across plug records, no outlet linked via a light's `powerOutlet`, `strictestRole == proposal.role` in `["fan", "co2"]` (for Tuya) with `command.outlet != nil`, and `!command.on` whenever `role == "co2"`. |
| **2b. Guard failure at confirm time** | Warning icon + warning title **`Không còn điều khiển được thiết bị này từ đây.`** + tank name; buttons removed. | Ends the proposal cleanly without sending if account, tank ownership, device/outlet, role, or `powerOutlet` linkage changed since the proposal arrived. |
| **3. Cancelled** | Same header; buttons replaced by secondary text **`Đã hủy`**. | Sends nothing; leaves the rest of the conversation and suggestions in place. |
| **4A. Confirmed (readback devices: Tuya fan, CO₂ off)** | Green check icon well + bold **`Đã tắt quạt`** (or **`Đã bật quạt`**, **`Đã tắt CO₂`**) + tank name. Buttons removed. | Shown **only** when the device confirms its new state via readback. Updates the same card in place. |
| **4B. Sent without readback (one-way Love Ecology lamp)** | Lamp icon well + bold **`Đã gửi lệnh tắt đèn. Kiểm tra đèn tại bể.`** (or **`Đã gửi lệnh bật đèn. Kiểm tra đèn tại bể.`**) + tank & lamp name. Buttons removed. | **Never** claim `"Đã tắt đèn"` / `"Đã bật đèn"` for one-way commands that cannot confirm hardware state. |
| **5A. No answer (Tuya fan or CO₂: the command may have arrived, its result isn't known)** | Warning icon well + title in the warning colour, tank name, one explanation, hairline, full-width secondary button **`Xem thiết bị`**. Fan: **`Quạt không phản hồi`** + **`Chưa xác nhận quạt đã tắt. Kiểm tra quạt tại bể trước khi thử lại.`** (turning on: **`Chưa xác nhận quạt đã bật. Kiểm tra quạt tại bể trước khi thử lại.`**). CO₂: **`Thiết bị không phản hồi`** + **`Chưa xác nhận CO₂ đã tắt. Kiểm tra CO₂ tại bể trước khi thử lại.`** | Ends the proposal **without** a second send or inline retry button. Tapping **`Xem thiết bị`** opens that device's native control screen. `Switcher.send` returned `.failed` with `mayHaveSent == true`. |
| **5B. Nothing sent (any device)** | The same warning card and button. Title **`Chưa gửi được lệnh`**, tank name, then `Switcher`'s own localized line, as it is (e.g. `Ổ CO₂ đang mất kết nối.`). **CO₂ only**, on a line of its own below: **`CO₂ có thể vẫn đang mở. Kiểm tra CO₂ tại bể.`** | `.failed` with `mayHaveSent == false` (`Switcher.swift`), e.g. no Tuya key, the plug already offline, or Bluetooth off for the lamp. Never say "chưa xác nhận" here: nothing went. Ends the proposal as 5A does. Run the guard once more before showing it: if it now fails (the reader signed out, the device left its tank, its role changed), show state 2b instead, since `Switcher`'s words for those are the master button's. |
| **5C. Lamp, not known whether it arrived** | The same warning card and button. Title **`Chưa rõ đèn đã nhận lệnh chưa`**, tank & lamp name, **`Kiểm tra đèn tại bể trước khi thử lại.`** | The lamp's send was cut part-way (`CommandEnd.lampUnknown`): `.failed` with `mayHaveSent == true`. Ends the proposal as 5A does. |

## 4. Accessibility (VoiceOver)

- Reading order in the Proposal state announces the **action title**, **tank name**, and **explanation** before reaching **`Hủy`** and the named confirm button.
- When a send finishes (Confirmed, One-way Sent, Guard failure, or any of 5A to 5C), post a single `UIAccessibility.post(notification: .announcement, argument: …)` naming the outcome once so VoiceOver users hear the result without having to re-focus the card.
- Ensure `Hủy` and the confirm button each meet `44 × 44 pt` minimum hit targets at all Dynamic Type sizes.

## 5. Parity checklist and required pictures

A PR implementing the equipment confirmation card in Chat attaches a `## Parity` side-by-side against `img/chat-equipment-confirm.webp` on **iPhone 13 Pro Max** (iOS 27.2) and **iPhone 17** (iOS 26.5):

- **Proposal state:** Under completed answer and above suggestions, light L (`#2F6B4F` / `#FFFFFF`), dark L (`#6FD6BE` / `#00241B`), and dark AX5 (icon above the title, `Hủy` stacked above the confirm button).
- **Pending (`Đang gửi…`)** with spinner and disabled buttons, plus **Cancelled (`Đã hủy`)** keeping conversation intact.
- **Confirmed (Tuya fan / CO₂ off)** vs **One-way Sent (Love Ecology lamp)** proving one-way wording (`Đã gửi lệnh tắt đèn. Kiểm tra đèn tại bể.`).
- **No answer (fan and CO₂), Nothing sent (CO₂, with its second line) and Lamp not known** in the warning colour (`#A0522D` light / `#FF9B7F` dark) with **`Xem thiết bị`** opening device controls, plus **AX5** wrap check.
- **Guard & history checks:** Confirm-time guard failure (`Không còn điều khiển được thiết bị này từ đây.`) and reopening the thread from chat history shows **no** confirmation card.
