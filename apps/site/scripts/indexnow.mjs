// IndexNow publishes a production sitemap diff after the serialized GitHub deploy.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AwsClient } from 'aws4fetch'

const SITE = 'https://aquatome.com'
const ENDPOINT = 'https://api.indexnow.org/indexnow'
const BATCH_SIZE = 10_000
const STATE_OBJECT = 'search/indexnow-v1.json'
const MARKER = '/_indexnow-release.txt'

function checkedKey(key) {
  if (typeof key !== 'string' || !/^[a-z0-9-]{8,128}$/i.test(key)) throw new Error('Invalid IndexNow key')
  return key
}

export function prepareIndexNowKey(dist, key) {
  writeFileSync(join(dist, checkedKey(key) + '.txt'), key + '\n')
}

function canonical(value, origin = SITE) {
  const url = new URL(value)
  if (url.origin !== origin || url.href !== value || url.username || url.password || url.search || url.hash) {
    throw new Error('IndexNow expected a canonical AquaTome URL')
  }
  return url.pathname
}

const locs = xml => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url)

/** The same published pages the production sitemap offers, keyed by their text and schema. */
export function readIndexNowManifest(dist, origin = SITE) {
  const root = resolve(dist)
  const index = readFileSync(join(root, 'sitemap.xml'), 'utf8')
  if (!/<sitemapindex\b/.test(index)) throw new Error('IndexNow expected a sitemap index')
  const urls = locs(index).flatMap(url => {
    const path = canonical(url, origin)
    if (!/^\/sitemap-[a-z-]+\.xml$/.test(path)) throw new Error('Unexpected IndexNow sitemap path')
    const xml = readFileSync(join(root, path), 'utf8')
    if (!/<urlset\b/.test(xml)) throw new Error('IndexNow expected a sitemap URL set')
    return locs(xml)
  })
  const pages = {}
  for (const url of urls) {
    const path = canonical(url, origin)
    const dir = resolve(root, decodeURIComponent(path.slice(1)))
    if (!path.endsWith('/') || (dir !== root && !dir.startsWith(root + sep))) throw new Error('Unexpected IndexNow page path')
    const md = readFileSync(join(dir, 'index.md'))
    const html = readFileSync(join(dir, 'index.html'), 'utf8')
    const schema = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(([, text]) => text)
    const alternates = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)]
      .map(([, lang, href]) => [lang, href].join(' ')).sort()
    pages[url] = createHash('sha256').update(md).update('\0').update(JSON.stringify({ schema, alternates })).digest('hex')
  }
  return checkedPages(pages, origin)
}

function checkedPages(pages, origin = SITE) {
  if (!pages || typeof pages !== 'object' || Array.isArray(pages) || !Object.keys(pages).length) {
    throw new Error('IndexNow manifest has no canonical pages')
  }
  for (const [url, fingerprint] of Object.entries(pages)) {
    if (!canonical(url, origin).endsWith('/') || !/^[a-f0-9]{64}$/.test(fingerprint)) throw new Error('Invalid IndexNow fingerprint')
  }
  return pages
}

async function checkedLive(url, expected, message, fetcher) {
  const response = await fetcher(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15_000) })
  if (!response.ok || !expected(await response.text())) throw new Error(message)
}

const validRelease = release => typeof release === 'string' && /^[0-9]+-[0-9]+$/.test(release)

async function liveRelease(fetcher) {
  const response = await fetcher(SITE + MARKER + '?read=' + crypto.randomUUID(), {
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15_000),
  })
  if (response.status === 404) return undefined
  if (!response.ok) throw new Error(`Cannot read the live IndexNow release (HTTP ${response.status})`)
  const release = (await response.text()).trim()
  if (!validRelease(release)) throw new Error('Invalid live IndexNow release marker')
  return release
}

function reconcile(current, live) {
  const outbox = current === undefined ? { version: 1, pending: [] } : current
  if (outbox?.version !== 1 || !Array.isArray(outbox.pending)) throw new Error('Invalid IndexNow outbox')
  for (const entry of [outbox.published, outbox.staged]) {
    if (entry === undefined) continue
    if (!validRelease(entry?.release) || !/^[0-9a-f]{40}$/.test(entry.commit)) throw new Error('Invalid IndexNow release snapshot')
    checkedPages(entry.pages)
  }
  for (const url of outbox.pending) if (!canonical(url).endsWith('/')) throw new Error('Invalid IndexNow pending URL')
  if (!live || live === outbox.published?.release) return outbox
  if (live !== outbox.staged?.release) throw new Error('Live IndexNow release has no saved manifest')
  const previous = outbox.published?.pages
  const pages = outbox.staged.pages
  const changed = previous ? [...new Set([...Object.keys(previous), ...Object.keys(pages)])]
    .filter(url => previous[url] !== pages[url]) : []
  return { version: 1, published: outbox.staged, pending: [...new Set([...outbox.pending, ...changed])].sort() }
}

/** Preserve the exact manifest before upload. The live marker can confirm it even if the runner stops afterwards. */
export async function stageIndexNow({ release, commit, pages, state, fetcher = fetch }) {
  if (!validRelease(release) || !/^[0-9a-f]{40}$/.test(commit)) throw new Error('Invalid IndexNow deploy identity')
  checkedPages(pages)
  const outbox = reconcile(await state.read(), await liveRelease(fetcher))
  if (release === outbox.published?.release) throw new Error('This IndexNow release has already published')
  await state.write({ ...outbox, staged: { release, commit, pages } })
}

/** Advance only to the proven live deploy. Keep unaccepted URLs queued for the next successful deploy. */
export async function notifyIndexNow({ release, key, state, fetcher = fetch }) {
  checkedKey(key)
  const live = await liveRelease(fetcher)
  if (!validRelease(release) || release !== live) throw new Error('Live IndexNow release marker differs from the deploy')
  const previous = await state.read()
  const outbox = reconcile(previous, live)
  let pending = outbox.pending
  await state.write(outbox)

  if (!pending.length) return { baseline: !previous?.published, submitted: 0 }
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
    await state.write({ ...outbox, pending })
  }
  return { baseline: false, submitted }
}

export function r2IndexNowState(account, bucket, { accessKeyId, secretAccessKey }, fetcher = fetch) {
  if (!/^[0-9a-f]{32}$/i.test(account ?? '') || !/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/.test(bucket ?? '') || !accessKeyId || !secretAccessKey) {
    throw new Error('IndexNow needs the Cloudflare account, private R2 bucket and S3 credentials')
  }
  const client = new AwsClient({ accessKeyId, secretAccessKey, service: 's3', region: 'auto' })
  const url = `https://${account}.r2.cloudflarestorage.com/${bucket}/${STATE_OBJECT}`
  const request = async (method, body) => {
    const signed = await client.sign(url, {
      method, body, redirect: 'error', signal: AbortSignal.timeout(15_000),
      headers: {
        'content-type': 'application/json',
        'x-amz-content-sha256': createHash('sha256').update(body ?? '').digest('hex'),
      },
    })
    return fetcher(signed)
  }
  return {
    async read() {
      const response = await request('GET')
      if (response.status === 404 && /<Code>NoSuchKey<\/Code>/.test(await response.text())) return undefined
      if (!response.ok) throw new Error(`Cannot read the IndexNow outbox (HTTP ${response.status})`)
      return response.json()
    },
    async write(value) {
      const response = await request('PUT', JSON.stringify(value))
      if (!response.ok) throw new Error(`Cannot save the IndexNow outbox (HTTP ${response.status})`)
    },
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , command, dist] = process.argv
  const {
    INDEXNOW_KEY: key, INDEXNOW_STATE_BUCKET: bucket,
    INDEXNOW_STATE_ACCESS_KEY_ID: accessKeyId, INDEXNOW_STATE_SECRET_ACCESS_KEY: secretAccessKey,
    CF_ACCOUNT_ID: account, GITHUB_SHA: commit, GITHUB_RUN_ID: run, GITHUB_RUN_ATTEMPT: attempt,
  } = process.env
  const release = run + '-' + attempt
  try {
    const state = r2IndexNowState(account, bucket, { accessKeyId, secretAccessKey })
    if (command === 'stage') {
      prepareIndexNowKey(dist, key)
      await stageIndexNow({ release, commit, pages: readIndexNowManifest(dist), state })
      writeFileSync(join(dist, MARKER), release + '\n')
    } else if (command === 'notify') {
      const result = await notifyIndexNow({ release, key, state })
      console.log(result.baseline ? 'IndexNow baseline saved' : `IndexNow accepted ${result.submitted} changed URLs`)
    } else {
      throw new Error('Usage: indexnow.mjs stage DIST | notify')
    }
  } catch (error) {
    console.error(`::warning::${error.message}`)
    process.exitCode = 1
  }
}
