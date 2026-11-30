// Keep website addresses in one form so a useful but distracting site is
// blocked and unblocked consistently, no matter how its address was typed.
// Turning addresses into site names and checking them belongs here because
// both decisions define which website a visit pass applies to.

// Save the website name instead of a single page so a visit pass covers the
// website someone meant to use for their task.
export function normalizeSite(input) {
    let value = input.trim().toLowerCase();
    if (!value) throw new Error("Enter a website address.");
    if (!/^[a-z]+:\/\//.test(value)) value = `https://${value}`;
    let url;
    try { url = new URL(value); } catch { throw new Error("Enter a valid website address."); }
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".")) {
        throw new Error("Enter a valid http or https website.");
    }
    return url.hostname.replace(/^www\./, "");
}

// Only block a saved website during focus, unless someone has stated a reason
// and still has time left on that website's visit pass.
export function blockedSiteForUrl(url, state) {
    if (!state.sessionActive || state.sessionTickStartedAt === null || state.mode !== "focus") return null;
    let parsed;
    try { parsed = new URL(url); } catch { return null; }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const hostname = parsed.hostname.toLowerCase();
    return state.sites.find(site =>
        (hostname === site || hostname.endsWith(`.${site}`)) &&
        !(state.allowedUntil[site] > Date.now())) || null;
}
