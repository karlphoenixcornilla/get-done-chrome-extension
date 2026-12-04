const error = document.getElementById("error");
const timerSettingsForm = document.getElementById("timer-settings-form");
const focusMinutes = document.getElementById("focus-minutes");
const shortBreakMinutes = document.getElementById("short-break-minutes");
const longBreakMinutes = document.getElementById("long-break-minutes");
const soundEnabled = document.getElementById("sound-enabled");
const timerSettingsStatus = document.getElementById("timer-settings-status");
const closeSettings = document.getElementById("close-settings");

const timerInputs = [focusMinutes, shortBreakMinutes, longBreakMinutes];
const MAX_TIMER_MINUTES = 1440;
let timerSaveTimeout = null;
let saveToken = 0;
let pendingSave = Promise.resolve();

function maxMinutesFor(input) {
    const parsed = Number(input.max);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : MAX_TIMER_MINUTES;
}

function clampMinutesInput(input) {
    const trimmed = input.value.trim();
    if (!trimmed) return;
    const maxMinutes = maxMinutesFor(input);
    if (Number(trimmed) > maxMinutes) {
        input.value = String(maxMinutes);
    }
}

function isValidTimerInput(input) {
    const trimmed = input.value.trim();
    if (!trimmed) return false;
    const parsed = Number(trimmed);
    return Number.isInteger(parsed) && parsed >= 1 && parsed <= maxMinutesFor(input);
}

function syncTimerInput(input, value, force = false) {
    const next = String(value);
    if (force || (document.activeElement !== input && input.value !== next)) {
        input.value = next;
    }
}

const sections = [
    {
        scope: "always",
        form: document.getElementById("always-site-form"),
        input: document.getElementById("always-site-input"),
        list: document.getElementById("always-site-list"),
        empty: document.getElementById("always-empty"),
        sitesFrom: config => config?.always || []
    },
    {
        scope: "focus",
        form: document.getElementById("focus-site-form"),
        input: document.getElementById("focus-site-input"),
        list: document.getElementById("focus-site-list"),
        empty: document.getElementById("focus-empty"),
        sitesFrom: config => config?.groups?.focus || []
    }
];

function renderTimerSettings(timerSettings, options = {}) {
    const settings = timerSettings || {};
    syncTimerInput(focusMinutes, settings.focusMinutes ?? 25, options.force);
    syncTimerInput(shortBreakMinutes, settings.shortBreakMinutes ?? 5, options.force);
    syncTimerInput(longBreakMinutes, settings.longBreakMinutes ?? 15, options.force);
    soundEnabled.checked = settings.soundEnabled !== false;
}

function createTrashIcon() {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "15");
    svg.setAttribute("height", "15");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    for (const d of ["M3 6h18", "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6", "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"]) {
        const path = document.createElementNS(svgNS, "path");
        path.setAttribute("d", d);
        svg.append(path);
    }
    return svg;
}

function renderSection({ scope, list, empty, sitesFrom }, blockingConfig) {
    const sites = sitesFrom(blockingConfig);
    list.replaceChildren();
    empty.hidden = sites.length > 0;
    for (const site of sites) {
        const item = document.createElement("li");
        const label = document.createElement("span");
        label.textContent = site;
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "remove-site";
        remove.setAttribute("aria-label", `Remove ${site}`);
        remove.title = `Remove ${site}`;
        remove.append(createTrashIcon());
        remove.addEventListener("click", () => send("removeSite", { site, scope }));
        item.append(label, remove);
        list.append(item);
    }
}

function renderBlockingConfig(blockingConfig) {
    for (const section of sections) {
        renderSection(section, blockingConfig);
    }
}

function renderSnapshot(snapshot, options = {}) {
    if (!snapshot) return;
    renderTimerSettings(snapshot.timerSettings, options);
    renderBlockingConfig(snapshot.blockingConfig);
}

async function send(type, extra = {}, renderOptions = {}) {
    error.textContent = "";
    try {
        const response = await chrome.runtime.sendMessage({ type, ...extra });
        if (!response.ok) throw new Error(response.error);
        renderSnapshot(response.state, renderOptions);
        return true;
    } catch (caught) {
        error.textContent = caught.message;
        return false;
    }
}

function parseOptionalMinutes(input) {
    const trimmed = input.value.trim();
    return trimmed === "" ? undefined : Number(trimmed);
}

async function saveTimerSettingsNow({ force = false } = {}) {
    clearTimeout(timerSaveTimeout);
    timerSaveTimeout = null;
    const token = ++saveToken;
    timerSettingsStatus.textContent = "";
    const promise = send("saveTimerSettings", {
        settings: {
            focusMinutes: parseOptionalMinutes(focusMinutes),
            shortBreakMinutes: parseOptionalMinutes(shortBreakMinutes),
            longBreakMinutes: parseOptionalMinutes(longBreakMinutes),
            soundEnabled: soundEnabled.checked
        }
    }, { force });
    pendingSave = promise;
    const ok = await promise;
    if (ok && token === saveToken) {
        timerSettingsStatus.textContent = "Saved.";
    }
}

function closeCurrentTab() {
    if (chrome.tabs?.getCurrent) {
        chrome.tabs.getCurrent(tab => {
            if (tab?.id !== undefined) {
                chrome.tabs.remove(tab.id);
                return;
            }
            window.close();
        });
        return;
    }
    window.close();
}

closeSettings.addEventListener("click", async () => {
    if (timerSaveTimeout) {
        await saveTimerSettingsNow({ force: true });
    } else {
        await pendingSave;
    }
    closeCurrentTab();
});

for (const input of timerInputs) {
    input.addEventListener("input", () => {
        timerSettingsStatus.textContent = "";
        error.textContent = "";
        clampMinutesInput(input);
        clearTimeout(timerSaveTimeout);
        if (!timerInputs.every(isValidTimerInput)) return;
        timerSaveTimeout = setTimeout(() => {
            saveTimerSettingsNow();
        }, 250);
    });
    input.addEventListener("change", () => {
        clampMinutesInput(input);
        saveTimerSettingsNow({ force: true });
    });
    input.addEventListener("keydown", event => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        clampMinutesInput(input);
        saveTimerSettingsNow({ force: true });
    });
}

soundEnabled.addEventListener("change", () => {
    saveTimerSettingsNow({ force: true });
});

timerSettingsForm.addEventListener("submit", event => {
    event.preventDefault();
    saveTimerSettingsNow({ force: true });
});

for (const { scope, form, input } of sections) {
    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (await send("addSite", { site: input.value, scope })) input.value = "";
    });
}

chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.blockingConfig?.newValue) {
        renderBlockingConfig(changes.blockingConfig.newValue);
    }
    if (changes.timerSettings?.newValue) {
        renderTimerSettings(changes.timerSettings.newValue);
    }
});

send("get");
