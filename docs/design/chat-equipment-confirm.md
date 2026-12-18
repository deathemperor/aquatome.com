# Equipment confirmation card in Chat

Spec for the inline confirmation card proposed by **Hỏi AquaTome** when the assistant offers to switch a saved aquarium device (`protocols/chat.openapi.json`, draft PR `#1868` `apps/site/worker/chat/equipment.ts`). Extends [chat.md](chat.md).

![Equipment confirmation card mockups: light proposal, dark proposal, pending and cancelled with guard failure, confirmed plug vs one-way lamp and timeout, and dark AX5](img/chat-equipment-confirm.webp)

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
  - **Action title:** Bold `.headline` (`16 pt` at L), e.g. **`Tắt quạt làm mát?`**, **`Bật đèn bể?`**, **`Tắt CO₂?`**.
  - **Tank name:** Secondary `.subheadline` (`13 pt` at L), e.g. `Bể 60 phòng ngủ`.
- **Explanation line:** Plain secondary text explaining that nothing switches until confirmed, e.g. `Quạt chỉ tắt khi bạn xác nhận.` / `Đèn chỉ tắt khi bạn xác nhận.` / `CO₂ chỉ tắt khi bạn xác nhận.`
- **Action buttons:** Separated from the body by a `0.5 pt` hairline. Minimum tap height **`44 pt`** (`48 pt` at AX5), `12 pt` corner radius, side-by-side at standard sizes with `10 pt` gap:
  - **Cancel (`Hủy`):** Quieter secondary button (`rgba(120,120,128,0.14)` fill + primary ink in light; `#2c2c2e` fill + `#f5f5f7` ink in dark).
  - **Confirm (named action, e.g. `Tắt quạt`, `Bật quạt`, `Bật đèn`, `Tắt đèn`, `Tắt CO₂`):** Prominent app-green button:
    - **Light:** `#28634a` fill, `#ffffff` bold label.
    - **Dark:** `#78d9bf` fill, `#14352a` bold label (contrast > 8:1).
- **Dynamic Type (AX5):** Stack buttons vertically with **`Hủy` first**, then the **named confirm button** below it; wrap all device names, tank names, and status sentences without truncation.

## 3. Five required states (plus confirm-time guard check)

| State | Visuals & exact Vietnamese copy | Behaviour |
| --- | --- | --- |
| **1. Proposal** | Device icon, bold title (`Tắt quạt làm mát?`), tank name (`Bể 60 phòng ngủ`), explanation (`Quạt chỉ tắt khi bạn xác nhận.`), hairline, **`Hủy`** + named confirm button (**`Tắt quạt`**). | Only tapping the named confirm button authorizes **one** send. No swipe-to-confirm, no auto-send. |
| **2. Pending** | Same header and explanation; both buttons disabled (`0.52` opacity); confirm button replaces label with inline spinner + **`Đang gửi…`**. | Immediately before sending, run **Chat's strict confirm-time guard** (stricter than `MasterButton.allows` in `Switcher.swift:57`, which also permits `light`/`filter`/`air`): verify signed-in account, `DeviceCommand.offerable`, `device.tankId == proposal.tank`, unique `remoteId` across plug records, no outlet linked via a light's `powerOutlet`, `strictestRole == proposal.role` in `["fan", "co2"]` (for Tuya) with `command.outlet != nil`, and `!command.on` whenever `role == "co2"`. |
| **2b. Guard failure at confirm time** | Warning icon + warning title **`Không còn điều khiển được thiết bị này từ đây.`** + tank name; buttons removed. | Ends the proposal cleanly without sending if account, tank ownership, device/outlet, role, or `powerOutlet` linkage changed since the proposal arrived. |
| **3. Cancelled** | Same header; buttons replaced by secondary text **`Đã hủy`**. | Sends nothing; leaves the rest of the conversation and suggestions in place. |
| **4A. Confirmed (readback devices: Tuya fan, CO₂ off)** | Green check icon well + bold **`Đã tắt quạt`** (or **`Đã bật quạt`**, **`Đã tắt CO₂`**) + tank name. Buttons removed. | Shown **only** when the device confirms its new state via readback. Updates the same card in place. |
| **4B. Sent without readback (one-way Love Ecology lamp)** | Lamp icon well + bold **`Đã gửi lệnh tắt đèn. Kiểm tra đèn tại bể.`** (or **`Đã gửi lệnh bật đèn. Kiểm tra đèn tại bể.`**) + tank & lamp name. Buttons removed. | **Never** claim `"Đã tắt đèn"` / `"Đã bật đèn"` for one-way commands that cannot confirm hardware state. |
| **5. Timeout / No response (and pre-send failure)** | Warning icon well + title in warning colour (**`#943c20`** light / **`#ffa587`** dark): **`Quạt không phản hồi`** (or **`Thiết bị không phản hồi`**), tank name, explanation **`Chưa xác nhận quạt đã tắt. Kiểm tra quạt tại bể trước khi thử lại.`**, hairline, full-width secondary button **`Xem thiết bị`**. | Ends the proposal **without** a second send or inline retry button. Tapping **`Xem thiết bị`** opens that device's native control screen. For a **pre-send failure** (`SwitchResult.failed` with `mayHaveSent == false` in `Switcher.swift:123-151`, e.g. missing Tuya key, plug already offline, or Bluetooth off for Love Ecology), keep the same warning card and **`Xem thiết bị`** button but display `Switcher`'s localized error line instead of claiming an unconfirmed switch. |

## 4. Accessibility (VoiceOver)

- Reading order in the Proposal state announces the **action title**, **tank name**, and **explanation** before reaching **`Hủy`** and the named confirm button.
- When a send finishes (Confirmed, One-way Sent, Guard failure, or Timeout), post a single `UIAccessibility.post(notification: .announcement, argument: …)` naming the outcome once so VoiceOver users hear the result without having to re-focus the card.
- Ensure `Hủy` and the confirm button each meet `44 × 44 pt` minimum hit targets at all Dynamic Type sizes.

## 5. Parity checklist and required pictures

A PR implementing the equipment confirmation card in Chat attaches a `## Parity` side-by-side against `img/chat-equipment-confirm.webp` on **iPhone 13 Pro Max** (iOS 27.2) and **iPhone 17** (iOS 26.5):

- **Proposal state:** Under completed answer and above suggestions, light L (`#28634a` / `#fff`), dark L (`#78d9bf` / `#14352a`), and dark AX5 (stacked `Hủy` above confirm button).
- **Pending (`Đang gửi…`)** with spinner and disabled buttons, plus **Cancelled (`Đã hủy`)** keeping conversation intact.
- **Confirmed (Tuya fan / CO₂ off)** vs **One-way Sent (Love Ecology lamp)** proving one-way wording (`Đã gửi lệnh tắt đèn. Kiểm tra đèn tại bể.`).
- **Timeout / No response** in warning colour (`#943c20` light / `#ffa587` dark) with **`Xem thiết bị`** button opening device controls, plus **AX5** wrap check.
- **Guard & history checks:** Confirm-time guard failure (`Không còn điều khiển được thiết bị này từ đây.`) and reopening the thread from chat history shows **no** confirmation card.
