const error = document.getElementById("error");
const timerSettingsForm = document.getElementById("timer-settings-form");
const focusMinutes = document.getElementById("focus-minutes");
const shortBreakMinutes = document.getElementById("short-break-minutes");
const longBreakMinutes = document.getElementById("long-break-minutes");
const soundEnabled = document.getElementById("sound-enabled");
const timerSettingsStatus = document.getElementById("timer-settings-status");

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

function renderTimerSettings(timerSettings) {
    const settings = timerSettings || {};
    focusMinutes.value = String(settings.focusMinutes ?? 25);
    shortBreakMinutes.value = String(settings.shortBreakMinutes ?? 5);
    longBreakMinutes.value = String(settings.longBreakMinutes ?? 15);
    soundEnabled.checked = settings.soundEnabled !== false;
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
        remove.textContent = "Remove";
        remove.setAttribute("aria-label", `Remove ${site}`);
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

function renderSnapshot(snapshot) {
    if (!snapshot) return;
    renderTimerSettings(snapshot.timerSettings);
    renderBlockingConfig(snapshot.blockingConfig);
}

async function send(type, extra = {}) {
    error.textContent = "";
    try {
        const response = await chrome.runtime.sendMessage({ type, ...extra });
        if (!response.ok) throw new Error(response.error);
        renderSnapshot(response.state);
        return true;
    } catch (caught) {
        error.textContent = caught.message;
        return false;
    }
}

for (const input of [focusMinutes, shortBreakMinutes, longBreakMinutes, soundEnabled]) {
    input.addEventListener("input", () => { timerSettingsStatus.textContent = ""; });
    input.addEventListener("change", () => { timerSettingsStatus.textContent = ""; });
}

function parseOptionalMinutes(input) {
    const trimmed = input.value.trim();
    return trimmed === "" ? undefined : Number(trimmed);
}

timerSettingsForm.addEventListener("submit", async event => {
    event.preventDefault();
    timerSettingsStatus.textContent = "";
    const ok = await send("saveTimerSettings", {
        settings: {
            focusMinutes: parseOptionalMinutes(focusMinutes),
            shortBreakMinutes: parseOptionalMinutes(shortBreakMinutes),
            longBreakMinutes: parseOptionalMinutes(longBreakMinutes),
            soundEnabled: soundEnabled.checked
        }
    });
    if (ok) timerSettingsStatus.textContent = "Saved.";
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
