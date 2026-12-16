import { app } from 'electron'
import { autoUpdater } from 'electron-updater'

// Checks GitHub Releases (configured under `publish` in electron-builder.yml)
// for a newer version, downloads it in the background, and installs on quit.
export function initAutoUpdates(): void {
  if (!app.isPackaged) return // dev builds have no update feed

  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true

  autoUpdater.on('error', (err) => console.error('[cue] update error:', err))
  autoUpdater.on('update-available', (info) => console.log('[cue] update available:', info.version))
  autoUpdater.on('update-downloaded', (info) =>
    console.log('[cue] update downloaded, installs on quit:', info.version)
  )

  void autoUpdater.checkForUpdatesAndNotify().catch((err) => console.error('[cue] update check failed:', err))
  // Re-check every 4 hours for long-running sessions.
  setInterval(() => void autoUpdater.checkForUpdates().catch(() => undefined), 4 * 60 * 60 * 1000)
}
