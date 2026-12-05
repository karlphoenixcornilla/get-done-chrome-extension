// Keep the choices from the popup, blocked page, settings page, and floating
// timer in one place so they change the same Pomodoro timer and website rules.
import { getState } from "./state.js";
import {
    TIMER_MODES,
    durationMsForMode,
    getTimerSettings,
    saveTimerSettings,
    shortestSlideDirection,
    stepMode,
    validateTimerSettings
} from "./settings.js";
import {
    MAX_VISIT_MINUTES,
    getBlockingConfig,
    saveBlockingConfig,
    getBlockingPasses,
    getEffectiveBlockedSites,
    isFocusing,
    isKnownBlockedSite,
    addSiteToConfig,
    removeSiteFromConfig,
    clearFocusOnlyPasses
} from "./blocking.js";
import { refresh, buildSnapshot } from "./refresh.js";

function setIdleMode(state, mode, direction, timerSettings) {
    const durationMs = durationMsForMode(mode, timerSettings);
    state.mode = mode;
    state.slideDirection = direction;
    state.status = "idle";
    state.durationMs = durationMs;
    state.remainingMs = durationMs;
    state.endsAt = null;
}

// Apply each user choice to the saved timer state, settings, or blocking
// rules, then reconcile alarms, blocking rules, and open tabs.
export async function handle(message) {
    let timerSettings = await getTimerSettings();
    const [state, blockingConfig, blockingPasses] = await Promise.all([
        getState(timerSettings),
        getBlockingConfig(),
        getBlockingPasses()
    ]);
    const now = Date.now();
    switch (message.type) {
        case "get":
            break;
        case "stepMode": {
            const nextMode = stepMode(state.mode, message.direction);
            if (state.mode === "focus") {
                clearFocusOnlyPasses(blockingConfig, blockingPasses);
            }
            setIdleMode(state, nextMode, message.direction, timerSettings);
            break;
        }
        case "selectMode": {
            if (!TIMER_MODES.includes(message.mode)) {
                throw new Error("Invalid timer mode.");
            }
            const direction = shortestSlideDirection(state.mode, message.mode);
            if (state.mode === "focus" && message.mode !== "focus") {
                clearFocusOnlyPasses(blockingConfig, blockingPasses);
            }
            setIdleMode(state, message.mode, direction, timerSettings);
            break;
        }
        case "start": {
            if (state.status === "running") break;
            if (!Number.isFinite(state.remainingMs) || state.remainingMs <= 0) {
                const durationMs = durationMsForMode(state.mode, timerSettings);
                state.durationMs = durationMs;
                state.remainingMs = durationMs;
            }
            state.status = "running";
            state.endsAt = now + state.remainingMs;
            break;
        }
        case "pause": {
            if (state.status !== "running") break;
            state.remainingMs = Math.max(0, state.endsAt - now);
            state.endsAt = null;
            state.status = "paused";
            break;
        }
        case "reset": {
            if (state.mode === "focus") {
                clearFocusOnlyPasses(blockingConfig, blockingPasses);
            }
            const durationMs = durationMsForMode(state.mode, timerSettings);
            state.status = "idle";
            state.durationMs = durationMs;
            state.remainingMs = durationMs;
            state.endsAt = null;
            break;
        }
        case "break": {
            if (Object.hasOwn(message, "site") &&
                (!isFocusing(state) || !getEffectiveBlockedSites(blockingConfig, state).includes(message.site))) {
                throw new Error("This site is no longer blocked.");
            }
            if (state.mode === "focus") {
                clearFocusOnlyPasses(blockingConfig, blockingPasses);
            }
            const breakDurationMs = durationMsForMode("shortBreak", timerSettings);
            state.mode = "shortBreak";
            state.slideDirection = "next";
            state.status = "running";
            state.durationMs = breakDurationMs;
            state.remainingMs = breakDurationMs;
            state.endsAt = now + breakDurationMs;
            break;
        }
        case "saveTimerSettings": {
            const validated = validateTimerSettings(message.settings);
            timerSettings = await saveTimerSettings(validated);
            if (state.status === "idle") {
                const durationMs = durationMsForMode(state.mode, timerSettings);
                state.durationMs = durationMs;
                state.remainingMs = durationMs;
            }
            break;
        }
        case "addSite": {
            const scope = message.scope ?? "always";
            addSiteToConfig(blockingConfig, message.site, scope);
            await saveBlockingConfig(blockingConfig);
            break;
        }
        case "removeSite": {
            const scope = message.scope ?? "always";
            removeSiteFromConfig(blockingConfig, message.site, scope);
            await saveBlockingConfig(blockingConfig);
            if (!isKnownBlockedSite(message.site, blockingConfig)) {
                delete blockingPasses.allowedUntil[message.site];
                delete blockingPasses.allowedReasons[message.site];
            }
            break;
        }
        case "allow": {
            const intention = String(message.intention || "").trim();
            if (!intention) throw new Error("State your intention first.");
            const requestedMinutes = Number(message.minutes ?? blockingPasses.visitMinutes);
            const minutes = Math.min(requestedMinutes, MAX_VISIT_MINUTES);
            if (!Number.isInteger(minutes) || minutes < 1) {
                throw new Error("Choose a visit time from 1 to 1440 minutes.");
            }
            if (!getEffectiveBlockedSites(blockingConfig, state).includes(message.site)) {
                throw new Error("This site is no longer blocked.");
            }
            blockingPasses.visitMinutes = minutes;
            blockingPasses.allowedUntil[message.site] = now + minutes * 60 * 1000;
            blockingPasses.allowedReasons[message.site] = intention;
            break;
        }
        case "endVisit":
            if (!isKnownBlockedSite(message.site, blockingConfig) || !(blockingPasses.allowedUntil[message.site] > now)) {
                throw new Error("This visit has already ended.");
            }
            delete blockingPasses.allowedUntil[message.site];
            delete blockingPasses.allowedReasons[message.site];
            break;
        case "floating": {
            switch (message.action) {
                case "collapse": state.floatingCollapsed = true; break;
                case "expand": state.floatingCollapsed = false; break;
                case "collapseReminder": state.reminderCollapsed = true; break;
                case "expandReminder": state.reminderCollapsed = false; break;
                case "close": state.floatingClosed = true; break;
                case "restore": state.floatingClosed = false; break;
                case "snap": state.floatingSnap = Boolean(message.enabled); break;
                case "move":
                    if (!Number.isFinite(message.x) || !Number.isFinite(message.y) ||
                        !["top", "right", "bottom", "left"].includes(message.wall)) {
                        throw new Error("Invalid timer position.");
                    }
                    state.floatingPosition = { x: Math.max(0, message.x), y: Math.max(0, message.y) };
                    state.floatingWall = message.wall;
                    break;
                default: throw new Error("Unknown floating timer action.");
            }
            await chrome.storage.local.set({ state });
            return buildSnapshot(state, blockingConfig, blockingPasses, timerSettings);
        }
        default:
            throw new Error("Unknown action.");
    }
    return refresh(state, blockingConfig, blockingPasses, timerSettings);
}
