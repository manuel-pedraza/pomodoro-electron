import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  powerMonitor,
  screen,
  shell,
  Tray,
  type NativeImage
} from 'electron'
import { join } from 'node:path'
import { remaining } from '../shared/pomodoro'
import { IPC, type AppInfo, type Phase, type PhaseEndedEvent, type ShortcutName, type Snapshot } from '../shared/types'
import { Controller } from './controller'
import { tomatoPng } from './icon'
import { createSaver, loadData } from './store'
import { initAutoUpdates } from './updater'

const isMac = process.platform === 'darwin'

// Global shortcuts fire even when another app has focus. Avoid combos that editors and
// browsers already use (Ctrl+Shift+P is VS Code's command palette, etc.).
const SHORTCUTS: Record<ShortcutName, string> = {
  toggleTimer: 'CommandOrControl+Alt+P',
  skip: 'CommandOrControl+Alt+S',
  toggleWindow: 'CommandOrControl+Alt+O'
}

const PHASE_LABEL: Record<Phase, string> = { focus: 'Focus', shortBreak: 'Short break', longBreak: 'Long break' }

const NORMAL_SIZE = { width: 380, height: 600 }
const COMPACT_SIZE = { width: 300, height: 76 }

let win: BrowserWindow | null = null
let tray: Tray | null = null
let controller: Controller
let quitting = false

const dataFile = (): string => join(app.getPath('userData'), 'ripe-data.json')

// ---------------------------------------------------------------- window

function createWindow(s: Snapshot): BrowserWindow {
  const { workArea } = screen.getPrimaryDisplay()
  const w = new BrowserWindow({
    ...NORMAL_SIZE,
    minWidth: 340,
    minHeight: 500,
    x: workArea.x + workArea.width - NORMAL_SIZE.width - 24,
    y: workArea.y + 24,
    frame: false,
    backgroundColor: '#15171c',
    alwaysOnTop: s.settings.alwaysOnTop,
    fullscreenable: false,
    maximizable: false,
    show: false,
    title: 'Ripe',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      // Keep the renderer awake while hidden so the end-of-phase chime still plays.
      backgroundThrottling: false
    }
  })

  if (s.settings.alwaysOnTop) w.setAlwaysOnTop(true, 'floating')
  w.once('ready-to-show', () => w.show())

  w.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  // Closing the window hides it; the timer lives on in the tray. Quit from the tray or the app.
  w.on('close', (e) => {
    if (!quitting) {
      e.preventDefault()
      w.hide()
    }
  })
  w.on('closed', () => {
    win = null
  })

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    void w.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void w.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return w
}

function showWindow(): void {
  if (!win) win = createWindow(controller.snapshot())
  else if (!win.isVisible()) win.showInactive() // don't steal focus from what you're working in
}

function toggleWindow(): void {
  if (win?.isVisible()) win.hide()
  else showWindow()
}

function setCompact(on: boolean): void {
  if (!win || controller.compact === on) return
  controller.compact = on
  const size = on ? COMPACT_SIZE : NORMAL_SIZE
  // Order matters: some platforms (Linux) ignore setSize on a non-resizable window.
  win.setResizable(true)
  win.setMinimumSize(on ? COMPACT_SIZE.width : 340, on ? COMPACT_SIZE.height : 500)
  win.setSize(size.width, size.height, true)
  win.setResizable(!on)
  controller.commit()
}

// ---------------------------------------------------------------- tray + taskbar

const trayIcons = new Map<string, NativeImage>()
function trayIcon(kind: 'idle' | 'focus' | 'break'): NativeImage {
  let img = trayIcons.get(kind)
  if (!img) {
    const body: [number, number, number, number] =
      kind === 'focus' ? [235, 82, 64, 255] : kind === 'break' ? [64, 196, 160, 255] : [150, 150, 150, 255]
    // 32px drawn at scale 2 = a crisp 16pt icon on both normal and HiDPI screens.
    img = nativeImage.createFromBuffer(tomatoPng(32, body), { scaleFactor: 2 })
    trayIcons.set(kind, img)
  }
  return img
}

function mmss(ms: number): string {
  const total = Math.ceil(ms / 1000)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

// Shows the global shortcut next to a tray item. Linux tray menus (libappindicator) have no
// accelerator group, so GTK logs "gtk_widget_add_accelerator: assertion failed" for each one: skip there.
const hint = (accel: string): { accelerator?: string } => (process.platform === 'linux' ? {} : { accelerator: accel })

function buildTrayMenu(s: Snapshot): Menu {
  const running = s.timer.status === 'running'
  return Menu.buildFromTemplate([
    { label: running ? 'Pause' : 'Start', ...hint(SHORTCUTS.toggleTimer), click: () => controller.dispatch({ type: 'timer/toggle' }) },
    { label: 'Skip', ...hint(SHORTCUTS.skip), click: () => controller.dispatch({ type: 'timer/skip' }) },
    { label: 'Reset', click: () => controller.dispatch({ type: 'timer/reset' }) },
    { type: 'separator' },
    { label: 'Show / Hide', ...hint(SHORTCUTS.toggleWindow), click: toggleWindow },
    { type: 'separator' },
    { label: 'Quit Ripe', click: () => app.quit() } // not role:'quit', which adds a Ctrl+Q accelerator
  ])
}

let lastMenuKey = ''
/** Runs every second: tray text, tooltip, taskbar/dock progress. */
function updateChrome(): void {
  const s = controller.snapshot()
  const t = s.timer
  const left = remaining(t, Date.now())
  const kind = t.status === 'idle' ? 'idle' : t.phase === 'focus' ? 'focus' : 'break'
  const label = `${PHASE_LABEL[t.phase]} · ${mmss(left)}${t.status === 'paused' ? ' (paused)' : ''}`

  if (tray) {
    tray.setImage(trayIcon(kind))
    tray.setToolTip(`Ripe — ${label}`)
    if (isMac) tray.setTitle(t.status === 'idle' ? '' : ` ${mmss(left)}`, { fontType: 'monospacedDigit' })
    const menuKey = t.status
    if (menuKey !== lastMenuKey) {
      tray.setContextMenu(buildTrayMenu(s))
      lastMenuKey = menuKey
    }
  }

  if (win) {
    // Windows: progress in the taskbar button (yellow when paused). macOS: progress under the dock icon.
    const frac = t.durationMs > 0 ? 1 - left / t.durationMs : 0
    if (t.status === 'idle') win.setProgressBar(-1)
    else win.setProgressBar(Math.min(Math.max(frac, 0), 1), { mode: t.status === 'paused' ? 'paused' : 'normal' })
  }
}

// ---------------------------------------------------------------- notifications

function notify(title: string, body: string): void {
  if (!Notification.isSupported()) return
  const n = new Notification({ title, body, silent: true }) // the renderer plays its own chime
  n.on('click', showWindow)
  n.show()
}

function onPhaseEnded(e: PhaseEndedEvent, s: Snapshot): void {
  win?.webContents.send(IPC.phaseEnded, e)
  const mins = Math.round(s.timer.durationMs / 60_000)
  if (e.finished === 'focus') {
    const task = s.tasks.find((t) => !t.completed)
    notify(
      'Focus session done 🍅',
      `${PHASE_LABEL[e.next]}: ${mins} min${e.autoStarted ? ' (started)' : ''}.${task ? ` Up next: ${task.title}` : ''}`
    )
  } else {
    notify('Break over', e.autoStarted ? `Focus started: ${mins} min.` : `Ready for ${mins} min of focus?`)
  }
}

// ---------------------------------------------------------------- app lifecycle

function registerIpc(): void {
  ipcMain.handle(IPC.info, (): AppInfo => ({ platform: process.platform, version: app.getVersion(), shortcuts: SHORTCUTS }))
  ipcMain.handle(IPC.snapshot, () => controller.snapshot())
  ipcMain.handle(IPC.dispatch, (_e, action: unknown) => {
    const type = (action as { type?: unknown } | null)?.type
    if (type === 'window/compact') return setCompact((action as { on?: unknown }).on === true)
    if (type === 'window/hide') return win?.hide()
    if (type === 'app/quit') return app.quit()
    controller.dispatch(action)
  })
}

function registerShortcuts(): void {
  const handlers: Record<ShortcutName, () => void> = {
    toggleTimer: () => controller.dispatch({ type: 'timer/toggle' }),
    skip: () => controller.dispatch({ type: 'timer/skip' }),
    toggleWindow
  }
  for (const name of Object.keys(SHORTCUTS) as ShortcutName[]) {
    if (!globalShortcut.register(SHORTCUTS[name], handlers[name])) {
      console.warn(`[ripe] shortcut ${SHORTCUTS[name]} is taken by another app`)
    }
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', showWindow)

  app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId('dev.ripe.app') // required for toast notifications
    if (isMac) app.dock?.hide() // live in the menu bar like other timers; the window is still available

    const saver = createSaver(dataFile())
    let alwaysOnTop: boolean | null = null
    controller = new Controller(loadData(dataFile()), {
      save: saver.save,
      changed: (s) => {
        win?.webContents.send(IPC.snapshotChanged, s)
        if (win && s.settings.alwaysOnTop !== alwaysOnTop) {
          win.setAlwaysOnTop(s.settings.alwaysOnTop, 'floating')
        }
        alwaysOnTop = s.settings.alwaysOnTop
        updateChrome()
      },
      phaseEnded: onPhaseEnded,
      scheduledStart: () => notify('Your day starts now', 'First focus session started. Good luck!')
    })
    app.on('before-quit', () => {
      quitting = true
      saver.flush()
    })

    registerIpc()
    win = createWindow(controller.snapshot())
    tray = new Tray(trayIcon('idle'))
    tray.on('click', () => (isMac ? undefined : toggleWindow()))
    registerShortcuts()

    // One clock for everything. Deadlines are absolute timestamps, so a late tick
    // (or the machine sleeping) never makes the timer drift: it just catches up.
    setInterval(() => {
      controller.tick()
      updateChrome()
    }, 1000)
    powerMonitor.on('resume', () => controller.tick())
    updateChrome()

    initAutoUpdates()
    app.on('activate', showWindow)
  })

  app.on('will-quit', () => globalShortcut.unregisterAll())
  // Keep running in the tray when the window is closed.
  app.on('window-all-closed', () => undefined)
}
