// Keep the choices from the popup, blocked page, and floating timer in one
// place so they change the same focus session and website passes.
import { getState } from "./state.js";
import {
    MAX_VISIT_MINUTES,
    getBlockingConfig,
    saveBlockingConfig,
    getBlockingPasses,
    getEffectiveBlockedSites,
    isKnownBlockedSite,
    addSiteToConfig,
    removeSiteFromConfig,
    clearFocusOnlyPasses
} from "./blocking.js";
import { refresh, buildSnapshot } from "./refresh.js";

// Apply each choice to the saved session, then update blocking and open pages.
// The stopwatches follow the person's focus and need for rest rather than a
// fixed countdown; a website pass also keeps their reason in view.
export async function handle(message) {
    const [state, blockingConfig, blockingPasses] = await Promise.all([
        getState(),
        getBlockingConfig(),
        getBlockingPasses()
    ]);
    const now = Date.now();
    switch (message.type) {
        case "get": break;
        case "startSession":
            if (!state.sessionActive) {
                state.sessionActive = true;
                state.sessionStartedAt = now;
                state.sessionTickStartedAt = now;
                state.mode = "idle";
                state.sessionElapsed = 0;
                state.focusElapsed = 0;
                state.focusStartedAt = null;
                state.breakElapsed = 0;
                state.breakStartedAt = null;
                clearFocusOnlyPasses(blockingConfig, blockingPasses);
            }
            break;
        case "pauseSession":
            if (state.sessionActive && state.sessionTickStartedAt !== null) {
                state.sessionElapsed += now - state.sessionTickStartedAt;
                state.sessionTickStartedAt = null;
                if (state.mode === "focus") {
                    state.focusElapsed += now - state.focusStartedAt;
                    state.focusStartedAt = null;
                }
                if (state.mode === "break") {
                    state.breakElapsed += now - state.breakStartedAt;
                    state.breakStartedAt = null;
                }
            }
            break;
        case "resumeSession":
            if (state.sessionActive && state.sessionTickStartedAt === null) {
                state.sessionTickStartedAt = now;
                if (state.mode === "focus") state.focusStartedAt = now;
                if (state.mode === "break") state.breakStartedAt = now;
            }
            break;
        case "endSession":
            if (state.sessionActive) {
                if (state.sessionTickStartedAt !== null) {
                    state.sessionElapsed += now - state.sessionTickStartedAt;
                }
                state.sessionActive = false;
                state.sessionTickStartedAt = null;
                state.mode = "idle";
                state.focusElapsed = 0;
                state.breakElapsed = 0;
                state.focusStartedAt = null;
                state.breakStartedAt = null;
                clearFocusOnlyPasses(blockingConfig, blockingPasses);
            }
            break;
        case "start":
            if (!state.sessionActive) throw new Error("Start a session first.");
            if (state.sessionTickStartedAt === null) throw new Error("Resume the session first.");
            if (state.mode === "idle") {
                state.mode = "focus";
                state.focusStartedAt = now;
                state.breakStartedAt = null;
            }
            break;
        case "pause":
            if (state.mode === "focus") {
                if (state.focusStartedAt !== null) state.focusElapsed += now - state.focusStartedAt;
                state.focusStartedAt = null;
                state.mode = "idle";
            }
            break;
        case "reset":
            if (!state.sessionActive) throw new Error("Start a session first.");
            if (state.mode === "break") {
                state.breakElapsed = 0;
                state.breakStartedAt = now;
            } else {
                state.focusElapsed = 0;
                if (state.mode === "focus") {
                    state.focusStartedAt = state.sessionTickStartedAt === null ? null : now;
                }
            }
            break;
        case "break":
            if (!state.sessionActive) throw new Error("Start a session first.");
            if (state.sessionTickStartedAt === null) throw new Error("Resume the session first.");
            if (Object.hasOwn(message, "site") &&
                (!getEffectiveBlockedSites(blockingConfig, state).includes(message.site) || state.mode !== "focus")) {
                throw new Error("This site is no longer blocked.");
            }
            if (state.mode === "break") break;
            if (state.mode === "focus") {
                if (state.focusStartedAt !== null) state.focusElapsed += now - state.focusStartedAt;
                state.focusStartedAt = null;
            }
            state.mode = "break";
            state.breakStartedAt = now;
            break;
        case "endBreak":
            if (state.mode === "break") {
                if (state.sessionTickStartedAt === null) throw new Error("Resume the session first.");
                if (state.breakStartedAt !== null) state.breakElapsed += now - state.breakStartedAt;
                state.mode = "focus";
                state.focusStartedAt = now;
                state.breakStartedAt = null;
            }
            break;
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
            return buildSnapshot(state, blockingConfig, blockingPasses);
        }
        default: throw new Error("Unknown action.");
    }
    return refresh(state, blockingConfig, blockingPasses);
}
