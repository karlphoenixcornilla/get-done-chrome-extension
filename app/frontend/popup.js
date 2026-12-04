const time = document.getElementById("time");
const modeCarousel = document.getElementById("mode-carousel");
const modePrev = document.getElementById("mode-prev");
const modeNext = document.getElementById("mode-next");
const modeLabel = document.getElementById("mode-label");
const timerHint = document.getElementById("timer-hint");
const mainAction = document.getElementById("main-action");
const resetAction = document.getElementById("reset-action");
const openSettings = document.getElementById("open-settings");
const floatingSnap = document.getElementById("floating-snap");
const floatingRestore = document.getElementById("floating-restore");
const error = document.getElementById("error");

const MODE_LABELS = {
    focus: "FOCUS SESSION",
    shortBreak: "SHORT BREAK",
    longBreak: "LONG BREAK"
};

const DEFAULT_MODE_MINUTES = {
    focus: 25,
    shortBreak: 5,
    longBreak: 15
};

const START_LABELS = {
    focus: "Start focus",
    shortBreak: "Start short break",
    longBreak: "Start long break"
};

const REDUCED_MOTION = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

let state = null;
let lastRenderedMode = null;
let syncingExpiry = false;
let lastWheelAt = 0;

async function send(type, extra = {}) {
    const response = await chrome.runtime.sendMessage({ type, ...extra });
    if (!response.ok) throw new Error(response.error);
    state = response.state;
    render();
}

function formatCountdown(ms) {
    const totalSeconds = Math.ceil(Math.max(0, ms) / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor(totalSeconds / 60) % 60;
    const seconds = totalSeconds % 60;
    const parts = hours > 0 ? [hours, minutes, seconds] : [minutes, seconds];
    return parts.map(value => String(value).padStart(2, "0")).join(":");
}

function defaultDurationMs(mode) {
    const minutes = DEFAULT_MODE_MINUTES[mode] ?? DEFAULT_MODE_MINUTES.focus;
    return minutes * 60 * 1000;
}

function remainingMs() {
    if (!state) return defaultDurationMs("focus");
    if (state.status === "running" && state.endsAt !== null) {
        return Math.max(0, state.endsAt - Date.now());
    }
    return Math.max(0, state.remainingMs ?? state.durationMs ?? defaultDurationMs(state.mode));
}

function animateCarousel(direction) {
    if (REDUCED_MOTION) return;
    const className = direction === "prev" ? "slide-prev" : "slide-next";
    modeLabel.classList.remove("slide-prev", "slide-next");
    void modeLabel.offsetWidth;
    modeLabel.classList.add(className);
}

function hintText() {
    if (state.status === "running") {
        return state.mode === "focus"
            ? "Focus websites are blocked while running."
            : "Break running. Focus websites are unblocked.";
    }
    if (state.status === "paused") {
        return state.mode === "focus" ? "Focus session is paused." : "Break session is paused.";
    }
    if (state.mode === "focus") return "Start focusing when you're ready.";
    if (state.mode === "shortBreak") return "Take a short breather when you're ready.";
    return "Take a longer rest when you're ready.";
}

function tick() {
    if (!state) return;
    const left = remainingMs();
    time.textContent = formatCountdown(left);
    if (state.status === "running" && left <= 0 && !syncingExpiry) {
        syncingExpiry = true;
        act("get").finally(() => { syncingExpiry = false; });
    }
}

function render() {
    if (!state) return;
    tick();
    const isBreak = state.mode !== "focus";
    const isRunning = state.status === "running";
    const isPaused = state.status === "paused";

    if (lastRenderedMode !== null && lastRenderedMode !== state.mode) {
        animateCarousel(state.slideDirection);
    }
    lastRenderedMode = state.mode;

    modeLabel.textContent = MODE_LABELS[state.mode] || MODE_LABELS.focus;
    timerHint.textContent = hintText();
    mainAction.textContent = isRunning ? "Pause" : isPaused ? "Resume" : (START_LABELS[state.mode] || "Start");
    resetAction.hidden = !isRunning && !isPaused;
    document.body.classList.toggle("on-break", isBreak);
    floatingSnap.checked = state.floatingSnap !== false;
    floatingRestore.hidden = !state.floatingClosed;
}

async function act(type, extra) {
    error.textContent = "";
    try {
        await send(type, extra);
    } catch (caught) {
        error.textContent = caught.message === "Unknown action."
            ? "The extension needs to be reloaded. Reload Get Done at chrome://extensions, then open it again."
            : caught.message;
    }
}

modePrev.addEventListener("click", () => act("stepMode", { direction: "prev" }));
modeNext.addEventListener("click", () => act("stepMode", { direction: "next" }));
modeCarousel.addEventListener("wheel", event => {
    if (Math.abs(event.deltaY) < 4) return;
    event.preventDefault();
    const now = Date.now();
    if (now - lastWheelAt < 180) return;
    lastWheelAt = now;
    act("stepMode", { direction: event.deltaY > 0 ? "next" : "prev" });
}, { passive: false });

mainAction.addEventListener("click", () => {
    act(state?.status === "running" ? "pause" : "start");
});
resetAction.addEventListener("click", () => act("reset"));
openSettings.addEventListener("click", () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("app/frontend/settings.html") });
});
floatingSnap.addEventListener("change", () => {
    act("floating", { action: "snap", enabled: floatingSnap.checked });
});
floatingRestore.addEventListener("click", () => act("floating", { action: "restore" }));

chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.state?.newValue || changes.timerSettings?.newValue) {
        act("get");
    }
});

act("get");
setInterval(tick, 250);
