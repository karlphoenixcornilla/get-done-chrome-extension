(() => {
    const ID = "get-done-floating-timer";
    const existing = document.getElementById(ID);
    if (existing?.dataset.version === "16") return;
    existing?.remove();

    const EDGE = 0;
    const REDUCED_MOTION = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const SNAP_TRANSITION = REDUCED_MOTION
        ? "none"
        : "left 560ms cubic-bezier(.22, 1.28, .3, 1), top 560ms cubic-bezier(.22, 1.28, .3, 1)";
    const MODE_LABELS = {
        focus: "FOCUS",
        shortBreak: "SHORT BREAK",
        longBreak: "LONG BREAK"
    };
    const DEFAULT_MODE_MINUTES = {
        focus: 25,
        shortBreak: 5,
        longBreak: 15
    };

    const host = document.createElement("div");
    host.id = ID;
    host.dataset.version = "16";
    host.style.display = "none";
    host.style.transition = "none";
    const shadow = host.attachShadow({ mode: "closed" });
    const gripIconSvg = `<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true" focusable="false"><circle cx="5.5" cy="3.5" r="1.15"/><circle cx="10.5" cy="3.5" r="1.15"/><circle cx="5.5" cy="8" r="1.15"/><circle cx="10.5" cy="8" r="1.15"/><circle cx="5.5" cy="12.5" r="1.15"/><circle cx="10.5" cy="12.5" r="1.15"/></svg>`;
    const chevronIconSvg = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M15 18l-6-6 6-6"/></svg>`;
    shadow.innerHTML = `
        <style>
            :host {
                all: initial;
                position: fixed;
                z-index: 2147483647;
                font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
            }
            * { box-sizing: border-box; }
            .shell { display: flex; flex-direction: column; }
            .widget {
                display: flex;
                align-items: center;
                min-height: 48px;
                padding: 5px;
                border: 1px solid #000;
                border-radius: 12px;
                background: #000;
                color: #fff;
                box-shadow: 3px 3px 0 rgba(0, 0, 0, .25);
            }
            .widget.break { background: #fff; color: #000; }
            .widget.break button:hover { background: rgba(0, 0, 0, .1); }
            .widget.break button:focus-visible { outline-color: #000; }
            button {
                flex: none;
                border: 0;
                border-radius: 7px;
                background: transparent;
                color: inherit;
                font: inherit;
                cursor: pointer;
            }
            button svg { display: block; }
            button:hover { background: rgba(255, 255, 255, .2); }
            button:focus-visible { outline: 2px solid #fff; outline-offset: -2px; }
            .grip {
                display: grid;
                width: 24px;
                height: 34px;
                padding: 0;
                place-items: center;
                cursor: grab;
                touch-action: none;
                user-select: none;
            }
            .grip:active { cursor: grabbing; }
            .carousel-arrows {
                display: flex;
                flex-direction: column;
                gap: 2px;
                margin-right: 2px;
            }
            .carousel-step {
                display: grid;
                width: 18px;
                height: 15px;
                padding: 0;
                place-items: center;
                border-radius: 4px;
                opacity: .8;
            }
            .carousel-step:hover { opacity: 1; }
            .readout { min-width: 96px; padding: 0 10px 0 6px; overflow: hidden; white-space: nowrap; }
            .readout-track { display: block; }
            .readout-track.slide-next { animation: slideNext 180ms cubic-bezier(.22, 1, .36, 1); }
            .readout-track.slide-prev { animation: slidePrev 180ms cubic-bezier(.22, 1, .36, 1); }
            @keyframes slideNext { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
            @keyframes slidePrev { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: translateY(0); } }
            @media (prefers-reduced-motion: reduce) { .readout-track.slide-next, .readout-track.slide-prev, .toggle svg, .reminder-toggle svg { animation: none; transition: none; } }
            .mode { font-size: 10px; font-weight: 700; letter-spacing: .12em; }
            .time { margin-top: 2px; font-size: 16px; font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1; }
            .toggle, .close { display: grid; width: 28px; height: 28px; padding: 0; place-items: center; }
            .toggle svg { transition: transform 180ms ease; }
            .collapsed .toggle svg { transform: rotate(180deg); }
            .drawer {
                position: relative;
                top: -1px;
                display: flex;
                align-self: center;
                width: 100%;
                height: 0;
                margin-bottom: -1px;
                overflow: hidden;
                border: 0 solid #000;
                border-radius: 0 0 12px 12px;
                background: #000;
                color: #fff;
                opacity: 0;
                pointer-events: none;
                transition: height 220ms cubic-bezier(.2, 1.35, .3, 1), opacity 100ms ease;
            }
            .drawer button {
                flex: 1;
                height: 100%;
                border-radius: 0;
                font-size: 11px;
                font-weight: 700;
                white-space: nowrap;
            }
            .drawer .reset-action {
                flex: none;
                width: 58px;
                border-left: 1px solid rgba(255, 255, 255, .25);
            }
            .shell:has(.widget:hover) .drawer,
            .shell:has(.drawer:hover) .drawer,
            .shell:has(.widget :focus-visible) .drawer,
            .shell:has(.drawer :focus-visible) .drawer {
                height: 30px;
                border-width: 0 1px 1px;
                opacity: 1;
                pointer-events: auto;
            }
            .shell:has(.widget:hover) .widget,
            .shell:has(.drawer:hover) .widget,
            .shell:has(.widget :focus-visible) .widget,
            .shell:has(.drawer :focus-visible) .widget { border-radius: 12px 12px 0 0; }
            .drawer button:hover { background: #fff; color: #000; }
            .shell.break .drawer { background: #fff; color: #000; }
            .shell.break .drawer .reset-action { border-left-color: rgba(0, 0, 0, .2); }
            .shell.break .drawer button:hover { background: #000; color: #fff; }
            .shell.break .drawer button:focus-visible { outline-color: #000; }
            .drawer button:disabled { opacity: .5; cursor: not-allowed; }
            @media (prefers-reduced-motion: reduce) { .drawer, .end-visit { transition: none; } }
            .collapsed .carousel-arrows,
            .collapsed .readout { display: none; }
            .reminder { max-width: 280px; margin-top: 6px; padding: 10px 12px; border: 1px solid #000; border-radius: 10px; background: #fff; color: #000; font-size: 11px; line-height: 1.5; }
            .reminder-head { display: flex; align-items: center; gap: 6px; margin: -2px 0 8px; padding-bottom: 6px; border-bottom: 1px solid rgba(0, 0, 0, .15); }
            .reminder-title { margin-right: auto; font-size: 10px; font-weight: 700; letter-spacing: .12em; }
            .reminder-compact-time { display: none; margin-right: auto; font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1; white-space: nowrap; }
            .reminder-grip { display: none; width: 22px; height: 24px; }
            .reminder-toggle { display: grid; width: 24px; height: 24px; padding: 0; place-items: center; }
            .reminder-toggle svg { transition: transform 180ms ease; }
            .reminder-grip:hover, .reminder-toggle:hover { background: rgba(0, 0, 0, .1); }
            .reminder-grip:focus-visible, .reminder-toggle:focus-visible { outline-color: #000; }
            .reminder.collapsed { padding: 6px 8px 6px 10px; }
            .reminder.collapsed .reminder-head { margin: 0; padding-bottom: 0; border-bottom: 0; }
            .reminder.collapsed .reminder-title, .reminder.collapsed .reminder-line, .reminder.collapsed .end-visit { display: none; }
            .reminder.collapsed .reminder-compact-time { display: block; }
            .reminder.collapsed .reminder-toggle svg { transform: rotate(180deg); }
            .shell.reminder-only .widget, .shell.reminder-only .drawer { display: none; }
            .shell.reminder-only .reminder { margin-top: 0; box-shadow: 3px 3px 0 rgba(0, 0, 0, .25); }
            .shell.reminder-only .reminder.collapsed { padding: 6px 8px; }
            .shell.reminder-only .reminder-grip { display: grid; }
            .reminder-line { display: flex; gap: 8px; }
            .reminder[hidden], .shell:not(.reminder-only).collapsed .reminder { display: none; }
            .site-icon, .site-fallback { width: 22px; height: 22px; flex: none; border-radius: 5px; }
            .site-fallback { display: none; place-items: center; background: #000; color: #fff; font-weight: 700; }
            .reminder-copy { min-width: 0; overflow-wrap: anywhere; }
            .remaining { display: block; margin-bottom: 2px; font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; }
            .end-visit { display: block; width: 100%; height: 28px; margin-top: 8px; border: 1px solid #000; border-radius: 7px; color: #000; font-size: 11px; font-weight: 700; opacity: 0; pointer-events: none; transition: opacity 120ms ease; }
            .reminder:hover .end-visit, .reminder:focus-within .end-visit { opacity: 1; pointer-events: auto; }
            .end-visit:hover { background: #000; color: #fff; }
        </style>
        <div class="shell">
        <div class="widget">
            <button class="grip widget-grip" type="button" aria-label="Drag timer" title="Drag timer">${gripIconSvg}</button>
            <div class="carousel-arrows" role="group" aria-label="Timer mode carousel">
                <button class="carousel-step carousel-prev" type="button" aria-label="Previous timer mode" title="Previous mode">
                    <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M18 15l-6-6-6 6"/></svg>
                </button>
                <button class="carousel-step carousel-next" type="button" aria-label="Next timer mode" title="Next mode">
                    <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6"/></svg>
                </button>
            </div>
            <div class="readout" aria-live="off">
                <div class="readout-track">
                    <div class="mode"></div>
                    <div class="time"></div>
                </div>
            </div>
            <button class="toggle" type="button" aria-label="Hide timer" title="Hide timer" aria-expanded="true">
                ${chevronIconSvg}
            </button>
            <button class="close" type="button" aria-label="Close floating timer" title="Close floating timer">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>
            </button>
        </div>
        <div class="drawer">
            <button class="mode-action" type="button"></button>
            <button class="reset-action" type="button" hidden>Reset</button>
        </div>
        <div class="reminder" hidden>
            <div class="reminder-head">
                <button class="grip reminder-grip" type="button" aria-label="Drag reminder" title="Drag reminder">${gripIconSvg}</button>
                <span class="reminder-title">INTENTIONAL VISIT</span>
                <span class="reminder-compact-time"></span>
                <button class="reminder-toggle" type="button" aria-label="Hide intentional visit" title="Hide intentional visit" aria-expanded="true">${chevronIconSvg}</button>
            </div>
            <div class="reminder-line">
            <img class="site-icon" width="22" height="22" alt="">
            <span class="site-fallback" aria-hidden="true"></span>
            <div class="reminder-copy"><span class="remaining"></span><span class="reason"></span></div>
            </div>
            <button class="end-visit" type="button" aria-label="End website visit">End</button>
        </div>
        </div>`;
    document.documentElement.append(host);

    const shell = shadow.querySelector(".shell");
    const widget = shadow.querySelector(".widget");
    const grip = shadow.querySelector(".widget-grip");
    const reminderGrip = shadow.querySelector(".reminder-grip");
    const carouselPrev = shadow.querySelector(".carousel-prev");
    const carouselNext = shadow.querySelector(".carousel-next");
    const readout = shadow.querySelector(".readout");
    const readoutTrack = shadow.querySelector(".readout-track");
    const mode = shadow.querySelector(".mode");
    const time = shadow.querySelector(".time");
    const modeAction = shadow.querySelector(".mode-action");
    const resetAction = shadow.querySelector(".reset-action");
    const toggle = shadow.querySelector(".toggle");
    const close = shadow.querySelector(".close");
    const reminder = shadow.querySelector(".reminder");
    const reminderCompactTime = shadow.querySelector(".reminder-compact-time");
    const reminderToggle = shadow.querySelector(".reminder-toggle");
    const siteIcon = shadow.querySelector(".site-icon");
    const siteFallback = shadow.querySelector(".site-fallback");
    const remaining = shadow.querySelector(".remaining");
    const reason = shadow.querySelector(".reason");
    const endVisit = shadow.querySelector(".end-visit");

    let state = null;
    let blockingConfig = null;
    let blockingPasses = null;
    let dragging = null;
    let reminderSite = null;
    let lastRenderedMode = null;
    let syncedEndsAt = null;
    let lastWheelAt = 0;

    siteIcon.addEventListener("error", () => {
        siteIcon.style.display = "none";
        siteFallback.style.display = "grid";
    });

    function formatCountdown(milliseconds) {
        const totalSeconds = Math.ceil(Math.max(0, milliseconds) / 1000);
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor(totalSeconds / 60) % 60;
        const seconds = totalSeconds % 60;
        const parts = hours > 0 ? [hours, minutes, seconds] : [minutes, seconds];
        return parts.map(part => String(part).padStart(2, "0")).join(":");
    }

    function formatVisitRemaining(milliseconds) {
        const seconds = Math.floor(Math.max(0, milliseconds) / 1000);
        return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
            .map(part => String(part).padStart(2, "0")).join(":");
    }

    function clamp(value, maximum) {
        return Math.max(EDGE, Math.min(value, Math.max(EDGE, maximum - EDGE)));
    }

    function effectiveBlockedSites() {
        if (!blockingConfig) return [];
        const always = blockingConfig.always || [];
        const activeFocus = Boolean(state?.status === "running" && state.mode === "focus");
        if (!activeFocus) return always;
        const focus = blockingConfig.groups?.focus || [];
        return [...new Set([...always, ...focus])];
    }

    function place() {
        if (dragging || host.style.display === "none") return;
        const width = host.getBoundingClientRect().width;
        const height = host.getBoundingClientRect().height;
        const position = state?.floatingPosition;
        let x = position?.x ?? innerWidth - width - EDGE;
        let y = position?.y ?? (innerHeight - height) / 2;
        if (state?.floatingSnap !== false) {
            switch (state?.floatingWall || "right") {
                case "top": y = EDGE; break;
                case "bottom": y = innerHeight - height - EDGE; break;
                case "left": x = EDGE; break;
                default: x = innerWidth - width - EDGE;
            }
        }
        host.style.left = `${clamp(x, innerWidth - width)}px`;
        host.style.top = `${clamp(y, innerHeight - height)}px`;
    }

    function animateCarousel(direction) {
        if (REDUCED_MOTION) return;
        const className = direction === "prev" ? "slide-prev" : "slide-next";
        readoutTrack.classList.remove("slide-prev", "slide-next");
        void readoutTrack.offsetWidth;
        readoutTrack.classList.add(className);
    }

    function render() {
        const showTimer = Boolean(state && !state.floatingClosed);
        const hostname = location.hostname.toLowerCase();
        const now = Date.now();
        const site = effectiveBlockedSites().find(domain =>
            (hostname === domain || hostname.endsWith(`.${domain}`)) &&
            blockingPasses?.allowedUntil?.[domain] > now && blockingPasses?.allowedReasons?.[domain]);
        const showReminder = Boolean(site) && (!showTimer || !state?.floatingCollapsed);
        const visible = showTimer || showReminder;
        host.style.display = visible ? "block" : "none";
        if (!visible) return;

        const reminderOnly = !showTimer && showReminder;
        shell.classList.toggle("reminder-only", reminderOnly);
        if (showTimer) {
            const isBreak = state.mode !== "focus";
            const isRunning = state.status === "running";
            const isPaused = state.status === "paused";
            const leftMs = isRunning && state.endsAt != null
                ? Math.max(0, state.endsAt - now)
                : Math.max(0, state.remainingMs ?? state.durationMs ?? (DEFAULT_MODE_MINUTES[state.mode] ?? 25) * 60 * 1000);

            if (lastRenderedMode !== null && lastRenderedMode !== state.mode) {
                animateCarousel(state.slideDirection);
            }
            lastRenderedMode = state.mode;

            const baseLabel = MODE_LABELS[state.mode] || MODE_LABELS.focus;
            const label = isPaused ? `${baseLabel} PAUSED` : baseLabel;
            const clock = formatCountdown(leftMs);
            mode.textContent = label;
            time.textContent = clock;

            widget.classList.toggle("collapsed", Boolean(state.floatingCollapsed));
            widget.classList.toggle("break", isBreak);
            shell.classList.toggle("collapsed", Boolean(state.floatingCollapsed));
            shell.classList.toggle("break", isBreak);

            modeAction.textContent = isRunning ? "Pause" : isPaused ? "Resume" : "Start";
            resetAction.hidden = !isRunning && !isPaused;
            const toggleLabel = state.floatingCollapsed ? "Show timer" : "Hide timer";
            toggle.setAttribute("aria-label", toggleLabel);
            toggle.setAttribute("aria-expanded", String(!state.floatingCollapsed));
            toggle.title = toggleLabel;
            grip.title = `${label} · ${clock} · Drag to move`;

            if (isRunning && leftMs <= 0 && state.endsAt != null && syncedEndsAt !== state.endsAt) {
                syncedEndsAt = state.endsAt;
                chrome.runtime.sendMessage({ type: "get" })
                    .then(response => {
                        if (response?.ok) {
                            applySnapshot(response.state);
                            render();
                        }
                    })
                    .catch(() => {});
            }
        } else {
            widget.classList.remove("collapsed", "break");
            shell.classList.remove("collapsed", "break");
        }

        reminder.hidden = !site;
        if (site) {
            if (reminderSite !== site) {
                reminderSite = site;
                siteIcon.style.display = "block";
                siteFallback.style.display = "none";
                siteFallback.textContent = site[0].toUpperCase();
                siteIcon.src = document.querySelector("link[rel~='icon']")?.href || `${location.origin}/favicon.ico`;
            }
            const visitClock = formatVisitRemaining(blockingPasses.allowedUntil[site] - now);
            const isReminderCollapsed = Boolean(state?.reminderCollapsed);
            remaining.textContent = `${visitClock} left on ${site}`;
            reason.textContent = blockingPasses.allowedReasons[site];
            reminderCompactTime.textContent = visitClock;
            reminderCompactTime.title = `${visitClock} left on ${site} · ${blockingPasses.allowedReasons[site]}`;
            reminder.classList.toggle("collapsed", isReminderCollapsed);
            const reminderToggleLabel = isReminderCollapsed ? "Show intentional visit" : "Hide intentional visit";
            reminderToggle.setAttribute("aria-label", reminderToggleLabel);
            reminderToggle.setAttribute("aria-expanded", String(!isReminderCollapsed));
            reminderToggle.title = reminderToggleLabel;
        }
        place();
    }

    function applySnapshot(snapshot) {
        if (!snapshot) return;
        state = snapshot;
        if (snapshot.blockingConfig) blockingConfig = snapshot.blockingConfig;
        if (snapshot.blockingPasses) blockingPasses = snapshot.blockingPasses;
    }

    async function sendAction(type, extra = {}) {
        try {
            const response = await chrome.runtime.sendMessage({ type, ...extra });
            if (response?.ok) {
                applySnapshot(response.state);
                render();
            }
        } catch { /* The current page may need to be reloaded after an extension update. */ }
    }

    async function saveControl(action) {
        try {
            await chrome.runtime.sendMessage({ type: "floating", action });
        } catch { /* The current page may need to be reloaded after an extension update. */ }
    }

    toggle.addEventListener("click", () => {
        if (!state) return;
        state.floatingCollapsed = !state.floatingCollapsed;
        render();
        saveControl(state.floatingCollapsed ? "collapse" : "expand");
    });
    reminderToggle.addEventListener("click", () => {
        if (!state) return;
        state.reminderCollapsed = !state.reminderCollapsed;
        render();
        saveControl(state.reminderCollapsed ? "collapseReminder" : "expandReminder");
    });
    close.addEventListener("click", () => {
        if (!state) return;
        state.floatingClosed = true;
        render();
        saveControl("close");
    });
    carouselPrev.addEventListener("click", () => sendAction("stepMode", { direction: "prev" }));
    carouselNext.addEventListener("click", () => sendAction("stepMode", { direction: "next" }));
    readout.addEventListener("wheel", event => {
        if (Math.abs(event.deltaY) < 4) return;
        event.preventDefault();
        const now = Date.now();
        if (now - lastWheelAt < 180) return;
        lastWheelAt = now;
        sendAction("stepMode", { direction: event.deltaY > 0 ? "next" : "prev" });
    }, { passive: false });

    modeAction.addEventListener("click", () => {
        if (!state) return;
        sendAction(state.status === "running" ? "pause" : "start");
    });
    resetAction.addEventListener("click", () => sendAction("reset"));

    endVisit.addEventListener("click", async () => {
        if (!reminderSite || reminder.hidden) return;
        endVisit.disabled = true;
        endVisit.textContent = "Ending…";
        try {
            const response = await chrome.runtime.sendMessage({ type: "endVisit", site: reminderSite });
            if (response?.ok) {
                applySnapshot(response.state);
                render();
            } else {
                endVisit.title = response?.error || "Could not end visit";
            }
        } catch { /* Navigation may close this script after the visit ends. */ }
        endVisit.disabled = false;
        endVisit.textContent = "End";
    });
    for (const event of ["mouseenter", "mouseleave", "focusin", "focusout"]) {
        shell.addEventListener(event, () => requestAnimationFrame(place));
    }
    new ResizeObserver(() => {
        if (dragging) return;
        host.style.transition = "none";
        place();
    }).observe(shell);

    function finishDrag() {
        if (!dragging) return;
        dragging = null;
        const rect = host.getBoundingClientRect();
        const distances = {
            top: rect.top, right: innerWidth - rect.right,
            bottom: innerHeight - rect.bottom, left: rect.left
        };
        const wall = Object.keys(distances).reduce((nearest, side) =>
            distances[side] < distances[nearest] ? side : nearest, "top");
        if (state) {
            state.floatingPosition = { x: rect.left, y: rect.top };
            state.floatingWall = wall;
        }
        host.style.transition = state?.floatingSnap === false ? "none" : SNAP_TRANSITION;
        place();
        chrome.runtime.sendMessage({ type: "floating", action: "move",
            x: rect.left, y: rect.top, wall });
    }

    function bindGrip(gripElement) {
        gripElement.addEventListener("pointerdown", event => {
            if (event.button !== 0) return;
            event.preventDefault();
            dragging = { x: event.clientX, y: event.clientY,
                left: parseFloat(host.style.left), top: parseFloat(host.style.top) };
            host.style.transition = "none";
            gripElement.setPointerCapture(event.pointerId);
        });
        gripElement.addEventListener("pointermove", event => {
            if (!dragging) return;
            const width = host.getBoundingClientRect().width;
            const height = host.getBoundingClientRect().height;
            host.style.left = `${clamp(dragging.left + event.clientX - dragging.x, innerWidth - width)}px`;
            host.style.top = `${clamp(dragging.top + event.clientY - dragging.y, innerHeight - height)}px`;
        });
        gripElement.addEventListener("pointerup", finishDrag);
        gripElement.addEventListener("pointercancel", finishDrag);
    }

    bindGrip(grip);
    bindGrip(reminderGrip);
    window.addEventListener("resize", place);
    chrome.storage.local.get(["state", "blockingConfig", "blockingPasses"]).then(result => {
        state = result.state || {
            mode: "focus",
            status: "idle",
            durationMs: DEFAULT_MODE_MINUTES.focus * 60 * 1000,
            remainingMs: DEFAULT_MODE_MINUTES.focus * 60 * 1000,
            endsAt: null,
            floatingClosed: false,
            floatingCollapsed: false,
            reminderCollapsed: false
        };
        blockingConfig = result.blockingConfig;
        blockingPasses = result.blockingPasses;
        render();
    });
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== "local") return;
        let updated = false;
        if (changes.state) {
            if (state?.floatingSnap === false && changes.state.newValue?.floatingSnap !== false) {
                host.style.transition = SNAP_TRANSITION;
            }
            if (changes.state.newValue?.floatingSnap === false) host.style.transition = "none";
            state = changes.state.newValue;
            updated = true;
        }
        if (changes.blockingConfig) {
            blockingConfig = changes.blockingConfig.newValue;
            updated = true;
        }
        if (changes.blockingPasses) {
            blockingPasses = changes.blockingPasses.newValue;
            updated = true;
        }
        if (updated) render();
    });
    setInterval(render, 1000);
})();
