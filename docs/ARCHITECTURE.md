# Get Done — Current-State Architecture

Get Done (`v1.0.0`) is a Manifest V3 Chrome extension implemented in zero-dependency vanilla JavaScript ES modules without a build step. A single background service worker (`app/backend/`) owns all persistent state, Pomodoro timer transitions, audio chime playback, and website-blocking rules; four lightweight frontend surfaces (`app/frontend/`) render that state and dispatch user commands over Chrome's runtime messaging API.

---

## 1. Architectural Fundamentals

Manifest V3 imposes an ephemeral background lifecycle: Chrome suspends the service worker whenever it sits idle, terminating in-memory timers and variables. Get Done is structured around three foundational patterns to stay accurate across service-worker suspension and browser restarts:

1. **Single-writer persistent state**: Every mutation passes through `handle(message)` in `app/backend/actions.js`. Timer state (`state`) and visit passes (`blockingPasses`) persist to `chrome.storage.local`, while timer settings (`timerSettings`) and blocking rules (`blockingConfig`) persist to both `chrome.storage.local` and `chrome.storage.sync`. Frontend surfaces never write directly to storage.
2. **Timestamp-anchored countdowns**: Rather than running a background `setInterval` that would drift or die when the worker sleeps, the backend stores `endsAt` (epoch ms when a running timer hits zero) and `remainingMs` (saved remaining ms when `"idle"` or `"paused"`). Active UIs calculate live display time on demand from `Math.max(0, state.endsAt - Date.now())`, while `chrome.alarms` schedules `timer:end` for exact completion even when all UIs are closed.
3. **Derived enforcement**: Blocking rules (`declarativeNetRequest`), timer/pass expiration alarms (`chrome.alarms`), and open-tab redirects (`chrome.tabs`) are never mutated incrementally in isolation. Instead, `refresh()` in `app/backend/refresh.js` reconciles all of them idempotently from `state`, `timerSettings`, `blockingConfig`, and `blockingPasses`.

---

## 2. System Topology & Execution Contexts

The extension spans four execution contexts: the **background service worker** (ES modules), an **offscreen audio document** (`app/backend/offscreen.html`), **extension pages** (`popup.html`, `settings.html`, `blocked.html`), and an **injected content script** (`floating.js`) running inside arbitrary web pages.

### Repository & Module Map

| Path | Execution Context | Responsibility |
| --- | --- | --- |
| `manifest.json` | Extension metadata | Declares MV3 service worker, permissions (`storage`, `alarms`, `declarativeNetRequest`, `scripting`, `offscreen`), `options_page`, content script, popup action, and web-accessible resources. |
| `app/backend/app.js` | Service worker | Entrypoint; binds Chrome listeners (`runtime.onMessage`, `alarms.onAlarm`, `runtime.onStartup`, `runtime.onInstalled`, `storage.onChanged` for `sync`, `tabs.onActivated`, `tabs.onUpdated`, `windows.onFocusChanged`). |
| `app/backend/settings.js` | Service worker | Owns `timerSettings` (`local` + `sync`), `MODE_RING` doubly circular linked list (`focus <-> shortBreak <-> longBreak`), validation (`1..1440` minutes), and `durationMsForMode()`. |
| `app/backend/state.js` | Service worker | Defines `initialState(settings)` and `getState(settings)` read-time migrations and legacy session cleanup. |
| `app/backend/audio.js` | Service worker | Creates or reuses the MV3 offscreen document and sends `{ type: "playChime" }` on timer completion. |
| `app/backend/offscreen.html`, `offscreen.js` | Offscreen document | Synthesizes a built-in two-tone Web Audio chime when notified by `audio.js`. |
| `app/backend/blocking.js` | Service worker | Owns `blockingConfig` (`local` + `sync`), `blockingPasses` (`local`), `DEFAULT_VISIT_MINUTES` (`5`), `MAX_VISIT_MINUTES` (`1440`), `isFocusing(state)`, and `getEffectiveBlockedSites()`. |
| `app/backend/actions.js` | Service worker | Central command dispatcher (`handle(message)`) covering timer carousel, playback, settings, site blocking, visit passes, and floating widget controls. |
| `app/backend/refresh.js` | Service worker | Sync pipeline: settle completed timers, prune expired passes, persist `state` & `blockingPasses`, rebuild DNR rules, recreate `pass:<site>` and `timer:end` alarms, play end chime, and check open tabs. |
| `app/backend/sites.js` | Service worker | Domain normalization (`normalizeSite`), active block matching (`blockedSiteForUrl`), and active pass matching (`activePassSiteForUrl`). |
| `app/backend/tabs.js` | Service worker | Open-tab enforcement (`checkTab`, `checkOpenTabs`): redirects blocked open tabs and programmatically injects `floating.js` when needed. |
| `app/frontend/popup.html`, `popup.js` | Extension popup | Toolbar controls with vertical mode carousel, countdown timer, start/pause/resume/reset controls, floating-timer settings, and link to `settings.html`. |
| `app/frontend/settings.html`, `settings.js` | Extension tab / options page | Unified management view for timer durations (`focusMinutes`, `shortBreakMinutes`, `longBreakMinutes`), end chime toggle (`soundEnabled`), **Websites blocked** (`always`), and **Blocked during focus session** (`groups.focus`). |
| `app/frontend/blocked.html`, `blocked.js` | Extension page (redirect target) | Intention gate displayed when a blocked site is accessed; grants a timed visit pass (`allow`) or prompts to confirm ending focus to start a short break (`break`, shown only during active focus). |
| `app/frontend/floating.js` | Content script (`http(s)`) | Closed Shadow DOM overlay displaying the vertical mode carousel, live countdown, hover start/pause/resume/reset drawer, drag/wall-snap controls, and collapsible visit-pass reminder. |
| `app/frontend/styles.css` | Extension pages | Shared high-contrast monochrome stylesheet for `popup.html`, `settings.html`, and `blocked.html`. |
| `images/logo-{16,48,128}.png` | Static assets | Toolbar, extension, and header brand icons. |
| `app/backend/ml/`, `public/` | Empty placeholders | Reserved directories for planned roadmap features. |

---

## 3. State Model & Persistence

Durable state is split across four storage keys so timer resets or mode switches never erase user preferences or website-blocking rules:

### `timerSettings` (`chrome.storage.local` + `chrome.storage.sync`)

| Field | Type | Default | Purpose |
| --- | --- | --- | --- |
| `version` | `number` | `1` | Schema version for timer settings. |
| `focusMinutes` | `number` | `25` | Focus session duration in minutes (`1..1440`). |
| `shortBreakMinutes` | `number` | `5` | Short break duration in minutes (`1..1440`). |
| `longBreakMinutes` | `number` | `15` | Long break duration in minutes (`1..1440`). |
| `soundEnabled` | `boolean` | `true` | Plays the built-in chime via the offscreen document when a timer reaches zero. |

### `state` (`chrome.storage.local`)

| Field | Type | Default | Purpose |
| --- | --- | --- | --- |
| `mode` | `"focus" \| "shortBreak" \| "longBreak"` | `"focus"` | Active node in the circular mode carousel. |
| `slideDirection` | `"next" \| "prev"` | `"next"` | Direction of the last carousel transition for vertical animation. |
| `status` | `"idle" \| "running" \| "paused"` | `"idle"` | Current timer state. |
| `durationMs` | `number` | `1500000` | Full duration of the selected mode in milliseconds. |
| `remainingMs` | `number` | `1500000` | Remaining time in milliseconds when `status` is `"idle"` or `"paused"`. |
| `endsAt` | `number \| null` | `null` | Epoch ms when a running countdown hits zero. |
| `floatingClosed` | `boolean` | `false` | Hides the floating timer across all tabs until restored from `popup.js` (does not hide standalone visit reminders). |
| `floatingCollapsed` | `boolean` | `false` | Collapses the floating widget's carousel arrows, readout, and reminder card to a compact pill. |
| `reminderCollapsed` | `boolean` | `false` | Collapses the intentional visit card to a compact countdown strip across tabs. |
| `floatingSnap` | `boolean` | `true` | Enables magnetic snapping to the nearest viewport wall on drag end. |
| `floatingWall` | `"top" \| "right" \| "bottom" \| "left"` | `"right"` | Viewport edge the floating widget snaps to when `floatingSnap` is enabled. |
| `floatingPosition` | `{ x: number, y: number } \| null` | `null` | Last persisted pixel coordinates from user dragging. |

### `blockingConfig` (`chrome.storage.local` + `chrome.storage.sync`)

| Field | Type | Default | Purpose |
| --- | --- | --- | --- |
| `version` | `number` | `1` | Schema version for blocking configuration. |
| `always` | `string[]` | `[]` | Normalized hostnames blocked in all timer states (including breaks). |
| `groups.focus` | `string[]` | `[]` | Normalized hostnames blocked automatically while `mode === "focus" && status === "running"`. |

### `blockingPasses` (`chrome.storage.local`)

| Field | Type | Default | Purpose |
| --- | --- | --- | --- |
| `allowedUntil` | `Record<string, number>` | `{}` | Map of normalized site -> epoch ms expiration timestamp for active visit passes. |
| `allowedReasons` | `Record<string, string>` | `{}` | Map of normalized site -> trimmed intention string shown in `floating.js`. |
| `visitMinutes` | `number` | `5` | Last-used visit pass duration in minutes (`1..1440`). |

---

## 4. Mode Carousel & Timer State Machine

The mode carousel uses a doubly circular linked list (`MODE_RING` in `settings.js`):

```text
  prev (▲)  <---  focus  <--->  shortBreak  <--->  longBreak  --->  next (▼)
                    ^                                  |
                    +----------------------------------+
```

- Manual carousel steps (`stepMode`, `selectMode`) reset the newly selected mode to `"idle"` with its full configured duration.
- Automatic completion (triggered when `timer:end` fires or `refresh()` observes `status === "running" && endsAt <= now`):
  - `focus` -> clears focus-only visit passes, slides `"next"` to `shortBreak` (`"idle"`).
  - `shortBreak` -> slides `"prev"` to `focus` (`"idle"`).
  - `longBreak` -> slides `"next"` to `focus` (`"idle"`).
  - `longBreak` is never selected automatically; the user selects it manually via the carousel.
  - Next timers stay in `"idle"` until started by the user.

### Website Blocking Truth Table

1. **Always-blocked (`config.always`)**: Enforced continuously across `"idle"`, `"running"`, `"paused"`, `"focus"`, `"shortBreak"`, and `"longBreak"`. Users must always state an intention on `blocked.html` before visiting.
2. **Focus-triggered (`config.groups.focus`)**: Enforced only while `state.mode === "focus" && state.status === "running"`.

---

## 5. Command Handling & IPC Contract (`actions.js`)

All frontend surfaces communicate with the service worker through `chrome.runtime.sendMessage({ type, ... })`. In `app.js`, the listener invokes `handle(message)` asynchronously and replies with `{ ok: true, state }` or `{ ok: false, error: error.message }`.

| Action `type` | Payload Fields | Behavior | Runs `refresh()`? |
| --- | --- | --- | --- |
| `get` | — | Returns current snapshot (settles any expired timer) | Yes |
| `stepMode` | `direction` (`"next" \| "prev"`) | Steps `MODE_RING`, clears focus-only passes if leaving `focus`, sets `"idle"` | Yes |
| `selectMode` | `mode` (`"focus" \| "shortBreak" \| "longBreak"`) | Selects mode with shortest slide direction, clears focus-only passes if leaving `focus`, sets `"idle"` | Yes |
| `start` | — | Starts or resumes countdown (`status = "running"`, `endsAt = now + remainingMs`) | Yes |
| `pause` | — | Flushes `remainingMs = Math.max(0, endsAt - now)`, nulls `endsAt`, sets `status = "paused"` | Yes |
| `reset` | — | Clears focus-only passes if in `focus`, sets `"idle"` with full configured duration | Yes |
| `break` | Optional `site` | Ends active focus, clears focus-only passes, switches to `shortBreak`, and starts countdown immediately | Yes |
| `saveTimerSettings` | `settings` | Validates `1..1440` min integers and `soundEnabled`, persists to `local` + `sync`, updates `idle` duration | Yes |
| `addSite` | `site`, optional `scope` | Normalizes and adds hostname to `always` or `groups.focus` | Yes |
| `removeSite` | `site`, optional `scope` | Removes hostname and cleans orphaned passes | Yes |
| `allow` | `site`, `intention`, optional `minutes` | Grants timed visit pass (`1..1440` min) for an effectively blocked site | Yes |
| `endVisit` | `site` | Ends an active visit pass immediately | Yes |
| `floating` | `action`, plus `enabled` or `x`/`y`/`wall` | Updates floating widget UI flags/position and persists to `chrome.storage.local` | **No** (fast path) |
