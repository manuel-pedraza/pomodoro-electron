import type { PomoApi } from '../shared/types'

declare global {
  interface Window {
    ripe: PomoApi
  }
}

export {}
