# Get Done — Current-State Architecture

Get Done (`v1.0.0`) is a Manifest V3 Chrome extension implemented in zero-dependency vanilla JavaScript ES modules without a build step. A single background service worker (`app/backend/`) owns all persistent state, timer transitions, and website-blocking rules; four lightweight frontend surfaces (`app/frontend/`) render that state and dispatch user commands over Chrome's runtime messaging API.

---

## 1. Architectural Fundamentals

Manifest V3 imposes an ephemeral background lifecycle: Chrome suspends the service worker whenever it sits idle, terminating in-memory timers and variables. Get Done is structured around three foundational patterns to stay accurate across service-worker suspension and browser restarts:

1. **Single-writer persistent state**: Every mutation passes through `handle(message)` in `app/backend/actions.js`. Session/timer state (`state`) and visit passes (`blockingPasses`) persist to `chrome.storage.local`, while blocking rules (`blockingConfig`) persist separately to both `chrome.storage.local` and `chrome.storage.sync`. Frontend surfaces never write directly to storage.
2. **Timestamp-anchored stopwatches**: Rather than running a background `setInterval` that would drift or die when the worker sleeps, the backend stores **accumulated elapsed milliseconds** (`focusElapsed`, `breakElapsed`, `sessionElapsed`) paired with **epoch anchor timestamps** (`focusStartedAt`, `breakStartedAt`, `sessionTickStartedAt`). Any active UI calculates live display time on demand from `elapsed + (Date.now() - startedAt)`.
3. **Derived enforcement**: Blocking rules (`declarativeNetRequest`), pass-expiration timers (`chrome.alarms`), and open-tab redirects (`chrome.tabs`) are never mutated incrementally in isolation. Instead, `refresh()` in `app/backend/refresh.js` reconciles all of them idempotently from the current `state`, `blockingConfig`, and `blockingPasses` snapshots.

---

## 2. System Topology & Execution Contexts

![Get Done System Architecture](diagrams/system-architecture.svg)

The extension spans three isolated execution environments: the **background service worker** (ES modules), **extension pages** (`popup.html`, `sites.html`, `blocked.html`), and an **injected content script** (`floating.js`) running inside arbitrary web pages.

### Repository & Module Map

| Path | Execution Context | Responsibility |
| --- | --- | --- |
| `manifest.json` | Extension metadata | Declares MV3 service worker, permissions, content script, popup action, and web-accessible resources. |
| `app/backend/app.js` | Service worker | Entrypoint; binds 8 Chrome listeners (`runtime.onMessage`, `alarms.onAlarm`, `runtime.onStartup`, `runtime.onInstalled`, `storage.onChanged` for `sync`, `tabs.onActivated`, `tabs.onUpdated`, `windows.onFocusChanged`). |
| `app/backend/state.js` | Service worker | Defines `initialState()` (15 session/floating fields) and `getState()` read-time migrations. |
| `app/backend/blocking.js` | Service worker | Owns `blockingConfig` (`local` + `sync`), `blockingPasses` (`local`), `DEFAULT_VISIT_MINUTES` (`5`), `MAX_VISIT_MINUTES` (`1440`), legacy site/pass migration, and effective blocked-site evaluation. |
| `app/backend/actions.js` | Service worker | Central command dispatcher (`handle(message)`) covering 15 action types and input validation. |
| `app/backend/refresh.js` | Service worker | Sync pipeline: prune expired passes, persist `state` & `blockingPasses`, rebuild DNR rules from `getEffectiveBlockedSites()`, recreate alarms, and check open tabs. |
| `app/backend/sites.js` | Service worker | Domain normalization (`normalizeSite`), active block matching (`blockedSiteForUrl`), and active pass matching (`activePassSiteForUrl`). |
| `app/backend/tabs.js` | Service worker | Open-tab enforcement (`checkTab`, `checkOpenTabs`): redirects blocked open tabs and programmatically injects `floating.js` for active timers or standalone visit reminders. |
| `app/frontend/popup.html`, `popup.js` | Extension popup | Toolbar controls for session lifecycle, focus/break stopwatches, timer reset, floating-timer settings, and opening `sites.html`. |
| `app/frontend/sites.html`, `sites.js` | Extension tab | Dedicated management view with two sections: **Websites blocked** (`always`) and **Blocked during focus session** (`groups.focus`). |
| `app/frontend/blocked.html`, `blocked.js` | Extension page (redirect target) | Intention gate displayed when a blocked site is accessed; grants a timed visit pass (`allow`) or starts a break (`break`, shown only during active focus). |
| `app/frontend/floating.js` | Content script (`http(s)`) | Closed Shadow DOM overlay displaying the live stopwatch, hover mode switch, drag/wall-snap controls, and visit-pass reminder (or standalone reminder outside focus). |
| `app/frontend/styles.css` | Extension pages | Shared high-contrast monochrome stylesheet for `popup.html`, `sites.html`, and `blocked.html`. |
| `images/logo-{16,48,128}.png` | Static assets | Toolbar, extension, and header brand icons. |
| `app/backend/ml/`, `public/` | Empty placeholders | Reserved directories with no implemented modules yet (see [Section 8](#8-current-constraints-trade-offs--evolution-boundaries)). |

### Manifest Permissions & Resource Exposure

Each permission in `manifest.json` maps to a specific runtime mechanism:

- `storage`: Persists `state` and `blockingPasses` in `chrome.storage.local`, mirrors `blockingConfig` to both `chrome.storage.local` and `chrome.storage.sync`, and emits `chrome.storage.onChanged` events to frontend surfaces.
- `alarms`: Schedules `pass:<site>` timers in `refresh.js` so temporary visit passes expire even after the service worker goes idle.
- `declarativeNetRequest`: Installs and clears dynamic `main_frame` redirect rules during active focus intervals.
- `scripting`: Allows `tabs.js` to inject `app/frontend/floating.js` into tabs that were already open before a session started.
- `host_permissions` (`<all_urls>`): Required for `declarativeNetRequest` redirects across user-configured domains, reading `tab.url` in `tabs.js`, and executing `floating.js` on existing HTTP/HTTPS tabs.
- `web_accessible_resources` (`app/frontend/blocked.html`, `blocked.js`, `styles.css` for `<all_urls>`): Required so `declarativeNetRequest` redirect rules can redirect web-origin top-level navigations to the extension's interruption page.

---

## 3. State Model & Persistence (`state.js` & `blocking.js`)

Durable state is split across three storage keys so session resets or reloads never erase website-blocking settings:

### `state` (`chrome.storage.local`)

| Field | Type | Default | Purpose |
| --- | --- | --- | --- |
| `sessionInitialized` | `boolean` | `true` | Migration sentinel; legacy states missing this flag are reset to an inactive session on load. |
| `sessionActive` | `boolean` | `false` | Whether an overarching work session is active. |
| `sessionStartedAt` | `number \| null` | `null` | Epoch ms when the current session started (displayed as `"STARTED"` time in `popup.js`). |
| `sessionTickStartedAt` | `number \| null` | `null` | Epoch ms when the session last resumed; `null` while inactive or while the session is paused. |
| `mode` | `"idle" \| "focus" \| "break"` | `"idle"` | Active stopwatch mode within a session. |
| `sessionElapsed` | `number` | `0` | Accumulated session duration (ms) flushed on session pause or end. |
| `focusElapsed` | `number` | `0` | Accumulated focus duration (ms) across pauses/breaks within the session. |
| `focusStartedAt` | `number \| null` | `null` | Epoch ms when the current running focus interval began. |
| `breakElapsed` | `number` | `0` | Accumulated break duration (ms) within the session. |
| `breakStartedAt` | `number \| null` | `null` | Epoch ms when the current running break interval began. |
| `floatingClosed` | `boolean` | `false` | Hides the floating timer widget across all tabs until restored from `popup.js` (does not hide standalone visit reminders). |
| `floatingCollapsed` | `boolean` | `false` | Collapses the floating widget's readout and reminder card to a compact pill. |
| `floatingSnap` | `boolean` | `true` | Enables magnetic snapping to the nearest viewport wall on drag end. |
| `floatingWall` | `"top" \| "right" \| "bottom" \| "left"` | `"right"` | Viewport edge the floating widget snaps to when `floatingSnap` is enabled. |
| `floatingPosition` | `{ x: number, y: number } \| null` | `null` | Last persisted pixel coordinates from user dragging. |

### `blockingConfig` (`chrome.storage.local` + `chrome.storage.sync`)

| Field | Type | Default | Purpose |
| --- | --- | --- | --- |
| `version` | `number` | `1` | Schema version for blocking configuration. |
| `always` | `string[]` | `[]` | Normalized hostnames blocked independently of any focus session. |
| `groups.focus` | `string[]` | `[]` | Normalized hostnames blocked automatically during an active, running focus interval. |

### `blockingPasses` (`chrome.storage.local`)

| Field | Type | Default | Purpose |
| --- | --- | --- | --- |
| `allowedUntil` | `Record<string, number>` | `{}` | Map of normalized site -> epoch ms expiration timestamp for active visit passes. |
| `allowedReasons` | `Record<string, string>` | `{}` | Map of normalized site -> trimmed intention string shown in `floating.js`. |
| `visitMinutes` | `number` | `5` | Last-used visit pass duration in minutes (`DEFAULT_VISIT_MINUTES = 5`, capped at `MAX_VISIT_MINUTES = 1440`). |

### Elapsed Time Derivation

Both `popup.js` and `floating.js` compute the displayed stopwatch duration with the same formula:

```js
const focusMs = state.focusElapsed +
  (state.mode === "focus" && state.focusStartedAt !== null ? Date.now() - state.focusStartedAt : 0);

const breakMs = state.breakElapsed +
  (state.mode === "break" && state.breakStartedAt !== null ? Date.now() - state.breakStartedAt : 0);
```

Because `pauseSession` flushes `now - *StartedAt` into `*Elapsed` and nulls `*StartedAt`, this formula automatically freezes the displayed clock while a session is paused without requiring extra UI branching.

### Read-Time Migrations & Recovery (`getState()`, `getBlockingConfig()`, `getBlockingPasses()`)

- **Schema backfilling (`getState()`)**: Missing session and floating fields are populated with safe defaults; legacy `sites`, `allowedUntil`, `allowedReasons`, `visitMinutes`, and `floatingCorner` are cleaned from `state` once migrated.
- **Pre-session reset (`getState()`)**: If `sessionInitialized` is falsy, `getState()` settles any running `sessionTickStartedAt`, sets `sessionInitialized = true`, deactivates the session, and resets `mode` to `"idle"` without clearing `blockingPasses` for independently blocked sites.
- **Orphaned timer settlement (`getState()`)**: If `sessionActive` is `true` while `sessionTickStartedAt === null` (session paused), any non-null `focusStartedAt` or `breakStartedAt` is flushed into its elapsed accumulator and cleared to `null`.
- **Blocking config recovery (`getBlockingConfig()`)**: Reads `blockingConfig` from `chrome.storage.local`, falls back to `chrome.storage.sync`, and otherwise migrates any legacy `state.sites` into `always` before persisting to both `local` and `sync`.
- **Visit pass migration (`getBlockingPasses()`)**: Reads `blockingPasses` from `chrome.storage.local`, or migrates legacy `state.{allowedUntil, allowedReasons, visitMinutes}`.

---

## 4. Session & Stopwatch State Machine

![Get Done Session and Stopwatch State Machine](diagrams/session-state-machine.svg)

State transitions operate along two distinct axes that are easy to conflate if not separated explicitly:

- **Session lifecycle** (`sessionActive` and `sessionTickStartedAt`): Controls whether a work session exists and whether time is currently advancing. A **session pause** (`pauseSession`) freezes whichever stopwatch is active (`focus` or `break`), blurs controls in the popup, suspends website blocking, and prevents `start`, `break`, or `endBreak` until `resumeSession` is called.
- **Stopwatch mode** (`mode: "idle" | "focus" | "break"`): Controls what the user is doing inside a running session. A **focus pause** (`pause`) transitions `mode` from `"focus"` to `"idle"`—stopping the focus stopwatch and lifting website blocks—while leaving the session itself running (`sessionTickStartedAt !== null`).

Website blocking combines two independent layers evaluated by `getEffectiveBlockedSites(config, state)`:

1. **Always-blocked (`config.always`)**: Enforced continuously, regardless of session state, except when an active break is running.
2. **Focus-triggered (`config.groups.focus`)**: Enforced only while `state.sessionActive && state.sessionTickStartedAt !== null && state.mode === "focus"`.
3. **Break suspension**: While `state.sessionActive && state.sessionTickStartedAt !== null && state.mode === "break"`, all blocking (both `always` and `groups.focus`) is temporarily suspended.

This exact truth table is enforced consistently across `refresh.js`, `sites.js`, `actions.js`, and `floating.js`.

---

## 5. Command Handling & IPC Contract (`actions.js`)

All frontend surfaces communicate with the service worker through `chrome.runtime.sendMessage({ type, ... })`. In `app.js`, the listener invokes `handle(message)` asynchronously (`return true`) and replies with either `{ ok: true, state }` or `{ ok: false, error: error.message }`.

| Action `type` | Payload Fields | Preconditions / Validation | State Mutation | Runs `refresh()`? |
| --- | --- | --- | --- | --- |
| `get` | — | None | None (runs lazy migrations via `getState()`) | Yes |
| `startSession` | — | No-op if `sessionActive` is already `true` | Activates session, sets `sessionStartedAt` & `sessionTickStartedAt = now`, resets `mode = "idle"`, zeroes all elapsed counters, clears focus-only passes | Yes |
| `pauseSession` | — | Active & running (`sessionTickStartedAt !== null`) | Flushes `sessionElapsed` and active `focusElapsed`/`breakElapsed`; nulls `sessionTickStartedAt`, `focusStartedAt`, `breakStartedAt` | Yes |
| `resumeSession` | — | Active & paused (`sessionTickStartedAt === null`) | Sets `sessionTickStartedAt = now`; restores `focusStartedAt` or `breakStartedAt` if `mode` is `"focus"` or `"break"` | Yes |
| `endSession` | — | No-op if `sessionActive` is `false` | Flushes `sessionElapsed`, sets `sessionActive = false`, `mode = "idle"`, zeroes focus/break elapsed, nulls timestamps, clears focus-only passes | Yes |
| `start` | — | Requires active, unpaused session; transitions only from `"idle"` | Sets `mode = "focus"`, `focusStartedAt = now`, `breakStartedAt = null` | Yes |
| `pause` | — | Only when `mode === "focus"` | Flushes `focusElapsed`, nulls `focusStartedAt`, sets `mode = "idle"` | Yes |
| `reset` | — | Requires `sessionActive` | In `"break"`, zeroes `breakElapsed` and sets `breakStartedAt = now`; otherwise zeroes `focusElapsed` (and resets `focusStartedAt` if focusing and unpaused) | Yes |
| `break` | Optional `site` | Active & unpaused session; if `site` is provided (from `blocked.js`), `site` must be in `getEffectiveBlockedSites()` and `mode === "focus"` | Flushes `focusElapsed` if coming from `"focus"`, sets `mode = "break"`, `breakStartedAt = now` | Yes |
| `endBreak` | — | `mode === "break"` and unpaused session | Flushes `breakElapsed`, sets `mode = "focus"`, `focusStartedAt = now`, `breakStartedAt = null` | Yes |
| `addSite` | `site`, optional `scope` (`"always" \| "focus"`, default `"always"`) | Validated and normalized via `normalizeSite(site)` | Appends normalized domain to `blockingConfig.always` or `blockingConfig.groups.focus` (deduplicated within scope) and saves to `local` + `sync` | Yes |
| `removeSite` | `site`, optional `scope` (`"always" \| "focus"`, default `"always"`) | Validated `scope` | Filters `site` out of target scope, saves `blockingConfig`; deletes `allowedUntil[site]`/`allowedReasons[site]` if `site` is not in either scope | Yes |
| `allow` | `site`, `intention`, optional `minutes` | Non-empty trimmed `intention`; integer `minutes` in `1..1440` (values above `1440` clamped to `MAX_VISIT_MINUTES`); `site` in `getEffectiveBlockedSites()` | Updates `blockingPasses.visitMinutes`, sets `allowedUntil[site] = now + minutes * 60000`, stores `allowedReasons[site]` | Yes |
| `endVisit` | `site` | `isKnownBlockedSite(site, blockingConfig)` and `allowedUntil[site] > now` | Deletes `allowedUntil[site]` and `allowedReasons[site]` | Yes |
| `floating` | `action`, plus `enabled` (`snap`) or `x`, `y`, `wall` (`move`) | `action` in `collapse`, `expand`, `close`, `restore`, `snap`, `move`; `move` validates finite `x`, `y` and `wall` in `top\|right\|bottom\|left` | Mutates floating UI fields (`floatingCollapsed`, `floatingClosed`, `floatingSnap`, `floatingPosition`, `floatingWall`) and writes directly via `chrome.storage.local.set({ state })` | **No** (fast path) |

### Why `floating` Bypasses `refresh()`

Dragging, collapsing, or snapping the floating stopwatch does not affect blocking rules, alarms, or tab redirects. Persisting directly to `chrome.storage.local` avoids tearing down and rebuilding `declarativeNetRequest` rules or querying every browser tab on every drag release, while still triggering `chrome.storage.onChanged` so every open tab repositions its widget immediately.

---

## 6. Dual-Layer Blocking & Visit Pass Lifecycle

![Dual-Layer Blocking and Intentional Visit Pass Lifecycle](diagrams/visit-pass-flow.svg)

Blocking a distracting site reliably requires **two distinct enforcement layers** because network interception and tab inspection cover different browser events:

1. **Network-level interception (`chrome.declarativeNetRequest`)**: Handles *new* top-level document navigations (`resourceTypes: ["main_frame"]`) before the destination page even begins loading. In `refresh.js`, every blocked domain without an active pass gets a dynamic rule (`id: index + 1`, `priority: 1`) matching `requestDomains: [site]` and redirecting to `chrome-extension://<id>/app/frontend/blocked.html?site=<site>`.
2. **Tab-level enforcement (`app/backend/tabs.js`)**: Handles *already-open* tabs (such as a `youtube.com` tab left open before the user clicked **Start focusing**) and single-page-application URL changes. `app.js` hooks `tabs.onActivated`, `tabs.onUpdated` (when `changeInfo.url` changes), and `windows.onFocusChanged`, while `refresh.js` sweeps all tabs via `checkOpenTabs()`. When `blockedSiteForUrl(tab.url, state)` matches, `checkTab()` calls `chrome.tabs.update(tabId, { url: blockedUrl })`.

### Domain Normalization vs. Hostname Matching (`sites.js`)

- **`normalizeSite(input)`** runs when adding a site: it trims and lowercases the input, prepends `https://` if no scheme is present, parses with `new URL(...)`, enforces `http:` or `https:` with at least one dot in the hostname, and strips any leading `www.`. Entering `https://www.youtube.com/watch?v=123` stores `"youtube.com"`.
- **`blockedSiteForUrl(url, state)`** runs during tab inspection: it parses `http:`/`https:` URLs and matches saved entries when `hostname === site || hostname.endsWith("." + site)`—so saving `"youtube.com"` blocks `youtube.com`, `www.youtube.com`, and `m.youtube.com`, matching `declarativeNetRequest`'s `requestDomains` subdomain semantics.

### Concrete Walkthrough: Temporary Visit Pass for `youtube.com`

1. **Blocked**: Opening `https://www.youtube.com` (in either `always` or `groups.focus` while focusing) triggers the DNR redirect (or `tabs.update` if already open) to `app/frontend/blocked.html?site=youtube.com`.
2. **Intention declared**: On the interruption page, the user enters `"Watch CS lecture on MV3 alarms"` and sets `10` minutes. Submitting sends `{ type: "allow", site: "youtube.com", intention: "...", minutes: "10" }`.
3. **Pass activated**: `actions.js` updates `blockingPasses` (`allowedUntil["youtube.com"] = now + 600000`, `allowedReasons["youtube.com"] = "Watch CS lecture..."`, and `visitMinutes = 10`), then calls `refresh()`. `refresh()` excludes `"youtube.com"` from the rebuilt DNR rules, creates an alarm named `"pass:youtube.com"` with `{ when: until }`, and writes `state` and `blockingPasses` to storage. `blocked.js` receives `{ ok: true, state }` and executes `location.replace("https://youtube.com/")`.
4. **Live reminder**: On `youtube.com`, `floating.js` matches `location.hostname` against `effectiveBlockedSites()` + `blockingPasses` and reveals the reminder card (paired with the stopwatch during a session, or as a standalone draggable `"INTENTIONAL VISIT"` card outside a session) showing the countdown, favicon (with single-letter fallback on load error), stated intention, and hover-revealed **End** button.
5. **Automatic or manual expiration**: Either the user clicks **End** (sending `{ type: "endVisit", site: "youtube.com" }`) or Chrome fires `chrome.alarms.onAlarm` for `"pass:youtube.com"` at `until`. Both paths converge on `refresh()`, which prunes expired `blockingPasses` entries, re-installs the DNR redirect rule for `"youtube.com"`, and sweeps open tabs via `checkOpenTabs()` to redirect any open `youtube.com` tab back to `blocked.html`.

---

## 7. Frontend Surfaces & Cross-Context Synchronization

The four frontend surfaces differ intentionally in how they obtain state and isolate styling:

| Surface | Delivery Mechanism | State Sync Model | Clock Update | Styling |
| --- | --- | --- | --- | --- |
| **Popup** (`popup.html`, `popup.js`) | Toolbar action popup | Request/response (`act("get")` on open; re-renders from each command response) | `250ms` `setInterval(tick)` | Shared `styles.css` (`.popup`, `.on-break`, `.session-paused`) |
| **Site Manager** (`sites.html`, `sites.js`) | Extension tab opened from popup | Request/response (`send("get")`, `addSite`, `removeSite`) | None | Shared `styles.css` (`.sites-page`) |
| **Intention Gate** (`blocked.html`, `blocked.js`) | Redirect target (`?site=<domain>`) | Request/response (`get` loads saved `visitMinutes`; `allow`/`break` redirects to `https://<site>/`) | None | Shared `styles.css` (`.blocked-page`) |
| **Floating Timer** (`floating.js`) | Manifest `content_scripts` (`document_idle`) **and** programmatic `chrome.scripting.executeScript` from `tabs.js` | Initial `chrome.storage.local.get(["state", "blockingConfig", "blockingPasses"])` + reactive `chrome.storage.onChanged` listener; sends `floating`, `break`, `endBreak`, and `endVisit` via `runtime.sendMessage` | `1000ms` `setInterval(render)` | Inline `<style>` inside a **closed Shadow DOM** |

### Floating Widget Mechanics (`floating.js`)

Because `floating.js` executes inside third-party web pages, it relies on four safeguards that extension pages do not need:

- **Idempotent versioned mounting**: On load, the IIFE checks `document.getElementById("get-done-floating-timer")`. If an element with `dataset.version === "13"` already exists, it exits immediately; otherwise it removes any older version before mounting. This makes repeated calls to `chrome.scripting.executeScript` from `tabs.js` safe and allows seamless upgrades after extension reloads.
- **Closed Shadow DOM encapsulation**: Mounting inside `host.attachShadow({ mode: "closed" })` with `:host { all: initial; position: fixed; z-index: 2147483647; }` isolates the widget from host-page CSS resets and prevents page scripts from inspecting or mutating its internal DOM.
- **Pointer-captured dragging & wall snapping**: Dragging uses Pointer Events (`setPointerCapture`) on the `.grip` button with viewport clamping (`clamp()`). On `pointerup` / `pointercancel`, `finishDrag()` computes the nearest viewport edge (`top`, `right`, `bottom`, `left`), applies a spring CSS transition (disabled when `prefers-reduced-motion: reduce` matches or `floatingSnap === false`), and persists `{ x, y, wall }` via `{ type: "floating", action: "move" }`. A `ResizeObserver` on `.shell` keeps the widget clamped inside the viewport whenever hover actions or the visit-reminder card change its height.
- **Dual injection path**: Declaring `floating.js` in `manifest.json` covers newly loaded pages automatically, while `checkTab()` in `tabs.js` covers HTTP/HTTPS tabs that were already open before the user started focusing or taking a break.

### Intention Gate Details (`blocked.js`)

`blocked.js` formats a recognizable tab title from the `?site=` parameter using a small `knownNames` lookup (`youtube.com` -> `"YouTube"`, `tiktok.com` -> `"TikTok"`, `github.com` -> `"GitHub"`, `monkeytype.com` -> `"Monkeytype"`) with a capitalized subdomain/root fallback (`"<Name> · Pause for a moment · Get Done"`). The intention textarea caps input at `240` characters in HTML and the numeric input bounds visit time to `1..1440` minutes.

---

## 8. Current Constraints, Trade-offs & Evolution Boundaries

Documenting the current architecture accurately requires naming its deliberate simplifications and existing boundaries:

- **Root-domain redirect after unblocking**: `declarativeNetRequest` redirects to `blocked.html?site=<domain>` without capturing the original URL path or query parameters. Consequently, granting a visit pass or starting a break from `blocked.js` navigates to `https://<site>/` rather than the deep link the user originally opened.
- **Local-only session state with synced block rules**: Session timers, floating preferences, and active `blockingPasses` remain local in `chrome.storage.local`, while `blockingConfig` mirrors to `chrome.storage.sync`. Cross-device session sync remains a future feature.
- **Unserialized read-modify-write in `handle()`**: Each call to `handle(message)` performs `await getState()`, mutates the returned object, and writes it back asynchronously without an explicit lock or command queue. This is reliable for sequential user clicks, but concurrent writers (such as future background ML inference or sync jobs) would require serializing mutations through a queue.
- **No automated test suite or bundler**: All modules run directly in Chrome without transpilation, linting, or unit tests in the repository.
- **Reserved roadmap directories**: `app/backend/ml/` and `public/` currently exist as empty directories in the repository, corresponding to planned features noted in [README.md](../README.md) (local ML focus-energy prediction, session sync, and a companion mobile experience).
