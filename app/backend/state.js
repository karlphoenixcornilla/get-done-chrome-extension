// Keep the session and floating timer choices together so the stopwatches can
// pick up where someone left off after the extension restarts. Website blocking
// rules and visit passes live separately in blocking.js.

// Start with empty stopwatches because focus and breaks should last as long as
// someone needs, rather than ending at a fixed Pomodoro time.
export function initialState() {
    return {
        sessionInitialized: true, sessionActive: false,
        sessionStartedAt: null, sessionTickStartedAt: null,
        mode: "idle", sessionElapsed: 0, focusElapsed: 0, focusStartedAt: null,
        breakElapsed: 0, breakStartedAt: null,
        floatingClosed: false, floatingCollapsed: false, floatingSnap: true,
        floatingWall: "right", floatingPosition: null
    };
}

// Bring saved sessions up to date and stop old running timers when needed, so
// a restart does not count time when someone was not actually focusing.
export async function getState() {
    const { state } = await chrome.storage.local.get("state");
    if (!state) return initialState();
    delete state.sites;
    delete state.allowedUntil;
    delete state.allowedReasons;
    delete state.visitMinutes;
    if (!Object.hasOwn(state, "sessionActive")) {
        state.sessionActive = false;
        state.sessionStartedAt = null;
    }
    if (!Object.hasOwn(state, "sessionElapsed")) {
        state.sessionElapsed = state.focusElapsed + state.breakElapsed;
        state.focusElapsed = 0;
        state.breakElapsed = 0;
    }
    if (!Object.hasOwn(state, "sessionTickStartedAt")) {
        state.sessionTickStartedAt = null;
    }
    if (!Object.hasOwn(state, "floatingClosed")) state.floatingClosed = false;
    if (!Object.hasOwn(state, "floatingCollapsed")) state.floatingCollapsed = false;
    if (!Object.hasOwn(state, "floatingSnap")) state.floatingSnap = true;
    if (!Object.hasOwn(state, "floatingWall")) {
        state.floatingWall = state.floatingCorner?.endsWith("left") ? "left" : "right";
    }
    delete state.floatingCorner;
    if (!Object.hasOwn(state, "floatingPosition")) state.floatingPosition = null;
    if (!state.sessionInitialized) {
        if (state.sessionActive && state.sessionTickStartedAt !== null) {
            state.sessionElapsed += Date.now() - state.sessionTickStartedAt;
        }
        state.sessionInitialized = true;
        state.sessionActive = false;
        state.sessionTickStartedAt = null;
        state.mode = "idle";
        state.focusStartedAt = null;
        state.breakStartedAt = null;
    }
    if (state.sessionActive && state.sessionTickStartedAt === null) {
        if (state.mode === "focus" && state.focusStartedAt !== null) {
            state.focusElapsed += Date.now() - state.focusStartedAt;
            state.focusStartedAt = null;
        }
        if (state.mode === "break" && state.breakStartedAt !== null) {
            state.breakElapsed += Date.now() - state.breakStartedAt;
            state.breakStartedAt = null;
        }
    }
    return state;
}
