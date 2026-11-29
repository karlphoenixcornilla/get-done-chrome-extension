const time = document.getElementById("time");
const sessionStarted = document.getElementById("session-started");
const sessionLabel = document.getElementById("session-label");
const sessionSummary = document.getElementById("session-summary");
const sessionPrompt = document.getElementById("session-prompt");
const sessionAction = document.getElementById("session-action");
const sessionPause = document.getElementById("session-pause");
const timerCard = document.getElementById("timer-card");
const modeLabel = document.getElementById("mode-label");
const timerHint = document.getElementById("timer-hint");
const mainAction = document.getElementById("main-action");
const breakAction = document.getElementById("break-action");
const resetAction = document.getElementById("reset-action");
const manageSites = document.getElementById("manage-sites");
const floatingSnap = document.getElementById("floating-snap");
const floatingRestore = document.getElementById("floating-restore");
const error = document.getElementById("error");
let state;

async function send(type, extra = {}) {
    const response = await chrome.runtime.sendMessage({ type, ...extra });
    if (!response.ok) throw new Error(response.error);
    state = response.state;
    render();
}

function format(ms) {
    const seconds = Math.floor(Math.max(0, ms) / 1000);
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map(value => String(value).padStart(2, "0")).join(":");
}

function tick() {
    if (!state) return;
    const now = Date.now();
    const focus = state.focusElapsed + (state.mode === "focus" && state.focusStartedAt !== null ? now - state.focusStartedAt : 0);
    const breakDuration = state.breakElapsed + (state.mode === "break" && state.breakStartedAt !== null ? now - state.breakStartedAt : 0);
    time.textContent = format(state.mode === "break" ? breakDuration : focus);
}

function formatStartedAt(timestamp) {
    return new Intl.DateTimeFormat(undefined, {
        hour: "numeric", minute: "2-digit"
    }).format(new Date(timestamp));
}

function render() {
    if (!state) return;
    tick();
    const isFocus = state.mode === "focus";
    const isBreak = state.mode === "break";
    const isSessionPaused = state.sessionActive && state.sessionTickStartedAt === null;
    timerCard.hidden = !state.sessionActive;
    sessionSummary.classList.toggle("no-session", !state.sessionActive);
    sessionPrompt.hidden = state.sessionActive;
    sessionLabel.hidden = !state.sessionActive;
    sessionStarted.hidden = !state.sessionActive;
    sessionStarted.textContent = state.sessionActive && state.sessionStartedAt
        ? formatStartedAt(state.sessionStartedAt) : "";
    sessionAction.textContent = state.sessionActive ? "End session" : "Start session";
    sessionAction.classList.toggle("end-session", state.sessionActive);
    sessionPause.hidden = !state.sessionActive;
    sessionPause.textContent = state.sessionTickStartedAt === null ? "Resume session" : "Pause session";
    manageSites.hidden = isSessionPaused;
    modeLabel.textContent = isBreak ? "ON A BREAK" : isFocus ? "FOCUSING" : "READY WHEN YOU ARE";
    timerHint.textContent = isBreak ? "Your focus timer resumes when you return."
        : isFocus ? "Your focus time keeps running when this closes."
        : "Start focusing when you're ready.";
    mainAction.textContent = isBreak ? "Back to focus" : isFocus ? "Pause focus" : "Start focusing";
    mainAction.hidden = isSessionPaused;
    breakAction.hidden = !isFocus || isSessionPaused;
    resetAction.hidden = isSessionPaused || (!isFocus && !isBreak && state.focusElapsed === 0);
    mainAction.disabled = isSessionPaused;
    breakAction.disabled = isSessionPaused;
    resetAction.disabled = isSessionPaused;
    document.body.classList.toggle("on-break", isBreak);
    document.body.classList.toggle("session-paused", isSessionPaused);
    floatingSnap.checked = state.floatingSnap !== false;
    floatingRestore.hidden = !state.floatingClosed;
}

async function act(type, extra) {
    error.textContent = "";
    try { await send(type, extra); }
    catch (caught) {
        error.textContent = caught.message === "Unknown action."
            ? "The extension needs to be reloaded. Reload Get Done at chrome://extensions, then open it again."
            : caught.message;
    }
}

mainAction.addEventListener("click", () => {
    act(state.mode === "break" ? "endBreak" : state.mode === "focus" ? "pause" : "start");
});
breakAction.addEventListener("click", () => act("break"));
resetAction.addEventListener("click", () => {
    const timer = state.mode === "break" ? "break" : "focus";
    if (confirm(`Reset the ${timer} timer? Its elapsed time will be cleared.`)) {
        act("reset");
    }
});
sessionAction.addEventListener("click", () => {
    if (state.sessionActive) {
        if (confirm("End this session? The session and current timer will stop. The next session starts from zero.")) {
            act("endSession");
        }
    } else {
        act("startSession");
    }
});
sessionPause.addEventListener("click", () => {
    act(state.sessionTickStartedAt === null ? "resumeSession" : "pauseSession");
});
manageSites.addEventListener("click", () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("app/frontend/sites.html") });
});
floatingSnap.addEventListener("change", () => {
    act("floating", { action: "snap", enabled: floatingSnap.checked });
});
floatingRestore.addEventListener("click", () => act("floating", { action: "restore" }));

act("get");
setInterval(tick, 250);
