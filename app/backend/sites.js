// Keep website addresses in one form so a useful but distracting site is
// blocked and unblocked consistently, no matter how its address was typed.
// Turning addresses into site names and checking them belongs here because
// both decisions define which website a visit pass applies to.
import { getEffectiveBlockedSites } from "./blocking.js";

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

function parseHttpHostname(url) {
    let parsed;
    try { parsed = new URL(url); } catch { return null; }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.hostname.toLowerCase();
}

function hostnameMatchesSite(hostname, site) {
    return hostname === site || hostname.endsWith(`.${site}`);
}

// Block sites that are currently active for the session/independent config,
// unless someone has stated a reason and still has time left on that site's visit pass.
export function blockedSiteForUrl(url, config, passes, state) {
    const hostname = parseHttpHostname(url);
    if (!hostname) return null;
    const now = Date.now();
    const effectiveSites = getEffectiveBlockedSites(config, state);
    return effectiveSites.find(site =>
        hostnameMatchesSite(hostname, site) && !(passes.allowedUntil[site] > now)) || null;
}

// Return the active visit-pass site matching a URL so the floating reminder card
// can stay visible even when no focus session is running.
export function activePassSiteForUrl(url, config, passes, state) {
    const hostname = parseHttpHostname(url);
    if (!hostname) return null;
    const now = Date.now();
    const effectiveSites = getEffectiveBlockedSites(config, state);
    return effectiveSites.find(site =>
        hostnameMatchesSite(hostname, site) &&
        passes.allowedUntil[site] > now && Boolean(passes.allowedReasons[site])) || null;
}
