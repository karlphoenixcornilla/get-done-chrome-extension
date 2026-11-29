const site = new URLSearchParams(location.search).get("site");
const siteName = document.getElementById("site-name");
const form = document.getElementById("intention-form");
const intention = document.getElementById("intention");
const breakButton = document.getElementById("break-button");
const error = document.getElementById("error");

siteName.textContent = site || "this site";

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
    const state = await send("allow", { intention: intention.value });
    if (state) location.replace(`https://${site}/`);
});

breakButton.addEventListener("click", async () => {
    const state = await send("break");
    if (state) location.replace(`https://${site}/`);
});
