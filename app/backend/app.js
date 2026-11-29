const DEFAULT_VISIT_MINUTES = 5;
const MAX_VISIT_MINUTES = 1440;

function initialState() {
    return {
        sites: [], sessionInitialized: true, sessionActive: false,
        sessionStartedAt: null, sessionTickStartedAt: null,
        mode: "idle", sessionElapsed: 0, focusElapsed: 0, focusStartedAt: null,
        breakElapsed: 0, breakStartedAt: null, allowedUntil: {}, allowedReasons: {},
        visitMinutes: DEFAULT_VISIT_MINUTES,
        floatingClosed: false, floatingCollapsed: false, floatingSnap: true,
        floatingWall: "right", floatingPosition: null
    };
}

async function getState() {
    const { state } = await chrome.storage.local.get("state");
    if (!state) return initialState();
    if (!Object.hasOwn(state, "visitMinutes")) {
        state.visitMinutes = DEFAULT_VISIT_MINUTES;
    }
    if (!Object.hasOwn(state, "sessionActive")) {
        state.sessionActive = false;
        state.sessionStartedAt = null;
    }
    if (!Object.hasOwn(state, "sessionElapsed")) {
        state.sessionElapsed = state.focusElapsed + state.breakElapsed;
        state.focusElapsed = 0;
        state.breakElapsed = 0;
    }
    if (!Object.hasOwn(state, "sessionTickStartedAt")) {
        state.sessionTickStartedAt = null;
    }
    if (!Object.hasOwn(state, "floatingClosed")) state.floatingClosed = false;
    if (!Object.hasOwn(state, "floatingCollapsed")) state.floatingCollapsed = false;
    if (!Object.hasOwn(state, "floatingSnap")) state.floatingSnap = true;
    if (!Object.hasOwn(state, "floatingWall")) {
        state.floatingWall = state.floatingCorner?.endsWith("left") ? "left" : "right";
    }
    delete state.floatingCorner;
    if (!Object.hasOwn(state, "floatingPosition")) state.floatingPosition = null;
    if (!Object.hasOwn(state, "allowedReasons")) state.allowedReasons = {};
    if (!state.sessionInitialized) {
        if (state.sessionActive && state.sessionTickStartedAt !== null) {
            state.sessionElapsed += Date.now() - state.sessionTickStartedAt;
        }
        state.sessionInitialized = true;
        state.sessionActive = false;
        state.sessionTickStartedAt = null;
        state.mode = "idle";
        state.focusStartedAt = null;
        state.breakStartedAt = null;
        state.allowedUntil = {};
        state.allowedReasons = {};
    }
    if (state.sessionActive && state.sessionTickStartedAt === null) {
        if (state.mode === "focus" && state.focusStartedAt !== null) {
            state.focusElapsed += Date.now() - state.focusStartedAt;
            state.focusStartedAt = null;
        }
        if (state.mode === "break" && state.breakStartedAt !== null) {
            state.breakElapsed += Date.now() - state.breakStartedAt;
            state.breakStartedAt = null;
        }
    }
    return state;
}

function normalizeSite(input) {
    let value = input.trim().toLowerCase();
    if (!value) throw new Error("Enter a website address.");
    if (!/^[a-z]+:\/\//.test(value)) value = `https://${value}`;
    let url;
    try { url = new URL(value); } catch { throw new Error("Enter a valid website address."); }
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".")) {
        throw new Error("Enter a valid http or https website.");
    }
    return url.hostname.replace(/^www\./, "");
}

function blockedSiteForUrl(url, state) {
    if (!state.sessionActive || state.sessionTickStartedAt === null || state.mode !== "focus") return null;
    let parsed;
    try { parsed = new URL(url); } catch { return null; }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const hostname = parsed.hostname.toLowerCase();
    return state.sites.find(site =>
        (hostname === site || hostname.endsWith(`.${site}`)) &&
        !(state.allowedUntil[site] > Date.now())) || null;
}

async function checkTab(tabId) {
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

async function checkOpenTabs(query = {}) {
    try {
        const tabs = await chrome.tabs.query(query);
        await Promise.all(tabs.map(tab => checkTab(tab.id)));
    } catch { /* Tab inspection should not prevent a state change. */ }
}

async function refresh(state) {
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

async function handle(message) {
    const state = await getState();
    const now = Date.now();
    switch (message.type) {
        case "get": break;
        case "startSession":
            if (!state.sessionActive) {
                state.sessionActive = true;
                state.sessionStartedAt = now;
                state.sessionTickStartedAt = now;
                state.mode = "idle";
                state.sessionElapsed = 0;
                state.focusElapsed = 0;
                state.focusStartedAt = null;
                state.breakElapsed = 0;
                state.breakStartedAt = null;
                state.allowedUntil = {};
                state.allowedReasons = {};
            }
            break;
        case "pauseSession":
            if (state.sessionActive && state.sessionTickStartedAt !== null) {
                state.sessionElapsed += now - state.sessionTickStartedAt;
                state.sessionTickStartedAt = null;
                if (state.mode === "focus") {
                    state.focusElapsed += now - state.focusStartedAt;
                    state.focusStartedAt = null;
                }
                if (state.mode === "break") {
                    state.breakElapsed += now - state.breakStartedAt;
                    state.breakStartedAt = null;
                }
            }
            break;
        case "resumeSession":
            if (state.sessionActive && state.sessionTickStartedAt === null) {
                state.sessionTickStartedAt = now;
                if (state.mode === "focus") state.focusStartedAt = now;
                if (state.mode === "break") state.breakStartedAt = now;
            }
            break;
        case "endSession":
            if (state.sessionActive) {
                if (state.sessionTickStartedAt !== null) {
                    state.sessionElapsed += now - state.sessionTickStartedAt;
                }
                state.sessionActive = false;
                state.sessionTickStartedAt = null;
                state.mode = "idle";
                state.focusElapsed = 0;
                state.breakElapsed = 0;
                state.focusStartedAt = null;
                state.breakStartedAt = null;
                state.allowedUntil = {};
                state.allowedReasons = {};
            }
            break;
        case "start":
            if (!state.sessionActive) throw new Error("Start a session first.");
            if (state.sessionTickStartedAt === null) throw new Error("Resume the session first.");
            if (state.mode === "idle") {
                state.mode = "focus";
                state.focusStartedAt = now;
                state.breakStartedAt = null;
            }
            break;
        case "pause":
            if (state.mode === "focus") {
                if (state.focusStartedAt !== null) state.focusElapsed += now - state.focusStartedAt;
                state.focusStartedAt = null;
                state.mode = "idle";
            }
            break;
        case "reset":
            if (!state.sessionActive) throw new Error("Start a session first.");
            if (state.mode === "break") {
                state.breakElapsed = 0;
                state.breakStartedAt = now;
            } else {
                state.focusElapsed = 0;
                if (state.mode === "focus") {
                    state.focusStartedAt = state.sessionTickStartedAt === null ? null : now;
                }
            }
            break;
        case "break":
            if (!state.sessionActive) throw new Error("Start a session first.");
            if (state.sessionTickStartedAt === null) throw new Error("Resume the session first.");
            if (Object.hasOwn(message, "site") &&
                (!state.sites.includes(message.site) || state.mode !== "focus")) {
                throw new Error("This site is no longer blocked.");
            }
            if (state.mode === "break") break;
            if (state.mode === "focus") {
                if (state.focusStartedAt !== null) state.focusElapsed += now - state.focusStartedAt;
                state.focusStartedAt = null;
            }
            state.mode = "break";
            state.breakStartedAt = now;
            break;
        case "endBreak":
            if (state.mode === "break") {
                if (state.sessionTickStartedAt === null) throw new Error("Resume the session first.");
                if (state.breakStartedAt !== null) state.breakElapsed += now - state.breakStartedAt;
                state.mode = "focus";
                state.focusStartedAt = now;
                state.breakStartedAt = null;
            }
            break;
        case "addSite": {
            const site = normalizeSite(message.site);
            if (!state.sites.includes(site)) state.sites.push(site);
            break;
        }
        case "removeSite":
            state.sites = state.sites.filter(site => site !== message.site);
            delete state.allowedUntil[message.site];
            delete state.allowedReasons[message.site];
            break;
        case "allow": {
            const intention = String(message.intention || "").trim();
            if (!intention) throw new Error("State your intention first.");
            const requestedMinutes = Number(message.minutes ?? state.visitMinutes);
            const minutes = Math.min(requestedMinutes, MAX_VISIT_MINUTES);
            if (!Number.isInteger(minutes) || minutes < 1) {
                throw new Error("Choose a visit time from 1 to 1440 minutes.");
            }
            if (!state.sessionActive || !state.sites.includes(message.site) || state.mode !== "focus") {
                throw new Error("This site is no longer blocked.");
            }
            state.visitMinutes = minutes;
            state.allowedUntil[message.site] = now + minutes * 60 * 1000;
            state.allowedReasons[message.site] = intention;
            break;
        }
        case "floating": {
            switch (message.action) {
                case "collapse": state.floatingCollapsed = true; break;
                case "expand": state.floatingCollapsed = false; break;
                case "close": state.floatingClosed = true; break;
                case "restore": state.floatingClosed = false; break;
                case "snap": state.floatingSnap = Boolean(message.enabled); break;
                case "move":
                    if (!Number.isFinite(message.x) || !Number.isFinite(message.y) ||
                        !["top", "right", "bottom", "left"].includes(message.wall)) {
                        throw new Error("Invalid timer position.");
                    }
                    state.floatingPosition = { x: Math.max(0, message.x), y: Math.max(0, message.y) };
                    state.floatingWall = message.wall;
                    break;
                default: throw new Error("Unknown floating timer action.");
            }
            await chrome.storage.local.set({ state });
            return state;
        }
        default: throw new Error("Unknown action.");
    }
    return refresh(state);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    handle(message).then(state => sendResponse({ ok: true, state }))
        .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
});

chrome.alarms.onAlarm.addListener(() => { getState().then(refresh); });
chrome.runtime.onStartup.addListener(() => { getState().then(refresh); });
chrome.runtime.onInstalled.addListener(() => { getState().then(refresh); });
chrome.tabs.onActivated.addListener(({ tabId }) => { checkTab(tabId); });
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.url) checkTab(tabId);
});
chrome.windows.onFocusChanged.addListener(windowId => {
    if (windowId !== chrome.windows.WINDOW_ID_NONE) {
        checkOpenTabs({ active: true, windowId });
    }
});
