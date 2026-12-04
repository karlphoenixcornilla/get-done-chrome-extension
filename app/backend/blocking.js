// Keep website blocking rules and visit passes separate from session timers
// so always-blocked sites stay active across browser restarts and session resets,
// while focus-group sites activate only during an active focus interval.
import { normalizeSite } from "./sites.js";

export const DEFAULT_VISIT_MINUTES = 5;
export const MAX_VISIT_MINUTES = 1440;
export const BLOCKING_SCOPES = ["always", "focus"];

export function initialBlockingConfig() {
    return {
        version: 1,
        always: [],
        groups: {
            focus: []
        }
    };
}

export function initialBlockingPasses() {
    return {
        allowedUntil: {},
        allowedReasons: {},
        visitMinutes: DEFAULT_VISIT_MINUTES
    };
}

function normalizeSiteList(list) {
    if (!Array.isArray(list)) return [];
    const unique = new Set();
    for (const entry of list) {
        if (typeof entry !== "string") continue;
        try {
            unique.add(normalizeSite(entry));
        } catch { /* Ignore invalid entries from legacy or external storage. */ }
    }
    return [...unique];
}

export function normalizeBlockingConfig(raw) {
    return {
        version: 1,
        always: normalizeSiteList(raw?.always),
        groups: {
            focus: normalizeSiteList(raw?.groups?.focus)
        }
    };
}

export function normalizeBlockingPasses(raw) {
    const allowedUntil = {};
    const allowedReasons = {};
    if (raw?.allowedUntil && typeof raw.allowedUntil === "object") {
        for (const [site, until] of Object.entries(raw.allowedUntil)) {
            if (typeof until === "number" && Number.isFinite(until)) {
                allowedUntil[site] = until;
            }
        }
    }
    if (raw?.allowedReasons && typeof raw.allowedReasons === "object") {
        for (const [site, reason] of Object.entries(raw.allowedReasons)) {
            if (typeof reason === "string" && reason.trim()) {
                allowedReasons[site] = reason;
            }
        }
    }
    const rawMinutes = Number(raw?.visitMinutes);
    const visitMinutes = Number.isInteger(rawMinutes) && rawMinutes >= 1 && rawMinutes <= MAX_VISIT_MINUTES
        ? rawMinutes
        : DEFAULT_VISIT_MINUTES;
    return { allowedUntil, allowedReasons, visitMinutes };
}

export async function saveBlockingConfig(config) {
    const normalized = normalizeBlockingConfig(config);
    await chrome.storage.local.set({ blockingConfig: normalized });
    try {
        await chrome.storage.sync.set({ blockingConfig: normalized });
    } catch { /* Sync may be disabled or unavailable in this browser profile. */ }
    return normalized;
}

export async function getBlockingConfig() {
    const { blockingConfig: localConfig, state } = await chrome.storage.local.get(["blockingConfig", "state"]);
    if (localConfig && typeof localConfig === "object") {
        return normalizeBlockingConfig(localConfig);
    }
    try {
        const { blockingConfig: syncConfig } = await chrome.storage.sync.get("blockingConfig");
        if (syncConfig && typeof syncConfig === "object") {
            const normalized = normalizeBlockingConfig(syncConfig);
            await chrome.storage.local.set({ blockingConfig: normalized });
            return normalized;
        }
    } catch { /* Fall back to local initialization if sync storage is unavailable. */ }

    const migrated = normalizeBlockingConfig({
        version: 1,
        always: Array.isArray(state?.sites) ? state.sites : [],
        groups: { focus: [] }
    });
    return saveBlockingConfig(migrated);
}

export async function saveBlockingPasses(passes) {
    const normalized = normalizeBlockingPasses(passes);
    await chrome.storage.local.set({ blockingPasses: normalized });
    return normalized;
}

export async function getBlockingPasses() {
    const { blockingPasses: localPasses, state } = await chrome.storage.local.get(["blockingPasses", "state"]);
    if (localPasses && typeof localPasses === "object") {
        return normalizeBlockingPasses(localPasses);
    }
    const migrated = normalizeBlockingPasses({
        allowedUntil: state?.allowedUntil,
        allowedReasons: state?.allowedReasons,
        visitMinutes: state?.visitMinutes
    });
    return saveBlockingPasses(migrated);
}

export function isFocusing(state) {
    return Boolean(state?.sessionActive && state.sessionTickStartedAt !== null && state.mode === "focus");
}

export function isOnActiveBreak(state) {
    return Boolean(state?.sessionActive && state.sessionTickStartedAt !== null && state.mode === "break");
}

export function getEffectiveBlockedSites(config, state) {
    if (isOnActiveBreak(state)) return [];
    if (isFocusing(state)) {
        return [...new Set([...config.always, ...config.groups.focus])];
    }
    return [...config.always];
}

export function isKnownBlockedSite(site, config) {
    return config.always.includes(site) || config.groups.focus.includes(site);
}

function getScopeList(config, scope) {
    if (scope === "always") return config.always;
    if (scope === "focus") return config.groups.focus;
    throw new Error("Invalid block scope.");
}

function setScopeList(config, scope, list) {
    if (scope === "always") config.always = list;
    else if (scope === "focus") config.groups.focus = list;
    else throw new Error("Invalid block scope.");
}

export function addSiteToConfig(config, rawSite, scope = "always") {
    const site = normalizeSite(rawSite);
    const list = getScopeList(config, scope);
    if (!list.includes(site)) list.push(site);
    return site;
}

export function removeSiteFromConfig(config, site, scope = "always") {
    const list = getScopeList(config, scope);
    setScopeList(config, scope, list.filter(entry => entry !== site));
}

export function pruneExpiredPasses(passes, now = Date.now()) {
    for (const [site, until] of Object.entries(passes.allowedUntil)) {
        if (until <= now) {
            delete passes.allowedUntil[site];
            delete passes.allowedReasons[site];
        }
    }
}

export function clearFocusOnlyPasses(config, passes) {
    const alwaysSet = new Set(config.always);
    for (const site of Object.keys(passes.allowedUntil)) {
        if (!alwaysSet.has(site)) {
            delete passes.allowedUntil[site];
            delete passes.allowedReasons[site];
        }
    }
}
