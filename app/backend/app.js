// Connect Chrome events to the focus session and independent blocking rules so
// blocking and the floating widget follow someone across pages and restarts.
import { handle } from "./actions.js";
import { normalizeBlockingConfig } from "./blocking.js";
import { refresh } from "./refresh.js";
import { checkTab, checkOpenTabs } from "./tabs.js";

// Respond to choices made in the popup, blocked page, and floating timer.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    handle(message).then(state => sendResponse({ ok: true, state }))
        .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
});

// Restore blocking when a visit ends, the extension starts, or synced rules arrive.
chrome.alarms.onAlarm.addListener(() => { refresh(); });
chrome.runtime.onStartup.addListener(() => { refresh(); });
chrome.runtime.onInstalled.addListener(() => { refresh(); });
chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== "sync" || !changes.blockingConfig?.newValue) return;
    const normalized = normalizeBlockingConfig(changes.blockingConfig.newValue);
    const { blockingConfig: currentLocal } = await chrome.storage.local.get("blockingConfig");
    if (JSON.stringify(currentLocal) === JSON.stringify(normalized)) return;
    await chrome.storage.local.set({ blockingConfig: normalized });
    await refresh(undefined, normalized, undefined);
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
