// Play the built-in timer chime via an MV3 offscreen document because service
// workers do not have direct access to Web Audio APIs.
const OFFSCREEN_URL = "app/backend/offscreen.html";

let creatingOffscreen = null;

async function ensureOffscreenDocument() {
    const existing = await chrome.runtime.getContexts({
        contextTypes: ["OFFSCREEN_DOCUMENT"],
        documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)]
    });
    if (existing.length > 0) return;

    if (creatingOffscreen) {
        await creatingOffscreen;
        return;
    }

    creatingOffscreen = chrome.offscreen.createDocument({
        url: OFFSCREEN_URL,
        reasons: ["AUDIO_PLAYBACK"],
        justification: "Play the timer chime when a focus or break timer ends."
    });
    try {
        await creatingOffscreen;
    } finally {
        creatingOffscreen = null;
    }
}

export async function playTimerEndChime() {
    try {
        await ensureOffscreenDocument();
        await chrome.runtime.sendMessage({ type: "playChime" });
    } catch { /* Audio playback must not block timer transitions or rules refresh. */ }
}
