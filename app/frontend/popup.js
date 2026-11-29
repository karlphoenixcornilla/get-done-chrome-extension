const time = document.getElementById("time");
const modeLabel = document.getElementById("mode-label");
const timerHint = document.getElementById("timer-hint");
const mainAction = document.getElementById("main-action");
const breakAction = document.getElementById("break-action");
const resetAction = document.getElementById("reset-action");
const siteForm = document.getElementById("site-form");
const siteInput = document.getElementById("site-input");
const siteList = document.getElementById("site-list");
const emptySites = document.getElementById("empty-sites");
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
    const elapsed = state.mode === "break"
        ? state.breakElapsed + now - state.breakStartedAt
        : state.focusElapsed + (state.mode === "focus" ? now - state.focusStartedAt : 0);
    time.textContent = format(elapsed);
}

function render() {
    if (!state) return;
    tick();
    const isFocus = state.mode === "focus";
    const isBreak = state.mode === "break";
    modeLabel.textContent = isBreak ? "ON A BREAK" : isFocus ? "FOCUSING" : "READY WHEN YOU ARE";
    timerHint.textContent = isBreak ? "Take the time you need. Your focus time is saved."
        : isFocus ? "Your focus time keeps running when this closes."
        : "Start a focus session when you're ready.";
    mainAction.textContent = isBreak ? "Back to focus" : isFocus ? "Pause focus" : "Start focusing";
    breakAction.hidden = !isFocus;
    resetAction.hidden = !isFocus && !isBreak && state.focusElapsed === 0;
    document.body.classList.toggle("on-break", isBreak);

    siteList.replaceChildren();
    emptySites.hidden = state.sites.length > 0;
    for (const site of state.sites) {
        const item = document.createElement("li");
        const label = document.createElement("span");
        label.textContent = site;
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "Remove";
        remove.setAttribute("aria-label", `Remove ${site}`);
        remove.addEventListener("click", () => act("removeSite", { site }));
        item.append(label, remove);
        siteList.append(item);
    }
}

async function act(type, extra) {
    error.textContent = "";
    try { await send(type, extra); }
    catch (caught) { error.textContent = caught.message; }
}

mainAction.addEventListener("click", () => {
    act(state.mode === "break" ? "endBreak" : state.mode === "focus" ? "pause" : "start");
});
breakAction.addEventListener("click", () => act("break"));
resetAction.addEventListener("click", () => act("reset"));
siteForm.addEventListener("submit", async event => {
    event.preventDefault();
    await act("addSite", { site: siteInput.value });
    if (!error.textContent) siteInput.value = "";
});

act("get");
setInterval(tick, 250);
