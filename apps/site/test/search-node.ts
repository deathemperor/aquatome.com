import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { vi } from 'vitest'

export type Hit = { id: string; data: () => Promise<Record<string, unknown> & { url: string }> }
export type Search = { options(o: object): Promise<void>; preload(q: string): Promise<void>; search(q: string): Promise<{ results: Hit[] }> }

/** The search files in a folder (scripts/search-index.ts), run here as a browser runs them on a page in `lang`. */
export async function openSearch(dir: string, lang: string): Promise<Search> {
  vi.stubGlobal('window', {})
  vi.stubGlobal('document', { currentScript: null, querySelector: () => ({ getAttribute: () => lang }) })
  vi.stubGlobal('fetch', async (u: string | URL) => {
    const at = String(u).replace(/\?.*$/, '')
    return new Response(readFileSync(at.startsWith('file:') ? fileURLToPath(at) : at))
  })
  const { createInstance } = await import(/* @vite-ignore */ pathToFileURL(`${dir}/pagefind.js`).href) as { createInstance: (o: object) => Search }
  return createInstance({ basePath: `${dir}/`, baseUrl: '/' })
}
