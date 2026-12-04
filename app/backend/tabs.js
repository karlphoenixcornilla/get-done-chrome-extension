// Check pages people already have open, since a site can be blocked
// independently or when a focus timer begins. This also puts the floating
// timer or standalone visit reminder on the pages they are visiting.
import { getState } from "./state.js";
import { getTimerSettings } from "./settings.js";
import { getBlockingConfig, getBlockingPasses } from "./blocking.js";
import { blockedSiteForUrl, activePassSiteForUrl } from "./sites.js";

// Check one page when someone opens or returns to it, so an existing tab does
// not become a way to drift back into doomscrolling.
export async function checkTab(tabId) {
    try {
        const tab = await chrome.tabs.get(tabId);
        if (!tab.url) return;
        const timerSettings = await getTimerSettings();
        const [state, blockingConfig, blockingPasses] = await Promise.all([
            getState(timerSettings),
            getBlockingConfig(),
            getBlockingPasses()
        ]);
        const site = blockedSiteForUrl(tab.url, blockingConfig, blockingPasses, state);
        if (site) {
            await chrome.tabs.update(tabId, {
                url: chrome.runtime.getURL("app/frontend/blocked.html") + `?site=${encodeURIComponent(site)}`
            });
            return;
        }
        const needsTimer = !state.floatingClosed;
        const needsReminder = Boolean(activePassSiteForUrl(tab.url, blockingConfig, blockingPasses, state));
        if ((needsTimer || needsReminder) && /^https?:\/\//.test(tab.url)) {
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
