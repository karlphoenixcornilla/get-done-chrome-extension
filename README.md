# Get Done

### What Get Done does

Get Done combines simple Pomodoro countdown timers with intentional website blocking.

- **Focus sessions and break sessions**: Switch between **Focus session**, **Short break**, and **Long break** using the vertical carousel in the popup or the floating timer on every webpage.
- **Customizable timer durations**: Configure how long focus sessions, short breaks, and long breaks run (and toggle the end-of-timer chime) from **Settings**.
- **Built-in timer alert**: When a timer reaches `00:00`, Get Done plays a chime and slides the carousel to the next idle mode (`Focus` -> `Short break`, `Short break` / `Long break` -> `Focus`) without auto-starting.
- **Intentional website blocking**: Websites in **Websites blocked** are always paused before opening (even during breaks). Websites in **Blocked during focus session** are paused only while a focus timer is running. To visit a blocked website, state your intention and set a timed visit pass.

### Upcoming features

- Custom ringtones for timer alerts.
- Local ML that predicts your energy levels based on time-of-day and how your breaks restore your focus energy.
- Cross-device sync for timer state.
- Mobile version with standby timers.

## How to Install

Follow these steps for installation:

1. Open `chrome://extensions` in Chrome and enable **Developer mode**.
2. Select **Load unpacked** and choose this repository folder.
3. Open Get Done from the toolbar, open **Settings** (the gear icon) to configure timer durations and blocked websites, then start a focus session.

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the current-state architecture, state model, and module reference.
