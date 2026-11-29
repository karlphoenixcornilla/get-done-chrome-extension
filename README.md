# Get Done

A Chrome extension for intentional browsing. Focus and breaks are both stopwatches. During a focus session, websites you add are redirected to a pause page. State an intention and choose a visit time from 1 to 1440 minutes, or start a break and browse freely until you choose to focus again.

## Install

1. Open `chrome://extensions` in Chrome and enable **Developer mode**.
2. Select **Load unpacked** and choose this repository folder.
3. Open Get Done from the toolbar, use **Manage blocked websites** to add websites, then start a session and start focusing.

The focus and break timers pause and resume when you switch between them. The popup shows the local start time while a session is active and only the Start session button when it is not. Pausing focus leaves the session timer running; pausing the session freezes all timers until you resume it. End a session to stop its timers; starting another session begins with zeroed timers. Ending a session or resetting the current focus or break timer asks for confirmation. The timer and blocked website list are saved locally in the browser. Open tabs are checked when the extension state changes or you open the popup; the active page is also checked when you switch tabs or return to the browser. The chosen visit pass applies to the whole website and restores the block for new navigations when it expires.

During focus and breaks, a floating timer shows the current count on web pages. Use **Hide** to collapse its count and **Show** to reveal it again. Drag the handle to move it; it attaches with a spring-like motion to the nearest top, right, bottom, or left wall unless **Attach to nearest wall** is turned off in the popup. Close it with **×**, then use **Show floating timer** in the popup to bring it back. These choices are saved across tabs.

While a temporary visit pass is active, the floating widget also shows that website's icon, remaining time, and stated intention on that website only. Each website keeps its own reminder.
