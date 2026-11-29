const PASS_MS = 5 * 60 * 1000;

function initialState() {
    return {
        sites: [], mode: "idle", focusElapsed: 0, focusStartedAt: null,
        breakElapsed: 0, breakStartedAt: null, allowedUntil: {}
    };
}

async function getState() {
    const { state } = await chrome.storage.local.get("state");
    return state || initialState();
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

async function refresh(state) {
    const now = Date.now();
    for (const [site, until] of Object.entries(state.allowedUntil)) {
        if (until <= now) delete state.allowedUntil[site];
    }
    await chrome.storage.local.set({ state });
    const existing = await chrome.declarativeNetRequest.getDynamicRules();
    const activeSites = state.mode === "focus"
        ? state.sites.filter(site => !state.allowedUntil[site]) : [];
    await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: existing.map(rule => rule.id),
        addRules: activeSites.map((site, index) => ({
            id: index + 1,
            priority: 1,
            action: { type: "redirect", redirect: {
                url: chrome.runtime.getURL("app/frontend/blocked.html") + `?site=${encodeURIComponent(site)}`
            } },
            condition: { urlFilter: `||${site}^`, resourceTypes: ["main_frame"] }
        }))
    });
    await chrome.alarms.clearAll();
    for (const [site, until] of Object.entries(state.allowedUntil)) {
        chrome.alarms.create(`pass:${site}`, { when: until });
    }
    return state;
}

async function handle(message) {
    const state = await getState();
    const now = Date.now();
    switch (message.type) {
        case "get": break;
        case "start":
            if (state.mode === "idle") {
                state.mode = "focus";
                state.focusStartedAt = now;
                state.breakStartedAt = null;
            }
            break;
        case "pause":
            if (state.mode === "focus") {
                state.focusElapsed += now - state.focusStartedAt;
                state.focusStartedAt = null;
                state.mode = "idle";
            }
            break;
        case "reset":
            state.mode = "idle";
            state.focusElapsed = 0;
            state.focusStartedAt = null;
            state.breakElapsed = 0;
            state.breakStartedAt = null;
            state.allowedUntil = {};
            break;
        case "break":
            if (Object.hasOwn(message, "site") &&
                (!state.sites.includes(message.site) || state.mode !== "focus")) {
                throw new Error("This site is no longer blocked.");
            }
            if (state.mode === "break") break;
            if (state.mode === "focus") {
                state.focusElapsed += now - state.focusStartedAt;
                state.focusStartedAt = null;
            }
            state.mode = "break";
            state.breakElapsed = 0;
            state.breakStartedAt = now;
            break;
        case "endBreak":
            if (state.mode === "break") {
                state.breakElapsed += now - state.breakStartedAt;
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
            break;
        case "allow": {
            const intention = String(message.intention || "").trim();
            if (!intention) throw new Error("State your intention first.");
            if (!state.sites.includes(message.site) || state.mode !== "focus") {
                throw new Error("This site is no longer blocked.");
            }
            state.allowedUntil[message.site] = now + PASS_MS;
            break;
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
