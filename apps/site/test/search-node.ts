import { readFileSync } from 'node:fs'
import { copyFile, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { vi } from 'vitest'

export type Hit = { id: string; data: () => Promise<Record<string, unknown> & { url: string }> }
export type Search = { options(o: object): Promise<void>; preload(q: string): Promise<void>; search(q: string | null, o?: object): Promise<{ results: Hit[] }> }

/**
 * The search files in a folder (scripts/search-index.ts), asked in `lang`: without the worker a browser runs them in
 * (e2e/search.spec.ts has that one). From a copy of their script each time, as one script keeps the first language's
 * engine for every language after it.
 */
export async function openSearch(dir: string, lang: string): Promise<Search> {
  vi.stubGlobal('window', {})
  vi.stubGlobal('document', { currentScript: null, querySelector: () => ({ getAttribute: () => lang }) })
  vi.stubGlobal('fetch', async (u: string | URL) => {
    const at = String(u).replace(/\?.*$/, '')
    return new Response(readFileSync(at.startsWith('file:') ? fileURLToPath(at) : at))
  })
  const script = join(await mkdtemp(join(tmpdir(), 'aq-search-script-')), 'pagefind.js')
  await copyFile(join(dir, 'pagefind.js'), script)
  const { createInstance } = await import(/* @vite-ignore */ pathToFileURL(script).href) as { createInstance: (o: object) => Search }
  return createInstance({ basePath: `${dir}/`, baseUrl: '/' })
}
