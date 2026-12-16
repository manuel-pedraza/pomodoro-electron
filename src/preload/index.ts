import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type PhaseEndedEvent, type PomoApi, type Snapshot } from '../shared/types'

// The renderer gets this narrow, typed API and nothing else: no ipcRenderer, no Node.
function subscribe<T>(channel: string, cb: (v: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, v: T): void => cb(v)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: PomoApi = {
  info: () => ipcRenderer.invoke(IPC.info),
  getSnapshot: () => ipcRenderer.invoke(IPC.snapshot),
  dispatch: (action) => ipcRenderer.invoke(IPC.dispatch, action),
  onSnapshot: (cb) => subscribe<Snapshot>(IPC.snapshotChanged, cb),
  onPhaseEnded: (cb) => subscribe<PhaseEndedEvent>(IPC.phaseEnded, cb)
}

contextBridge.exposeInMainWorld('ripe', api)
