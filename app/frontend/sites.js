const error = document.getElementById("error");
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

async function send(type, extra = {}) {
    error.textContent = "";
    try {
        const response = await chrome.runtime.sendMessage({ type, ...extra });
        if (!response.ok) throw new Error(response.error);
        render(response.state?.blockingConfig);
        return true;
    } catch (caught) {
        error.textContent = caught.message;
        return false;
    }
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

function render(blockingConfig) {
    for (const section of sections) {
        renderSection(section, blockingConfig);
    }
}

for (const { scope, form, input } of sections) {
    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (await send("addSite", { site: input.value, scope })) input.value = "";
    });
}

chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.blockingConfig?.newValue) {
        render(changes.blockingConfig.newValue);
    }
});

send("get");
