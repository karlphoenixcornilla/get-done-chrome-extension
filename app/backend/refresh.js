// Keep saved choices, website blocking, visit pass alarms, and open pages in
// sync when someone changes modes, updates block rules, or a pass runs out.
import { getState } from "./state.js";
import {
    getBlockingConfig,
    getBlockingPasses,
    getEffectiveBlockedSites,
    pruneExpiredPasses
} from "./blocking.js";
import { checkOpenTabs } from "./tabs.js";

export function buildSnapshot(state, blockingConfig, blockingPasses) {
    return { ...state, blockingConfig, blockingPasses };
}

// Restore blocks when a visit pass ends, while keeping an active pass available
// for the task it was requested for.
export async function refresh(stateArg, configArg, passesArg) {
    const [state, blockingConfig, blockingPasses] = await Promise.all([
        stateArg ? Promise.resolve(stateArg) : getState(),
        configArg ? Promise.resolve(configArg) : getBlockingConfig(),
        passesArg ? Promise.resolve(passesArg) : getBlockingPasses()
    ]);
    const now = Date.now();
    pruneExpiredPasses(blockingPasses, now);
    await chrome.storage.local.set({ state, blockingPasses });
    const existing = await chrome.declarativeNetRequest.getDynamicRules();
    const activeSites = getEffectiveBlockedSites(blockingConfig, state)
        .filter(site => !(blockingPasses.allowedUntil[site] > now));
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
    for (const [site, until] of Object.entries(blockingPasses.allowedUntil)) {
        chrome.alarms.create(`pass:${site}`, { when: until });
    }
    await checkOpenTabs();
    return buildSnapshot(state, blockingConfig, blockingPasses);
}
