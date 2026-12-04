(() => {
    const ID = "get-done-floating-timer";
    const existing = document.getElementById(ID);
    if (existing?.dataset.version === "13") return;
    existing?.remove();

    const EDGE = 0;
    const SNAP_TRANSITION = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
        ? "none" : "left 560ms cubic-bezier(.22, 1.28, .3, 1), top 560ms cubic-bezier(.22, 1.28, .3, 1)";
    const host = document.createElement("div");
    host.id = ID;
    host.dataset.version = "13";
    host.style.display = "none";
    host.style.transition = "none";
    const shadow = host.attachShadow({ mode: "closed" });
    shadow.innerHTML = `
        <style>
            :host {
                all: initial;
                position: fixed;
                z-index: 2147483647;
                font-family: Arial, sans-serif;
            }
            * { box-sizing: border-box; }
            .shell { display: flex; flex-direction: column; }
            .widget {
                display: flex;
                align-items: center;
                min-height: 46px;
                padding: 4px;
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
            button:hover { background: rgba(255, 255, 255, .2); }
            button:focus-visible { outline: 2px solid #fff; outline-offset: -2px; }
            .grip {
                width: 25px;
                height: 34px;
                font-size: 17px;
                letter-spacing: -5px;
                cursor: grab;
                touch-action: none;
                user-select: none;
            }
            .grip:active { cursor: grabbing; }
            .readout { min-width: 93px; padding: 0 8px 0 4px; white-space: nowrap; }
            .mode { font-size: 9px; font-weight: 700; letter-spacing: .12em; }
            .time { margin-top: 2px; font-size: 16px; font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1; }
            .toggle { min-width: 37px; height: 30px; padding: 0 5px; font-size: 10px; font-weight: 700; }
            .mode-action {
                position: relative;
                top: -1px;
                align-self: center;
                width: 100%;
                height: 0;
                margin-bottom: -1px;
                overflow: hidden;
                padding: 0;
                border: 0 solid #000;
                border-radius: 0 0 12px 12px;
                background: #000;
                color: #fff;
                font-size: 11px;
                font-weight: 700;
                white-space: nowrap;
                opacity: 0;
                pointer-events: none;
                transition: height 220ms cubic-bezier(.2, 1.35, .3, 1), opacity 100ms ease;
            }
            .shell:has(.widget:hover) .mode-action,
            .shell:has(.mode-action:hover) .mode-action,
            .shell:has(.widget :focus-visible) .mode-action,
            .shell:has(.mode-action:focus-visible) .mode-action {
                height: 34px;
                border-width: 0 1px 1px;
                opacity: 1;
                pointer-events: auto;
            }
            .shell:has(.widget:hover) .widget,
            .shell:has(.mode-action:hover) .widget,
            .shell:has(.widget :focus-visible) .widget,
            .shell:has(.mode-action:focus-visible) .widget { border-radius: 12px 12px 0 0; }
            .mode-action:hover { background: #fff; color: #000; }
            .shell.break .mode-action { background: #fff; color: #000; }
            .shell.break .mode-action:hover { background: #000; color: #fff; }
            .shell.break .mode-action:focus-visible { outline-color: #000; }
            .mode-action:disabled { opacity: .5; cursor: not-allowed; }
            @media (prefers-reduced-motion: reduce) { .mode-action, .end-visit { transition: none; } }
            .close { width: 28px; height: 30px; font-size: 20px; line-height: 1; }
            .collapsed .readout { display: none; }
            .reminder { max-width: 280px; margin-top: 4px; padding: 8px; border: 1px solid #000; border-radius: 10px; background: #fff; color: #000; font-size: 11px; line-height: 1.35; }
            .reminder-head { display: none; align-items: center; gap: 4px; margin: -2px 0 6px; padding-bottom: 5px; border-bottom: 1px solid rgba(0, 0, 0, .15); }
            .reminder-title { font-size: 9px; font-weight: 700; letter-spacing: .12em; }
            .reminder-grip { width: 22px; height: 24px; font-size: 15px; }
            .reminder-grip:hover { background: rgba(0, 0, 0, .1); }
            .reminder-grip:focus-visible { outline-color: #000; }
            .shell.reminder-only .widget, .shell.reminder-only .mode-action { display: none; }
            .shell.reminder-only .reminder { margin-top: 0; box-shadow: 3px 3px 0 rgba(0, 0, 0, .25); }
            .shell.reminder-only .reminder-head { display: flex; }
            .reminder-line { display: flex; gap: 8px; }
            .reminder[hidden], .shell:not(.reminder-only).collapsed .reminder { display: none; }
            .site-icon, .site-fallback { width: 22px; height: 22px; flex: none; border-radius: 5px; }
            .site-fallback { display: none; place-items: center; background: #000; color: #fff; font-weight: 700; }
            .reminder-copy { min-width: 0; overflow-wrap: anywhere; }
            .remaining { display: block; margin-bottom: 2px; font-weight: 700; }
            .end-visit { display: block; width: 100%; height: 27px; margin-top: 6px; border: 1px solid #000; color: #000; font-size: 10px; font-weight: 700; opacity: 0; pointer-events: none; transition: opacity 120ms ease; }
            .reminder:hover .end-visit, .reminder:focus-within .end-visit { opacity: 1; pointer-events: auto; }
            .end-visit:hover { background: #000; color: #fff; }
        </style>
        <div class="shell">
        <div class="widget">
            <button class="grip widget-grip" type="button" aria-label="Drag timer" title="Drag timer">⋮⋮</button>
            <div class="readout" aria-live="off">
                <div class="mode"></div>
                <div class="time"></div>
            </div>
            <button class="toggle" type="button" aria-label="Hide timer">Hide</button>
            <button class="close" type="button" aria-label="Close floating timer" title="Close floating timer">×</button>
        </div>
        <button class="mode-action" type="button"></button>
        <div class="reminder" hidden>
            <div class="reminder-head">
                <button class="grip reminder-grip" type="button" aria-label="Drag reminder" title="Drag reminder">⋮⋮</button>
                <span class="reminder-title">INTENTIONAL VISIT</span>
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
    const mode = shadow.querySelector(".mode");
    const time = shadow.querySelector(".time");
    const modeAction = shadow.querySelector(".mode-action");
    const toggle = shadow.querySelector(".toggle");
    const close = shadow.querySelector(".close");
    const reminder = shadow.querySelector(".reminder");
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

    siteIcon.addEventListener("error", () => {
        siteIcon.style.display = "none";
        siteFallback.style.display = "grid";
    });

    function formatTime(milliseconds) {
        const seconds = Math.floor(Math.max(0, milliseconds) / 1000);
        return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
            .map(part => String(part).padStart(2, "0")).join(":");
    }

    function clamp(value, maximum) {
        return Math.max(EDGE, Math.min(value, Math.max(EDGE, maximum - EDGE)));
    }

    function effectiveBlockedSites() {
        if (!blockingConfig) return [];
        const activeBreak = Boolean(state?.sessionActive && state.sessionTickStartedAt !== null && state.mode === "break");
        if (activeBreak) return [];
        const activeFocus = Boolean(state?.sessionActive && state.sessionTickStartedAt !== null && state.mode === "focus");
        const always = blockingConfig.always || [];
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

    function render() {
        const showTimer = Boolean(state?.sessionActive && (state.mode === "focus" || state.mode === "break") && !state.floatingClosed);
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
            const focus = state.mode === "focus";
            const startedAt = focus ? state.focusStartedAt : state.breakStartedAt;
            const elapsed = (focus ? state.focusElapsed : state.breakElapsed) || 0;
            const duration = elapsed + (startedAt == null ? 0 : now - startedAt);
            const label = `${focus ? "FOCUS" : "BREAK"}${state.sessionTickStartedAt === null ? " PAUSED" : ""}`;
            const clock = formatTime(duration);
            mode.textContent = label;
            time.textContent = clock;
            widget.classList.toggle("collapsed", Boolean(state.floatingCollapsed));
            widget.classList.toggle("break", !focus);
            shell.classList.toggle("collapsed", Boolean(state.floatingCollapsed));
            shell.classList.toggle("break", !focus);
            modeAction.textContent = focus ? "Take a break" : "Resume focus";
            modeAction.disabled = state.sessionTickStartedAt === null;
            toggle.textContent = state.floatingCollapsed ? "Show" : "Hide";
            toggle.setAttribute("aria-label", state.floatingCollapsed ? "Show timer" : "Hide timer");
            grip.title = `${label} · ${clock} · Drag to move`;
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
            remaining.textContent = `${formatTime(blockingPasses.allowedUntil[site] - now)} left on ${site}`;
            reason.textContent = blockingPasses.allowedReasons[site];
        }
        place();
    }

    function applySnapshot(snapshot) {
        if (!snapshot) return;
        state = snapshot;
        if (snapshot.blockingConfig) blockingConfig = snapshot.blockingConfig;
        if (snapshot.blockingPasses) blockingPasses = snapshot.blockingPasses;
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
    close.addEventListener("click", () => {
        if (!state) return;
        state.floatingClosed = true;
        render();
        saveControl("close");
    });
    modeAction.addEventListener("click", async () => {
        if (!state || state.sessionTickStartedAt === null) return;
        try {
            const response = await chrome.runtime.sendMessage({ type: state.mode === "focus" ? "break" : "endBreak" });
            if (response?.ok) {
                applySnapshot(response.state);
                render();
            }
        } catch { /* The current page may need to be reloaded after an extension update. */ }
    });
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
        state = result.state;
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
