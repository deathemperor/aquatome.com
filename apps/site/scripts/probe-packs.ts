// The probe's three packs (worker/probe.ts, worker/probe-pack.ts): the build's range maps end to end, in name order, as
// many as fit each size, under dist/_ab/probe-packs/, which the Worker answers first, so nobody but the Worker reads them.
// Three files more in the build's count.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PACK_BYTES, PACK_DIR, packOf } from '../worker/probe-pack.ts'

const dist = resolve(process.env.OUT_DIR ?? fileURLToPath(new URL('../dist', import.meta.url)))
const maps = join(dist, 'app/range')
const names = existsSync(maps) ? readdirSync(maps).filter(f => f.endsWith('.png')).sort() : []
mkdirSync(join(dist, PACK_DIR), { recursive: true })
for (const [name, most] of Object.entries(PACK_BYTES)) {
  const files: [string, Uint8Array][] = []
  let size = 0
  for (const f of names) {
    const b = readFileSync(join(maps, f))
    if (size + b.length > most) break
    files.push([`/app/range/${f}`, b])
    size += b.length
  }
  const pack = packOf(files)
  writeFileSync(join(dist, PACK_DIR, `${name}.pack`), pack)
  console.log(`probe pack ${name}: ${files.length} range maps, ${pack.length} bytes`)
}
