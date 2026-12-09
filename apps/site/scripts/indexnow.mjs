// IndexNow publishes a production sitemap diff after the serialized GitHub deploy.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const SITE = 'https://aquatome.com'
const ENDPOINT = 'https://api.indexnow.org/indexnow'
const BATCH_SIZE = 10_000
const STATE_OBJECT = 'search/indexnow-v1.json'

function checkedKey(key) {
  if (typeof key !== 'string' || !/^[a-z0-9-]{8,128}$/i.test(key)) throw new Error('Invalid IndexNow key')
  return key
}

export function prepareIndexNowKey(dist, key) {
  writeFileSync(join(dist, checkedKey(key) + '.txt'), key + '\n')
}

function canonical(value) {
  const url = new URL(value)
  if (url.origin !== SITE || url.href !== value || url.username || url.password || url.search || url.hash) {
    throw new Error('IndexNow expected a canonical AquaTome URL')
  }
  return url.pathname
}

const locs = xml => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url)

/** The same published pages the production sitemap offers, keyed by their text and schema. */
export function readIndexNowManifest(dist) {
  const root = resolve(dist)
  const index = readFileSync(join(root, 'sitemap.xml'), 'utf8')
  if (!/<sitemapindex\b/.test(index)) throw new Error('IndexNow expected a sitemap index')
  const urls = locs(index).flatMap(url => {
    const path = canonical(url)
    if (!/^\/sitemap-[a-z-]+\.xml$/.test(path)) throw new Error('Unexpected IndexNow sitemap path')
    const xml = readFileSync(join(root, path), 'utf8')
    if (!/<urlset\b/.test(xml)) throw new Error('IndexNow expected a sitemap URL set')
    return locs(xml)
  })
  const pages = {}
  for (const url of urls) {
    const path = canonical(url)
    const dir = resolve(root, decodeURIComponent(path.slice(1)))
    if (!path.endsWith('/') || (dir !== root && !dir.startsWith(root + sep))) throw new Error('Unexpected IndexNow page path')
    const md = readFileSync(join(dir, 'index.md'))
    const html = readFileSync(join(dir, 'index.html'), 'utf8')
    const schema = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(([, text]) => text)
    pages[url] = createHash('sha256').update(md).update('\0').update(JSON.stringify(schema)).digest('hex')
  }
  return checkedPages(pages)
}

function checkedPages(pages) {
  if (!pages || typeof pages !== 'object' || Array.isArray(pages) || !Object.keys(pages).length) {
    throw new Error('IndexNow manifest has no canonical pages')
  }
  for (const [url, fingerprint] of Object.entries(pages)) {
    if (!canonical(url).endsWith('/') || !/^[a-f0-9]{64}$/.test(fingerprint)) throw new Error('Invalid IndexNow fingerprint')
  }
  return pages
}

async function checkedLive(url, expected, message, fetcher) {
  const response = await fetcher(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15_000) })
  if (!response.ok || !expected(await response.text())) throw new Error(message)
}

/** Keep the last deployed fingerprints and a durable outbox. A failed or interrupted submission stays pending. */
export async function notifyIndexNow({ commit, pages, key, state, fetcher = fetch }) {
  checkedKey(key)
  checkedPages(pages)
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('Invalid IndexNow deploy commit')
  const bar = SITE + '/_owner/bar.js?indexnow=' + commit
  await checkedLive(bar, body => body.includes(JSON.stringify(commit.slice(0, 9))), 'Live build marker differs from the deploy', fetcher)

  const previous = await state.read()
  if (previous !== undefined) {
    if (previous?.version !== 1 || !Array.isArray(previous.pending)) throw new Error('Invalid IndexNow outbox')
    checkedPages(previous.pages)
    for (const url of previous.pending) if (!canonical(url).endsWith('/')) throw new Error('Invalid IndexNow pending URL')
  }
  const changed = previous ? [...new Set([...Object.keys(previous.pages), ...Object.keys(pages)])]
    .filter(url => previous.pages[url] !== pages[url]) : []
  let pending = [...new Set([...(previous?.pending ?? []), ...changed])].sort()
  const deployed = { version: 1, commit, pages }
  await state.write({ ...deployed, pending })

  if (!pending.length) return { baseline: !previous, submitted: 0 }
  const keyLocation = SITE + '/' + key + '.txt'
  await checkedLive(keyLocation, body => body.trim() === key, 'Live IndexNow key file is absent or incorrect', fetcher)
  const submitted = pending.length
  while (pending.length) {
    const urlList = pending.slice(0, BATCH_SIZE)
    const response = await fetcher(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: new URL(SITE).hostname, key, keyLocation, urlList }),
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
    })
    if (response.status !== 200 && response.status !== 202) throw new Error(`IndexNow returned HTTP ${response.status}; URLs remain queued`)
    pending = pending.slice(urlList.length)
    await state.write({ ...deployed, pending })
  }
  return { baseline: false, submitted }
}

export function r2IndexNowState(account, bucket, token, fetcher = fetch) {
  if (!/^[0-9a-f]{32}$/i.test(account ?? '') || !/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/.test(bucket ?? '') || !token) {
    throw new Error('IndexNow needs the Cloudflare account, private R2 bucket and R2 token')
  }
  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/${bucket}/objects/${STATE_OBJECT}`
  const request = (method, body) => fetcher(url, {
    method, body, redirect: 'error', signal: AbortSignal.timeout(15_000),
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream' },
  })
  return {
    async read() {
      const response = await request('GET')
      if (response.status === 404) return undefined
      if (!response.ok) throw new Error(`Cannot read the IndexNow outbox (HTTP ${response.status})`)
      return response.json()
    },
    async write(value) {
      const response = await request('PUT', JSON.stringify(value))
      if (!response.ok || !(await response.json()).success) throw new Error(`Cannot save the IndexNow outbox (HTTP ${response.status})`)
    },
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , command, dist] = process.argv
  const {
    INDEXNOW_KEY: key, INDEXNOW_STATE_BUCKET: bucket, INDEXNOW_STATE_TOKEN: token,
    CF_ACCOUNT_ID: account, GITHUB_SHA: commit,
  } = process.env
  try {
    const state = r2IndexNowState(account, bucket, token)
    if (command === 'key') {
      prepareIndexNowKey(dist, key)
    } else if (command === 'notify') {
      const result = await notifyIndexNow({ commit, pages: readIndexNowManifest(dist), key, state })
      console.log(result.baseline ? 'IndexNow baseline saved' : `IndexNow accepted ${result.submitted} changed URLs`)
    } else {
      throw new Error('Usage: indexnow.mjs key|notify DIST')
    }
  } catch (error) {
    console.error(`::warning::${error.message}`)
    process.exitCode = 1
  }
}
