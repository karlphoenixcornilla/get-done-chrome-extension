// Keep the Pomodoro timer state and floating timer choices together so the
// countdown can resume accurately after the service worker sleeps or restarts.
// Timer duration settings and website blocking rules live in their own modules.
import {
    DEFAULT_TIMER_SETTINGS,
    TIMER_MODES,
    durationMsForMode
} from "./settings.js";

const LEGACY_STATE_KEYS = [
    "sites",
    "allowedUntil",
    "allowedReasons",
    "visitMinutes",
    "floatingCorner",
    "sessionInitialized",
    "sessionActive",
    "sessionStartedAt",
    "sessionTickStartedAt",
    "sessionElapsed",
    "focusElapsed",
    "focusStartedAt",
    "breakElapsed",
    "breakStartedAt"
];

const VALID_WALLS = ["top", "right", "bottom", "left"];

export function initialState(settings = DEFAULT_TIMER_SETTINGS) {
    const durationMs = durationMsForMode("focus", settings);
    return {
        mode: "focus",
        slideDirection: "next",
        status: "idle",
        durationMs,
        remainingMs: durationMs,
        endsAt: null,
        floatingClosed: false,
        floatingCollapsed: false,
        reminderCollapsed: false,
        floatingSnap: true,
        floatingWall: "right",
        floatingPosition: null
    };
}

// Bring saved state up to date, migrate floating widget fields, and clear
// legacy session/stopwatch keys when upgrading from earlier versions.
export async function getState(settings = DEFAULT_TIMER_SETTINGS) {
    const { state } = await chrome.storage.local.get("state");
    if (!state || typeof state !== "object") return initialState(settings);

    const legacyWall = state.floatingCorner?.endsWith("left") ? "left" : "right";
    for (const key of LEGACY_STATE_KEYS) {
        delete state[key];
    }

    if (!Object.hasOwn(state, "floatingClosed")) state.floatingClosed = false;
    if (!Object.hasOwn(state, "floatingCollapsed")) state.floatingCollapsed = false;
    if (!Object.hasOwn(state, "reminderCollapsed")) state.reminderCollapsed = false;
    if (!Object.hasOwn(state, "floatingSnap")) state.floatingSnap = true;
    if (!VALID_WALLS.includes(state.floatingWall)) {
        state.floatingWall = legacyWall;
    }
    if (
        !state.floatingPosition ||
        typeof state.floatingPosition !== "object" ||
        !Number.isFinite(state.floatingPosition.x) ||
        !Number.isFinite(state.floatingPosition.y)
    ) {
        state.floatingPosition = null;
    }

    const validMode = TIMER_MODES.includes(state.mode);
    const validStatus = state.status === "idle" || state.status === "running" || state.status === "paused";
    if (!validMode || !validStatus) {
        const fallback = initialState(settings);
        state.mode = fallback.mode;
        state.slideDirection = fallback.slideDirection;
        state.status = fallback.status;
        state.durationMs = fallback.durationMs;
        state.remainingMs = fallback.remainingMs;
        state.endsAt = fallback.endsAt;
        return state;
    }

    if (state.slideDirection !== "prev" && state.slideDirection !== "next") {
        state.slideDirection = "next";
    }

    const modeDurationMs = durationMsForMode(state.mode, settings);
    if (!Number.isFinite(state.durationMs) || state.durationMs <= 0) {
        state.durationMs = modeDurationMs;
    }

    if (state.status === "running") {
        if (!Number.isFinite(state.endsAt)) {
            state.status = "idle";
            state.durationMs = modeDurationMs;
            state.remainingMs = modeDurationMs;
            state.endsAt = null;
        } else {
            state.remainingMs = Math.max(0, state.endsAt - Date.now());
        }
    } else if (state.status === "paused") {
        state.endsAt = null;
        if (!Number.isFinite(state.remainingMs) || state.remainingMs < 0) {
            state.status = "idle";
            state.durationMs = modeDurationMs;
            state.remainingMs = modeDurationMs;
        }
    } else {
        state.endsAt = null;
        state.durationMs = modeDurationMs;
        state.remainingMs = modeDurationMs;
    }

    return state;
}
