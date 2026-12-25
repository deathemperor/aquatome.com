// The probe's packs (worker/probe.ts): files end to end after a header, as a fold of the build's small files would serve
// them. The first 4 bytes are the header's length, big-endian; the header is JSON, each file's [offset, length] counted
// from the header's end. scripts/probe-packs.ts writes them at build time, from the build's range maps.

export type PackTable = Record<string, [offset: number, length: number]>

/** The three sizes the probe reads, by name: the range maps' bytes at most, today's plan's largest pack and two smaller. */
export const PACK_BYTES = { '0.5': 500_000, '1.5': 1_500_000, '5.1': 5_100_000 } as const
/** Where the build puts them: under /_ab/, which the Worker answers first, so only the Worker reads them (ASSETS). */
export const PACK_DIR = '/_ab/probe-packs/'

export function packOf(files: [name: string, bytes: Uint8Array][]): Uint8Array {
  const table: PackTable = {}
  let size = 0
  for (const [name, b] of files) {
    table[name] = [size, b.length]
    size += b.length
  }
  const head = new TextEncoder().encode(JSON.stringify(table))
  const out = new Uint8Array(4 + head.length + size)
  new DataView(out.buffer).setUint32(0, head.length)
  out.set(head, 4)
  let at = 4 + head.length
  for (const [, b] of files) {
    out.set(b, at)
    at += b.length
  }
  return out
}

/**
 * One file out of a pack's stream: the header from the first bytes, then only that file's bytes kept, and the stream
 * cancelled once they're in. `pick` gets the names in the pack's order. Undefined when it picks none or the pack is short.
 */
export async function readPacked(body: ReadableStream<Uint8Array>, pick: (names: string[]) => string | undefined): Promise<Uint8Array | undefined> {
  const reader = body.getReader()
  let head = new Uint8Array(0)
  let want: [start: number, length: number] | undefined
  let out = new Uint8Array(0)
  let pos = 0
  let got = 0
  try {
    for (;;) {
      if (want && got === want[1]) return out
      const { value, done } = await reader.read()
      if (done) return undefined
      let v = value
      if (!want) {
        const h = new Uint8Array(head.length + v.length)
        h.set(head)
        h.set(v, head.length)
        head = h
        if (head.length < 4) continue
        const hl = new DataView(head.buffer).getUint32(0)
        if (head.length < 4 + hl) continue
        const table = JSON.parse(new TextDecoder().decode(head.subarray(4, 4 + hl))) as PackTable
        const names = Object.keys(table).sort((a, b) => table[a]![0] - table[b]![0])
        const name = pick(names)
        const e = name === undefined ? undefined : table[name]
        if (!e) return undefined
        want = [4 + hl + e[0], e[1]]
        out = new Uint8Array(e[1])
        v = head
      }
      const s = Math.max(want[0], pos)
      const end = Math.min(want[0] + want[1], pos + v.length)
      if (end > s) {
        out.set(v.subarray(s - pos, end - pos), s - want[0])
        got += end - s
      }
      pos += v.length
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}
