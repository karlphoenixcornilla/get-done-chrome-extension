// Check pages people already have open, since a focus session can begin while
// they are on a useful but distracting website. This also puts the stopwatch
// on the pages they are using during focus and breaks.
import { getState } from "./state.js";
import { blockedSiteForUrl } from "./sites.js";

// Check one page when someone opens or returns to it, so an existing tab does
// not become a way to drift back into doomscrolling during focus.
export async function checkTab(tabId) {
    try {
        const tab = await chrome.tabs.get(tabId);
        if (!tab.url) return;
        const state = await getState();
        const site = blockedSiteForUrl(tab.url, state);
        if (site) {
            await chrome.tabs.update(tabId, {
                url: chrome.runtime.getURL("app/frontend/blocked.html") + `?site=${encodeURIComponent(site)}`
            });
            return;
        }
        if (state.sessionActive && (state.mode === "focus" || state.mode === "break") &&
            /^https?:\/\//.test(tab.url)) {
            await chrome.scripting.executeScript({
                target: { tabId }, files: ["app/frontend/floating.js"]
            });
        }
    } catch { /* The tab may have closed or changed before the check finished. */ }
}

// Recheck open pages when focus, breaks, or visit passes change, so every tab
// reflects the same choice instead of waiting for another navigation.
export async function checkOpenTabs(query = {}) {
    try {
        const tabs = await chrome.tabs.query(query);
        await Promise.all(tabs.map(tab => checkTab(tab.id)));
    } catch { /* Tab inspection should not prevent a state change. */ }
}
