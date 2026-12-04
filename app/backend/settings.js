// Keep Pomodoro timer durations and alert preferences together so the popup,
// floating timer, and settings page share one validated source of truth.
export const MIN_TIMER_MINUTES = 1;
export const MAX_TIMER_MINUTES = 1440;
export const TIMER_MODES = ["focus", "shortBreak", "longBreak"];

export const DEFAULT_TIMER_SETTINGS = {
    version: 1,
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    soundEnabled: true
};

// Doubly circular linked list linking focus <-> shortBreak <-> longBreak.
export const MODE_RING = {
    focus: { prev: "longBreak", next: "shortBreak" },
    shortBreak: { prev: "focus", next: "longBreak" },
    longBreak: { prev: "shortBreak", next: "focus" }
};

export function stepMode(currentMode, direction) {
    const node = MODE_RING[currentMode] || MODE_RING.focus;
    if (direction === "prev") return node.prev;
    if (direction === "next") return node.next;
    throw new Error("Invalid carousel direction.");
}

export function shortestSlideDirection(fromMode, toMode) {
    const node = MODE_RING[fromMode];
    if (!node) return "next";
    return node.prev === toMode ? "prev" : "next";
}

function normalizeMinutes(value, fallback) {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= MIN_TIMER_MINUTES && parsed <= MAX_TIMER_MINUTES
        ? parsed
        : fallback;
}

export function normalizeTimerSettings(raw) {
    return {
        version: 1,
        focusMinutes: normalizeMinutes(raw?.focusMinutes, DEFAULT_TIMER_SETTINGS.focusMinutes),
        shortBreakMinutes: normalizeMinutes(raw?.shortBreakMinutes, DEFAULT_TIMER_SETTINGS.shortBreakMinutes),
        longBreakMinutes: normalizeMinutes(raw?.longBreakMinutes, DEFAULT_TIMER_SETTINGS.longBreakMinutes),
        soundEnabled: raw?.soundEnabled !== undefined ? Boolean(raw.soundEnabled) : DEFAULT_TIMER_SETTINGS.soundEnabled
    };
}

function assertValidMinutes(value, label, fallback) {
    if (value === undefined || value === null || value === "") {
        return fallback;
    }
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < MIN_TIMER_MINUTES || parsed > MAX_TIMER_MINUTES) {
        throw new Error(`${label} duration must be a whole number from ${MIN_TIMER_MINUTES} to ${MAX_TIMER_MINUTES} minutes.`);
    }
    return parsed;
}

export function validateTimerSettings(input) {
    if (!input || typeof input !== "object") {
        throw new Error("Invalid timer settings.");
    }
    return {
        version: 1,
        focusMinutes: assertValidMinutes(input.focusMinutes, "Focus session", DEFAULT_TIMER_SETTINGS.focusMinutes),
        shortBreakMinutes: assertValidMinutes(input.shortBreakMinutes, "Short break", DEFAULT_TIMER_SETTINGS.shortBreakMinutes),
        longBreakMinutes: assertValidMinutes(input.longBreakMinutes, "Long break", DEFAULT_TIMER_SETTINGS.longBreakMinutes),
        soundEnabled: input.soundEnabled !== undefined ? Boolean(input.soundEnabled) : DEFAULT_TIMER_SETTINGS.soundEnabled
    };
}

export function durationMsForMode(mode, settings = DEFAULT_TIMER_SETTINGS) {
    const normalized = normalizeTimerSettings(settings);
    switch (mode) {
        case "shortBreak": return normalized.shortBreakMinutes * 60 * 1000;
        case "longBreak": return normalized.longBreakMinutes * 60 * 1000;
        default: return normalized.focusMinutes * 60 * 1000;
    }
}

export async function saveTimerSettings(settings) {
    const normalized = normalizeTimerSettings(settings);
    await chrome.storage.local.set({ timerSettings: normalized });
    try {
        await chrome.storage.sync.set({ timerSettings: normalized });
    } catch { /* Sync may be disabled or unavailable in this browser profile. */ }
    return normalized;
}

export async function getTimerSettings() {
    const { timerSettings: localSettings } = await chrome.storage.local.get("timerSettings");
    if (localSettings && typeof localSettings === "object") {
        return normalizeTimerSettings(localSettings);
    }
    try {
        const { timerSettings: syncSettings } = await chrome.storage.sync.get("timerSettings");
        if (syncSettings && typeof syncSettings === "object") {
            const normalized = normalizeTimerSettings(syncSettings);
            await chrome.storage.local.set({ timerSettings: normalized });
            return normalized;
        }
    } catch { /* Fall back to local defaults if sync storage is unavailable. */ }
    return saveTimerSettings(DEFAULT_TIMER_SETTINGS);
}
