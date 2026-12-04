const site = new URLSearchParams(location.search).get("site");
const siteName = document.getElementById("site-name");
const introPrefix = document.getElementById("intro-prefix");
const introSuffix = document.getElementById("intro-suffix");
const form = document.getElementById("intention-form");
const intention = document.getElementById("intention");
const visitMinutes = document.getElementById("visit-minutes");
const visitLabel = document.getElementById("visit-label");
const maxVisitMinutes = Number(visitMinutes.max);
const breakSection = document.getElementById("break-section");
const breakButton = document.getElementById("break-button");
const breakConfirm = document.getElementById("break-confirm");
const confirmBreak = document.getElementById("confirm-break");
const cancelBreak = document.getElementById("cancel-break");
const breakFootnote = document.getElementById("break-footnote");
const error = document.getElementById("error");

let currentState = null;
let currentBlockingConfig = null;
let currentTimerSettings = null;

siteName.textContent = site || "this site";
const knownNames = { "youtube.com": "YouTube", "tiktok.com": "TikTok", "github.com": "GitHub", "monkeytype.com": "Monkeytype" };
const domainName = site?.replace(/^www\./, "") || "";
const knownName = Object.entries(knownNames)
    .find(([domain]) => domainName === domain || domainName.endsWith(`.${domain}`))?.[1];
const name = knownName || (domainName
    ? domainName.split(".")[0].replace(/^./, letter => letter.toUpperCase())
    : "Website");
document.title = `${name} · Pause for a moment · Get Done`;

function updateVisitLabel() {
    if (Number(visitMinutes.value) > maxVisitMinutes) {
        visitMinutes.value = String(maxVisitMinutes);
    }
    const minutes = Number(visitMinutes.value);
    visitLabel.textContent = Number.isInteger(minutes) && minutes >= 1 && minutes <= maxVisitMinutes
        ? `Visit for ${minutes} minute${minutes === 1 ? "" : "s"}` : "Visit website";
}

visitMinutes.addEventListener("input", updateVisitLabel);

function isAlwaysBlocked() {
    return Boolean(site && currentBlockingConfig?.always?.includes(site));
}

function applySnapshot(snapshot) {
    if (!snapshot) return;
    currentState = snapshot;
    if (snapshot.blockingConfig) currentBlockingConfig = snapshot.blockingConfig;
    if (snapshot.timerSettings) currentTimerSettings = snapshot.timerSettings;
}

function render({ initializeMinutes = false } = {}) {
    if (!currentState) return;
    const isActiveFocus = Boolean(currentState.status === "running" && currentState.mode === "focus");
    breakSection.hidden = !isActiveFocus;
    if (!isActiveFocus) {
        breakConfirm.hidden = true;
        breakButton.hidden = false;
    }
    const shortBreakMinutes = currentTimerSettings?.shortBreakMinutes ?? 5;
    breakFootnote.textContent = isAlwaysBlocked()
        ? `Ends focus and starts a ${shortBreakMinutes}-minute short break. You must still state your intention for this site.`
        : `Ends focus and starts a ${shortBreakMinutes}-minute short break.`;
    introPrefix.textContent = isActiveFocus ? "You opened " : "";
    introSuffix.textContent = isActiveFocus
        ? " while focusing. Say what you came to do, then choose how long to visit."
        : " is on your blocked list. Say what you came to do, then choose how long to visit.";
    if (initializeMinutes) {
        visitMinutes.value = currentState.blockingPasses?.visitMinutes || 5;
        updateVisitLabel();
    }
}

async function send(type, extra = {}) {
    error.textContent = "";
    try {
        const response = await chrome.runtime.sendMessage({ type, site, ...extra });
        if (!response.ok) throw new Error(response.error);
        applySnapshot(response.state);
        return response.state;
    } catch (caught) {
        error.textContent = caught.message;
        return null;
    }
}

form.addEventListener("submit", async event => {
    event.preventDefault();
    const state = await send("allow", { intention: intention.value, minutes: visitMinutes.value });
    if (state) location.replace(`https://${site}/`);
});

breakButton.addEventListener("click", () => {
    breakButton.hidden = true;
    breakConfirm.hidden = false;
});

cancelBreak.addEventListener("click", () => {
    breakConfirm.hidden = true;
    breakButton.hidden = false;
});

confirmBreak.addEventListener("click", async () => {
    const state = await send("break");
    if (!state) return;
    if (!isAlwaysBlocked()) {
        location.replace(`https://${site}/`);
        return;
    }
    render();
});

send("get").then(state => {
    if (state) render({ initializeMinutes: true });
});

chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    let updated = false;
    if (changes.state?.newValue) {
        currentState = changes.state.newValue;
        updated = true;
    }
    if (changes.blockingConfig?.newValue) {
        currentBlockingConfig = changes.blockingConfig.newValue;
        updated = true;
    }
    if (changes.timerSettings?.newValue) {
        currentTimerSettings = changes.timerSettings.newValue;
        updated = true;
    }
    if (updated) render();
});
