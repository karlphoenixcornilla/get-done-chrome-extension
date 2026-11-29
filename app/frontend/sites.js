const siteForm = document.getElementById("site-form");
const siteInput = document.getElementById("site-input");
const siteList = document.getElementById("site-list");
const emptySites = document.getElementById("empty-sites");
const error = document.getElementById("error");

async function send(type, extra = {}) {
    error.textContent = "";
    try {
        const response = await chrome.runtime.sendMessage({ type, ...extra });
        if (!response.ok) throw new Error(response.error);
        render(response.state);
        return true;
    } catch (caught) {
        error.textContent = caught.message;
        return false;
    }
}

function render(state) {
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
        remove.addEventListener("click", () => send("removeSite", { site }));
        item.append(label, remove);
        siteList.append(item);
    }
}

siteForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (await send("addSite", { site: siteInput.value })) siteInput.value = "";
});

send("get");
