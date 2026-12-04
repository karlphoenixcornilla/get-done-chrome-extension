// Keep saved timer state, settings, website blocking, alarms, and open tabs in
// sync when someone changes modes, finishes a timer, updates rules, or a pass expires.
import { getState } from "./state.js";
import { durationMsForMode, getTimerSettings } from "./settings.js";
import {
    getBlockingConfig,
    getBlockingPasses,
    getEffectiveBlockedSites,
    pruneExpiredPasses,
    clearFocusOnlyPasses
} from "./blocking.js";
import { playTimerEndChime } from "./audio.js";
import { checkOpenTabs } from "./tabs.js";

export function buildSnapshot(state, blockingConfig, blockingPasses, timerSettings) {
    return { ...state, blockingConfig, blockingPasses, timerSettings };
}

function settleCompletedTimer(state, blockingConfig, blockingPasses, timerSettings, now) {
    if (state.status !== "running" || state.endsAt === null || state.endsAt > now) {
        return false;
    }
    if (state.mode === "focus") {
        clearFocusOnlyPasses(blockingConfig, blockingPasses);
        state.mode = "shortBreak";
        state.slideDirection = "next";
    } else if (state.mode === "shortBreak") {
        state.mode = "focus";
        state.slideDirection = "prev";
    } else {
        state.mode = "focus";
        state.slideDirection = "next";
    }
    const durationMs = durationMsForMode(state.mode, timerSettings);
    state.status = "idle";
    state.endsAt = null;
    state.durationMs = durationMs;
    state.remainingMs = durationMs;
    return true;
}

// Reconcile expired timers, visit passes, DNR rules, alarms, and open tabs.
export async function refresh(stateArg, configArg, passesArg, settingsArg) {
    const timerSettings = settingsArg || await getTimerSettings();
    const [state, blockingConfig, blockingPasses] = await Promise.all([
        stateArg ? Promise.resolve(stateArg) : getState(timerSettings),
        configArg ? Promise.resolve(configArg) : getBlockingConfig(),
        passesArg ? Promise.resolve(passesArg) : getBlockingPasses()
    ]);
    const now = Date.now();
    const timerCompleted = settleCompletedTimer(state, blockingConfig, blockingPasses, timerSettings, now);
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
    if (state.status === "running" && state.endsAt !== null && state.endsAt > now) {
        chrome.alarms.create("timer:end", { when: state.endsAt });
    }

    if (timerCompleted && timerSettings.soundEnabled) {
        await playTimerEndChime();
    }
    await checkOpenTabs();
    return buildSnapshot(state, blockingConfig, blockingPasses, timerSettings);
}
