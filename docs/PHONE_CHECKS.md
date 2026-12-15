# Phone checks

Tick each line on **a real Android phone in Chrome** and **a real iPhone in Safari**, on the test project with sample data only. Write the phone model and the date at the top of each column. A line that fails: write what happened in Notes and tell the builder.

What was already checked before handing over (15 Dec 2026, Prompt 16), by emulating phone screens in Chromium. This does **not** replace real phones:

- The app installs in Chrome: Chrome found nothing stopping install.
- The four actions on 412 px (Pixel 7) and 390 px (iPhone 13 size) screens: see Today, view the pipeline, add a log entry, tick a task. Nothing ran off the side, the board is on the first screen, and the task button needs no sideways scrolling.
- Offline reading, offline save message, sign-out clearing.

Not checked by emulation: Safari itself (its install, offline and storage rules differ), real touch, the on-screen keyboard covering fields, and real microphone use.

| | Android, Chrome | iPhone, Safari |
|---|---|---|
| Phone model and OS version | | |
| Date checked and by whom | | |

## 1. Install

| # | Check | Android | iPhone |
|---|---|---|---|
| 1.1 | Open the Workspace address and sign in with Google. | [ ] | [ ] |
| 1.2 | **Android:** Chrome menu ⋮ → **Install app** (or "Add to Home screen"). **iPhone:** Share button → **Add to Home Screen**. | [ ] | [ ] |
| 1.3 | The home screen shows the teal "E" icon named ECube (placeholder icon until the design pass). | [ ] | [ ] |
| 1.4 | Opening it from the home screen shows the Workspace full screen, without the browser's address bar. | [ ] | [ ] |
| 1.5 | **iPhone:** you may have to sign in again inside the home-screen app (Safari keeps it separate). Sign in works there. | — | [ ] |

## 2. The four phone actions (portrait)

| # | Check | Android | iPhone |
|---|---|---|---|
| 2.1 | **See Today:** the tiles, tasks due and engagements gone quiet show; nothing runs off the right edge. | [ ] | [ ] |
| 2.2 | **View pipeline:** open CB. The board is on the first screen; the filters are folded behind "Filters, saved views and export". Swipe sideways inside the board to see other stages. Tap a card: the engagement opens. | [ ] | [ ] |
| 2.3 | Tap "Filters…": the filters open. Pick an owner: the board narrows and a chip shows the filter. | [ ] | [ ] |
| 2.4 | **Add a log entry:** on one of your own engagements, tap **Add activity**, fill the title, Save. The keyboard does not hide the Save button for good (scroll if needed). The entry appears in the trail. | [ ] | [ ] |
| 2.5 | **Management only:** Weekly log → **Add entry** works the same way. | [ ] | [ ] |
| 2.6 | **Tick a task:** Personal tasks shows each task as a card. Tap **Move to In progress**: the status changes. No sideways scrolling needed. | [ ] | [ ] |
| 2.7 | Turn the phone sideways on Today and the pipeline: still usable. | [ ] | [ ] |
| 2.8 | Quick add: tap it, type "Call tomorrow 4pm", Read it: the check screen fits, the date shows its weekday. Cancel. | [ ] | [ ] |
| 2.9 | Quick add **Speak** (Chrome only): allow the microphone, say a sentence; the box fills. On iPhone Safari, voice may not be offered; typing must still work. | [ ] | [ ] |

## 3. Offline reading

Open Today, CB and Personal tasks first while online.

| # | Check | Android | iPhone |
|---|---|---|---|
| 3.1 | Turn on airplane mode. Close the app fully and open it again from the home screen. It opens. | [ ] | [ ] |
| 3.2 | A yellow bar says you are offline and that lists opened in the last day can still be read. | [ ] | [ ] |
| 3.3 | Today, CB and Personal tasks show what they showed before. | [ ] | [ ] |
| 3.4 | Open Companies (not opened before): a plain message says it was not opened in the last day and will load when the connection is back. No endless spinner. | [ ] | [ ] |
| 3.5 | **Saving offline:** Personal tasks → Add task, type a title, Save. A message says you are offline and nothing was saved; **your text is still in the box**. | [ ] | [ ] |
| 3.6 | Turn airplane mode off. Press Save again in the same box: it saves. | [ ] | [ ] |

## 4. Sign-out on a shared phone

| # | Check | Android | iPhone |
|---|---|---|---|
| 4.1 | Sign out. Turn on airplane mode and open the app: it shows the sign-in page, with **no** lists from before. | [ ] | [ ] |
| 4.2 | Turn airplane mode off. A **different person** signs in on the same phone: they see only their own things, never the first person's tasks. | [ ] | [ ] |
| 4.3 | Lists kept for offline reading disappear after 24 hours: leave the phone a day without opening the app, then open it offline: the lists are not shown. (Optional; the test run checks this.) | [ ] | [ ] |

## 5. New version

| # | Check | Android | iPhone |
|---|---|---|---|
| 5.1 | After a new version is published, the app shows "A new version of the Workspace is ready" with **Reload**. Nothing reloads until you tap it, so a half-filled form is safe. | [ ] | [ ] |

## Notes

| Check # | Phone | What happened |
|---|---|---|
| | | |
