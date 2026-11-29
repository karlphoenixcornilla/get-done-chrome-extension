const site = new URLSearchParams(location.search).get("site");
const siteName = document.getElementById("site-name");
const form = document.getElementById("intention-form");
const intention = document.getElementById("intention");
const visitMinutes = document.getElementById("visit-minutes");
const visitLabel = document.getElementById("visit-label");
const breakButton = document.getElementById("break-button");
const error = document.getElementById("error");

siteName.textContent = site || "this site";

function updateVisitLabel() {
    const minutes = Number(visitMinutes.value);
    visitLabel.textContent = Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440
        ? `Visit for ${minutes} minute${minutes === 1 ? "" : "s"}` : "Visit website";
}

visitMinutes.addEventListener("input", updateVisitLabel);

async function send(type, extra = {}) {
    error.textContent = "";
    try {
        const response = await chrome.runtime.sendMessage({ type, site, ...extra });
        if (!response.ok) throw new Error(response.error);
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

send("get").then(state => {
    if (state) {
        visitMinutes.value = state.visitMinutes || 5;
        updateVisitLabel();
    }
});

breakButton.addEventListener("click", async () => {
    const state = await send("break");
    if (state) location.replace(`https://${site}/`);
});
