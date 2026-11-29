(() => {
    const ID = "get-done-floating-timer";
    const existing = document.getElementById(ID);
    if (existing?.dataset.version === "4") return;
    existing?.remove();

    const EDGE = 0;
    const SNAP_TRANSITION = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
        ? "none" : "left 560ms cubic-bezier(.22, 1.28, .3, 1), top 560ms cubic-bezier(.22, 1.28, .3, 1)";
    const host = document.createElement("div");
    host.id = ID;
    host.dataset.version = "4";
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
            .close { width: 28px; height: 30px; font-size: 20px; line-height: 1; }
            .collapsed .readout { display: none; }
            .reminder { display: flex; gap: 8px; max-width: 280px; margin-top: 4px; padding: 8px; border: 1px solid #000; border-radius: 10px; background: #fff; color: #000; font-size: 11px; line-height: 1.35; }
            .reminder[hidden], .collapsed + .reminder { display: none; }
            .site-icon, .site-fallback { width: 22px; height: 22px; flex: none; border-radius: 5px; }
            .site-fallback { display: none; place-items: center; background: #000; color: #fff; font-weight: 700; }
            .reminder-copy { min-width: 0; overflow-wrap: anywhere; }
            .remaining { display: block; margin-bottom: 2px; font-weight: 700; }
        </style>
        <div class="widget">
            <button class="grip" type="button" aria-label="Drag timer" title="Drag timer">⋮⋮</button>
            <div class="readout" aria-live="off">
                <div class="mode"></div>
                <div class="time"></div>
            </div>
            <button class="toggle" type="button" aria-label="Hide timer">Hide</button>
            <button class="close" type="button" aria-label="Close floating timer" title="Close floating timer">×</button>
        </div>
        <div class="reminder" hidden>
            <img class="site-icon" width="22" height="22" alt="">
            <span class="site-fallback" aria-hidden="true"></span>
            <div class="reminder-copy"><span class="remaining"></span><span class="reason"></span></div>
        </div>`;
    document.documentElement.append(host);

    const widget = shadow.querySelector(".widget");
    const grip = shadow.querySelector(".grip");
    const mode = shadow.querySelector(".mode");
    const time = shadow.querySelector(".time");
    const toggle = shadow.querySelector(".toggle");
    const close = shadow.querySelector(".close");
    const reminder = shadow.querySelector(".reminder");
    const siteIcon = shadow.querySelector(".site-icon");
    const siteFallback = shadow.querySelector(".site-fallback");
    const remaining = shadow.querySelector(".remaining");
    const reason = shadow.querySelector(".reason");
    let state = null;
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

    function place() {
        if (!state || dragging || host.style.display === "none") return;
        const width = host.getBoundingClientRect().width;
        const height = host.getBoundingClientRect().height;
        const position = state.floatingPosition;
        let x = position?.x ?? innerWidth - width - EDGE;
        let y = position?.y ?? (innerHeight - height) / 2;
        if (state.floatingSnap !== false) {
            switch (state.floatingWall || (state.floatingCorner?.endsWith("left") ? "left" : "right")) {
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
        const visible = state?.sessionActive && (state.mode === "focus" || state.mode === "break") && !state.floatingClosed;
        host.style.display = visible ? "block" : "none";
        if (!visible) return;
        const focus = state.mode === "focus";
        const startedAt = focus ? state.focusStartedAt : state.breakStartedAt;
        const elapsed = (focus ? state.focusElapsed : state.breakElapsed) || 0;
        const duration = elapsed + (startedAt == null ? 0 : Date.now() - startedAt);
        const label = `${focus ? "FOCUS" : "BREAK"}${state.sessionTickStartedAt === null ? " PAUSED" : ""}`;
        const clock = formatTime(duration);
        mode.textContent = label;
        time.textContent = clock;
        widget.classList.toggle("collapsed", Boolean(state.floatingCollapsed));
        widget.classList.toggle("break", !focus);
        toggle.textContent = state.floatingCollapsed ? "Show" : "Hide";
        toggle.setAttribute("aria-label", state.floatingCollapsed ? "Show timer" : "Hide timer");
        grip.title = `${label} · ${clock} · Drag to move`;
        const hostname = location.hostname.toLowerCase();
        const site = state.mode === "focus" && state.sites?.find(domain =>
            (hostname === domain || hostname.endsWith(`.${domain}`)) &&
            state.allowedUntil?.[domain] > Date.now() && state.allowedReasons?.[domain]);
        reminder.hidden = !site;
        if (site) {
            if (reminderSite !== site) {
                reminderSite = site;
                siteIcon.style.display = "block";
                siteFallback.style.display = "none";
                siteFallback.textContent = site[0].toUpperCase();
                siteIcon.src = document.querySelector("link[rel~='icon']")?.href || `${location.origin}/favicon.ico`;
            }
            remaining.textContent = `${formatTime(state.allowedUntil[site] - Date.now())} left on ${site}`;
            reason.textContent = state.allowedReasons[site];
        }
        place();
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
    grip.addEventListener("pointerdown", event => {
        if (event.button !== 0) return;
        event.preventDefault();
        dragging = { x: event.clientX, y: event.clientY,
            left: parseFloat(host.style.left), top: parseFloat(host.style.top) };
        host.style.transition = "none";
        grip.setPointerCapture(event.pointerId);
    });
    grip.addEventListener("pointermove", event => {
        if (!dragging) return;
        const width = host.getBoundingClientRect().width;
        const height = host.getBoundingClientRect().height;
        host.style.left = `${clamp(dragging.left + event.clientX - dragging.x, innerWidth - width)}px`;
        host.style.top = `${clamp(dragging.top + event.clientY - dragging.y, innerHeight - height)}px`;
    });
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
        state.floatingPosition = { x: rect.left, y: rect.top };
        state.floatingWall = wall;
        host.style.transition = state.floatingSnap === false ? "none" : SNAP_TRANSITION;
        place();
        chrome.runtime.sendMessage({ type: "floating", action: "move",
            x: rect.left, y: rect.top, wall });
    }
    grip.addEventListener("pointerup", finishDrag);
    grip.addEventListener("pointercancel", finishDrag);
    window.addEventListener("resize", place);
    chrome.storage.local.get("state").then(result => {
        state = result.state;
        render();
    });
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== "local" || !changes.state) return;
        if (state?.floatingSnap === false && changes.state.newValue.floatingSnap !== false) {
            host.style.transition = SNAP_TRANSITION;
        }
        if (changes.state.newValue.floatingSnap === false) host.style.transition = "none";
        state = changes.state.newValue;
        render();
    });
    setInterval(render, 1000);
})();
