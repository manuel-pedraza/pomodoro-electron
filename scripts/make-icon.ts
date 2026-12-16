// Generates build/icon.png (1024x1024). electron-builder turns it into .ico (Windows) and .icns (macOS).
// Run: bun run icon
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tomatoPng } from '../src/main/icon'

const out = join(import.meta.dir, '..', 'build', 'icon.png')
mkdirSync(join(import.meta.dir, '..', 'build'), { recursive: true })
writeFileSync(out, tomatoPng(1024))
console.log(`wrote ${out}`)
