// Keep saved choices, website blocking, visit pass alarms, and open pages in
// sync when someone changes modes or a pass runs out.
import { checkOpenTabs } from "./tabs.js";

// Restore blocks when a visit pass ends, while keeping an active pass available
// for the task it was requested for.
export async function refresh(state) {
    const now = Date.now();
    for (const [site, until] of Object.entries(state.allowedUntil)) {
        if (until <= now) {
            delete state.allowedUntil[site];
            delete state.allowedReasons[site];
        }
    }
    await chrome.storage.local.set({ state });
    const existing = await chrome.declarativeNetRequest.getDynamicRules();
    const activeSites = state.sessionActive && state.sessionTickStartedAt !== null && state.mode === "focus"
        ? state.sites.filter(site => !state.allowedUntil[site]) : [];
    await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: existing.map(rule => rule.id),
        addRules: activeSites.map((site, index) => ({
            id: index + 1,
            priority: 1,
            action: { type: "redirect", redirect: {
                url: chrome.runtime.getURL("app/frontend/blocked.html") + `?site=${encodeURIComponent(site)}`
            } },
            condition: { requestDomains: [site], resourceTypes: ["main_frame"] }
        }))
    });
    await chrome.alarms.clearAll();
    for (const [site, until] of Object.entries(state.allowedUntil)) {
        chrome.alarms.create(`pass:${site}`, { when: until });
    }
    await checkOpenTabs();
    return state;
}
