let audioContext = null;

function playChime() {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Context) return;
    if (!audioContext || audioContext.state === "closed") {
        audioContext = new Context();
    }
    if (audioContext.state === "suspended") {
        audioContext.resume().catch(() => {});
    }
    const now = audioContext.currentTime;
    const notes = [
        { frequency: 587.33, start: 0, duration: 0.45 },
        { frequency: 880.0, start: 0.18, duration: 0.65 }
    ];
    for (const note of notes) {
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(note.frequency, now + note.start);
        gain.gain.setValueAtTime(0.0001, now + note.start);
        gain.gain.exponentialRampToValueAtTime(0.18, now + note.start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);
        oscillator.connect(gain);
        gain.connect(audioContext.destination);
        oscillator.start(now + note.start);
        oscillator.stop(now + note.start + note.duration + 0.02);
    }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type !== "playChime") return false;
    try {
        playChime();
        sendResponse({ ok: true });
    } catch (error) {
        sendResponse({ ok: false, error: error.message });
    }
    return false;
});
