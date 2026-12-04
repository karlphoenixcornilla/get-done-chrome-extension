// Connect Chrome events to the Pomodoro timers and blocking rules so
// timers, audio alerts, blocking, and the floating widget stay in sync.
import { handle } from "./actions.js";
import { normalizeBlockingConfig } from "./blocking.js";
import { durationMsForMode, normalizeTimerSettings } from "./settings.js";
import { getState } from "./state.js";
import { refresh } from "./refresh.js";
import { checkTab, checkOpenTabs } from "./tabs.js";

// Respond to choices made in the popup, settings page, blocked page, and floating timer.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "playChime") return false;
    handle(message).then(state => sendResponse({ ok: true, state }))
        .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
});

// Restore blocking or finish a timer when an alarm fires, Chrome starts, or synced settings arrive.
chrome.alarms.onAlarm.addListener(() => { refresh(); });
chrome.runtime.onStartup.addListener(() => { refresh(); });
chrome.runtime.onInstalled.addListener(() => { refresh(); });
chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== "sync") return;
    let updatedConfig;
    let updatedSettings;
    let updatedState;

    if (changes.blockingConfig?.newValue) {
        const normalized = normalizeBlockingConfig(changes.blockingConfig.newValue);
        const { blockingConfig: currentLocal } = await chrome.storage.local.get("blockingConfig");
        if (JSON.stringify(currentLocal) !== JSON.stringify(normalized)) {
            await chrome.storage.local.set({ blockingConfig: normalized });
            updatedConfig = normalized;
        }
    }

    if (changes.timerSettings?.newValue) {
        const normalized = normalizeTimerSettings(changes.timerSettings.newValue);
        const { timerSettings: currentLocal } = await chrome.storage.local.get("timerSettings");
        if (JSON.stringify(currentLocal) !== JSON.stringify(normalized)) {
            await chrome.storage.local.set({ timerSettings: normalized });
            updatedSettings = normalized;
            const state = await getState(normalized);
            if (state.status === "idle") {
                const durationMs = durationMsForMode(state.mode, normalized);
                state.durationMs = durationMs;
                state.remainingMs = durationMs;
                updatedState = state;
            }
        }
    }

    if (updatedConfig || updatedSettings) {
        await refresh(updatedState, updatedConfig, undefined, updatedSettings);
    }
});
// Recheck the page someone returns to, including one that was already open.
chrome.tabs.onActivated.addListener(({ tabId }) => { checkTab(tabId); });
// Check each new address so a navigation does not lead away from the task.
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.url) checkTab(tabId);
});
// Bring the active page back in sync when someone returns to the browser.
chrome.windows.onFocusChanged.addListener(windowId => {
    if (windowId !== chrome.windows.WINDOW_ID_NONE) {
        checkOpenTabs({ active: true, windowId });
    }
});
