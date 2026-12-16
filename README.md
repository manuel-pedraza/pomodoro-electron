# Ripe 🍅

A Pomodoro timer that schedules your day. List what you want to get done and how many pomodoros each task takes. Ripe lays the tasks out on the clock, breaks included, so you can see when each one will be finished and when your day ends. It can also start your day by itself at a set time.

Ripe runs on Windows, macOS and Linux. It lives in the tray (menu bar on macOS), keeps running when the window is closed, and works through global hotkeys while you're in another app.

Stack: Electron · TypeScript · React · electron-vite · electron-builder · electron-updater · bun · GitHub Actions.

## Features

- **Timer:** focus, short break and long break, with a long break every N sessions. Breaks and focus can auto-start, and a chime plays when a phase ends.
- **Plan:** a task list with pomodoro estimates. The top open task is the one you're working on. Each finished focus session is credited to it.
- **Schedule:** every task gets a projected start–end clock time and the day gets a "done by" time. Both update live as the timer runs, and account for a break in progress and the long-break pattern.
- **Daily start:** choose a time and weekdays, and Ripe starts the first focus session for you.
- **Stats:** today, this week, streak, and a 7-day chart.
- **Desktop integration:**
  - The tray shows a live countdown (as menu bar text on macOS) and its icon changes colour by phase.
  - Progress appears on the taskbar button (Windows) and the dock icon (macOS).
  - Native notifications tell you when a phase ends.
  - Compact mode shrinks the window to an always-on-top strip.
  - Global hotkeys, a single running instance, and auto-update.

## Run

```bash
bun install
bun run dev
```

To test real Windows behaviour (tray, toasts, taskbar progress, hotkeys), run it from PowerShell on Windows, **not WSL**.

```bash
bun test            # timer, schedule and controller logic
bun run typecheck
bun run icon        # regenerate build/icon.png (drawn in code, see src/main/icon.ts)
```

## Hotkeys

| Action | Windows / Linux | macOS |
|---|---|---|
| Start / pause | Ctrl+Alt+P | ⌘⌥P |
| Skip phase | Ctrl+Alt+S | ⌘⌥S |
| Show / hide window | Ctrl+Alt+O | ⌘⌥O |

## Architecture

```
src/
  shared/
    types.ts       state, actions and the IPC contract (one source of truth for all processes)
    pomodoro.ts    pure timer state machine + input sanitising
    schedule.ts    projects the task list onto the clock
  main/
    controller.ts  owns state; applies actions; ticks the timer; credits tasks and history
    store.ts       JSON persistence: atomic writes, debounced, survives corrupt files
    index.ts       window, tray, taskbar progress, notifications, global shortcuts
    icon.ts        draws the tomato and encodes PNG (tray + app icon)
    updater.ts     electron-updater against GitHub Releases
  preload/         contextBridge: a typed API of exactly five functions
  renderer/        React views: Timer, Plan, Stats, Settings, Compact
tests/             bun tests for the pure logic and the controller
```

Design decisions:
- **The main process owns the timer.** The renderer only shows snapshots and sends actions. The timer keeps running with the window hidden, and the tray, taskbar and notifications all read from one source.
- **Deadlines are absolute timestamps,** not counted-down intervals. A late tick or a sleeping laptop never makes the timer drift: on the next tick it just catches up.
- **Timer and schedule logic are pure functions** that take `now` as an argument, so they're deterministic and unit-tested without Electron.
- **Everything from the renderer is untrusted.** Actions are validated and clamped in main. The window uses `sandbox`, `contextIsolation`, no `nodeIntegration`, and a strict CSP.

## Release

```bash
bun pm version patch       # bumps package.json + creates tag vX.Y.Z
git push --follow-tags     # Release workflow: test, build Win + mac, upload to a draft release
```

Then publish the draft on GitHub. Installed copies update themselves.

Releases are published to [github.com/manuel-pedraza/pomodoro-electron/releases](https://github.com/manuel-pedraza/pomodoro-electron/releases), which is also the auto-update feed (`publish` in `electron-builder.yml`).

Optional before the first release: set the signing secrets `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD`, `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID`. Unsigned builds work, but Windows SmartScreen and macOS Gatekeeper will warn, and macOS auto-update requires a signed app.

Local packaging: `bun run dist:win` (on Windows), `bun run dist:mac` (on a Mac) or `bun run dist:linux`.
