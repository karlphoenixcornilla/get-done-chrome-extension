// Connect Chrome events to the focus session so blocking and the floating
// stopwatch follow someone as they move between pages and take breaks.
import { handle } from "./actions.js";
import { getState } from "./state.js";
import { refresh } from "./refresh.js";
import { checkTab, checkOpenTabs } from "./tabs.js";

// Respond to choices made in the popup, blocked page, and floating timer.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    handle(message).then(state => sendResponse({ ok: true, state }))
        .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
});

// Restore blocking when a visit ends or the extension starts again.
chrome.alarms.onAlarm.addListener(() => { getState().then(refresh); });
chrome.runtime.onStartup.addListener(() => { getState().then(refresh); });
chrome.runtime.onInstalled.addListener(() => { getState().then(refresh); });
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
