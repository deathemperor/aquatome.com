// IndexNow publishes a production sitemap diff across isolated GitHub deploy jobs.
import { execFileSync } from 'node:child_process'
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto'
import {
  appendFileSync, closeSync, createReadStream, createWriteStream, existsSync, lstatSync,
  mkdirSync, mkdtempSync, openSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

const SITE = 'https://aquatome.com'
const ENDPOINT = 'https://api.indexnow.org/indexnow'
const STATE_URL = SITE + '/api/internal/indexnow-state'
const BATCH_SIZE = 10_000
const MARKER = '/_indexnow-release.txt'
const MAGIC = Buffer.from('AQIN1\0', 'ascii')
const IV_BYTES = 12
const TAG_BYTES = 16
const MAX_MANIFEST_BYTES = 8 * 1024 * 1024
const MANIFEST_PURPOSE = 'indexnow-manifest-v1'
const BUNDLE_PURPOSE = 'indexnow-bundle-v1'

function checkedKey(key) {
  if (typeof key !== 'string' || !/^[a-z0-9-]{8,128}$/i.test(key)) throw new Error('Invalid IndexNow key')
  return key
}

function checkedHandoffKey(secret) {
  if (typeof secret !== 'string' || secret.length < 32 || /\s/.test(secret)) {
    throw new Error('Invalid IndexNow handoff key')
  }
  return secret
}

const validRelease = release => typeof release === 'string' && /^[0-9]+-[0-9]+$/.test(release)
const validCommit = commit => typeof commit === 'string' && /^[0-9a-f]{40}$/.test(commit)
const validSha256 = digest => typeof digest === 'string' && /^[0-9a-f]{64}$/.test(digest)

function sameRunAtOrBefore(earlier, later) {
  if (!validRelease(earlier) || !validRelease(later)) return false
  const [eRun, eAttempt] = earlier.split('-')
  const [lRun, lAttempt] = later.split('-')
  const eNum = Number(eAttempt)
  const lNum = Number(lAttempt)
  return eRun === lRun && Number.isSafeInteger(eNum) && Number.isSafeInteger(lNum) && eNum >= 1 && eNum <= lNum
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

function deriveHandoffKey(secret, release, commit, purpose) {
  if (!validRelease(release) || !validCommit(commit)) throw new Error('Invalid IndexNow handoff identity')
  if (purpose !== MANIFEST_PURPOSE && purpose !== BUNDLE_PURPOSE) throw new Error('Invalid IndexNow handoff purpose')
  return Buffer.from(hkdfSync(
    'sha256',
    Buffer.from(checkedHandoffKey(secret), 'utf8'),
    Buffer.from(`${release}:${commit}`, 'utf8'),
    Buffer.from(purpose, 'utf8'),
    32,
  ))
}

function handoffAad(purpose, release, commit, bundleSha256) {
  if (!validSha256(bundleSha256)) throw new Error('Invalid IndexNow bundle digest')
  return Buffer.from(`${purpose}\0${release}\0${commit}\0${bundleSha256}`, 'utf8')
}

export async function sha256File(path) {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), async function * (source) {
    for await (const chunk of source) hash.update(chunk)
  })
  return hash.digest('hex')
}

function sealBuffer(plaintext, { release, commit, bundleSha256, handoffKey, purpose }) {
  const key = deriveHandoffKey(handoffKey, release, commit, purpose)
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(handoffAad(purpose, release, commit, bundleSha256))
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()])
  return Buffer.concat([MAGIC, iv, ciphertext, cipher.getAuthTag()])
}

function unsealBuffer(sealed, { release, commit, bundleSha256, handoffKey, purpose }) {
  const minBytes = MAGIC.length + IV_BYTES + TAG_BYTES
  if (!Buffer.isBuffer(sealed) || sealed.length < minBytes || !sealed.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error('Invalid IndexNow handoff envelope')
  }
  const key = deriveHandoffKey(handoffKey, release, commit, purpose)
  const iv = sealed.subarray(MAGIC.length, MAGIC.length + IV_BYTES)
  const tag = sealed.subarray(sealed.length - TAG_BYTES)
  const ciphertext = sealed.subarray(MAGIC.length + IV_BYTES, sealed.length - TAG_BYTES)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAAD(handoffAad(purpose, release, commit, bundleSha256))
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()])
}

export async function sealHandoffFile(inputPath, outputPath, { release, commit, bundleSha256, handoffKey, purpose }) {
  const key = deriveHandoffKey(handoffKey, release, commit, purpose)
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(handoffAad(purpose, release, commit, bundleSha256))
  const out = createWriteStream(outputPath, { mode: 0o600 })
  out.write(MAGIC)
  out.write(iv)
  await pipeline(createReadStream(inputPath), cipher, out, { end: false })
  await new Promise((resolveDone, rejectDone) => {
    out.once('error', rejectDone)
    out.end(cipher.getAuthTag(), resolveDone)
  })
}

async function unsealHandoffFile(inputPath, outputPath, { release, commit, bundleSha256, handoffKey, purpose }) {
  const minBytes = MAGIC.length + IV_BYTES + TAG_BYTES
  const { size } = statSync(inputPath)
  if (size < minBytes) throw new Error('Invalid IndexNow handoff envelope')
  const header = Buffer.alloc(MAGIC.length + IV_BYTES)
  const tag = Buffer.alloc(TAG_BYTES)
  const fd = openSync(inputPath, 'r')
  try {
    if (readSync(fd, header, 0, header.length, 0) !== header.length) throw new Error('Invalid IndexNow handoff envelope')
    if (readSync(fd, tag, 0, tag.length, size - TAG_BYTES) !== TAG_BYTES) throw new Error('Invalid IndexNow handoff envelope')
  } finally {
    closeSync(fd)
  }
  if (!header.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Invalid IndexNow handoff envelope')
  const key = deriveHandoffKey(handoffKey, release, commit, purpose)
  const iv = header.subarray(MAGIC.length)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAAD(handoffAad(purpose, release, commit, bundleSha256))
  decipher.setAuthTag(tag)
  const plainHash = createHash('sha256')
  const tap = new Transform({
    transform(chunk, _enc, cb) {
      plainHash.update(chunk)
      cb(null, chunk)
    },
  })
  const ciphertextEnd = size - TAG_BYTES - 1
  const out = createWriteStream(outputPath, { mode: 0o600 })
  try {
    if (ciphertextEnd >= header.length) {
      await pipeline(createReadStream(inputPath, { start: header.length, end: ciphertextEnd }), decipher, tap, out)
    } else {
      const empty = decipher.final()
      plainHash.update(empty)
      out.end(empty)
      await new Promise((resolveDone, rejectDone) => {
        out.once('error', rejectDone)
        out.once('finish', resolveDone)
      })
    }
  } catch (error) {
    rmSync(outputPath, { force: true })
    throw error
  }
  const actualSha = plainHash.digest('hex')
  if (actualSha !== bundleSha256) {
    rmSync(outputPath, { force: true })
    throw new Error('IndexNow bundle plaintext digest mismatch')
  }
}

function checkTarEntries(tarPath) {
  const names = execFileSync('tar', ['-tzf', tarPath], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\n').filter(Boolean)
  const listing = execFileSync('tar', ['-tvzf', tarPath], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\n').filter(Boolean)
  if (!names.length || names.length !== listing.length) {
    throw new Error('Unexpected archive entry count in IndexNow bundle')
  }
  for (let i = 0; i < names.length; i++) {
    const mode = listing[i][0]
    if (mode !== '-' && mode !== 'd') throw new Error('Unexpected archive entry type in IndexNow bundle')
    const raw = names[i]
    if (raw.startsWith('/') || raw.includes('\0') || raw.includes('\\')) {
      throw new Error('Unexpected archive entry path in IndexNow bundle')
    }
    const normalized = raw.replace(/^\.\//, '').replace(/\/+$/, '')
    const parts = normalized.split('/')
    if (parts.includes('..') || parts.includes('.')) {
      throw new Error('Unexpected archive entry path in IndexNow bundle')
    }
    if (normalized !== 'dist' && !normalized.startsWith('dist/') && normalized !== '.hidden.json') {
      throw new Error('Unexpected archive entry path in IndexNow bundle')
    }
  }
}

/** Seal the checked dist directory and its exact manifest for handoff to isolated stage and upload jobs. */
export async function packIndexNowHandoff({ siteDir, outDir, release, commit, handoffKey }) {
  if (!validRelease(release) || !validCommit(commit)) throw new Error('Invalid IndexNow deploy identity')
  const siteRoot = resolve(siteDir)
  const distDir = join(siteRoot, 'dist')
  const pages = readIndexNowManifest(distDir)
  const entries = ['dist']
  const hiddenPath = join(siteRoot, '.hidden.json')
  if (existsSync(hiddenPath)) {
    if (!lstatSync(hiddenPath).isFile()) throw new Error('Unexpected .hidden.json entry type')
    entries.push('.hidden.json')
  }
  mkdirSync(outDir, { recursive: true, mode: 0o700 })
  const scratch = mkdtempSync(join(tmpdir(), 'aquatome-pack-'))
  try {
    const tarPath = join(scratch, 'bundle.tar.gz')
    execFileSync('tar', ['-czf', tarPath, '-C', siteRoot, ...entries], {
      env: { ...process.env, COPYFILE_DISABLE: '1' },
    })
    checkTarEntries(tarPath)
    const bundleSha256 = await sha256File(tarPath)
    const bundleEncPath = join(outDir, 'bundle.enc')
    await sealHandoffFile(tarPath, bundleEncPath, {
      release, commit, bundleSha256, handoffKey, purpose: BUNDLE_PURPOSE,
    })
    const bundleEncSha256 = await sha256File(bundleEncPath)
    const manifestBytes = Buffer.from(JSON.stringify({ version: 1, release, commit, bundleSha256, pages }), 'utf8')
    if (manifestBytes.byteLength > MAX_MANIFEST_BYTES) throw new Error('IndexNow manifest exceeds size limit')
    const manifestEnc = sealBuffer(manifestBytes, {
      release, commit, bundleSha256, handoffKey, purpose: MANIFEST_PURPOSE,
    })
    const manifestEncPath = join(outDir, 'manifest.enc')
    writeFileSync(manifestEncPath, manifestEnc, { mode: 0o600 })
    const manifestSha256 = createHash('sha256').update(manifestEnc).digest('hex')
    return { release, manifestSha256, bundleSha256, bundleEncSha256, pageCount: Object.keys(pages).length }
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

/** Verify and decrypt the sealed manifest handoff inside the isolated staging job. */
export function readSealedIndexNowManifest({
  manifestEncPath, handoffRelease, commit, handoffKey, expectedManifestSha256, expectedBundleSha256,
}) {
  if (!validRelease(handoffRelease) || !validCommit(commit)) throw new Error('Invalid IndexNow handoff identity')
  if (!validSha256(expectedManifestSha256) || !validSha256(expectedBundleSha256)) {
    throw new Error('Invalid IndexNow handoff digest')
  }
  const { size } = statSync(manifestEncPath)
  if (size > MAX_MANIFEST_BYTES + MAGIC.length + IV_BYTES + TAG_BYTES) {
    throw new Error('IndexNow sealed manifest exceeds size limit')
  }
  const raw = readFileSync(manifestEncPath)
  const actualSha = createHash('sha256').update(raw).digest('hex')
  if (actualSha !== expectedManifestSha256) throw new Error('IndexNow manifest ciphertext digest mismatch')
  const plain = unsealBuffer(raw, {
    release: handoffRelease, commit, bundleSha256: expectedBundleSha256, handoffKey, purpose: MANIFEST_PURPOSE,
  })
  const manifest = JSON.parse(plain.toString('utf8'))
  if (
    manifest?.version !== 1
    || manifest.release !== handoffRelease
    || manifest.commit !== commit
    || manifest.bundleSha256 !== expectedBundleSha256
  ) {
    throw new Error('IndexNow manifest identity mismatch')
  }
  checkedPages(manifest.pages)
  return manifest
}

/** Verify, decrypt and unpack the exact staged build, then write the live key and release marker. */
export async function unpackIndexNowBundle({
  bundleEncPath, siteDir, handoffRelease, stagedRelease, commit, handoffKey, key,
  expectedBundleSha256, expectedBundleEncSha256,
}) {
  checkedKey(key)
  if (!sameRunAtOrBefore(handoffRelease, stagedRelease) || !validCommit(commit)) {
    throw new Error('Invalid IndexNow release identity')
  }
  if (!validSha256(expectedBundleSha256) || !validSha256(expectedBundleEncSha256)) {
    throw new Error('Invalid IndexNow bundle digest')
  }
  const actualEncSha = await sha256File(bundleEncPath)
  if (actualEncSha !== expectedBundleEncSha256) throw new Error('IndexNow bundle ciphertext digest mismatch')
  const siteRoot = resolve(siteDir)
  const scratch = mkdtempSync(join(tmpdir(), 'aquatome-unpack-'))
  const stagedExtract = mkdtempSync(join(siteRoot, '.indexnow-unpack-'))
  try {
    const tarPath = join(scratch, 'bundle.tar.gz')
    await unsealHandoffFile(bundleEncPath, tarPath, {
      release: handoffRelease, commit, bundleSha256: expectedBundleSha256, handoffKey, purpose: BUNDLE_PURPOSE,
    })
    checkTarEntries(tarPath)
    execFileSync('tar', ['-xzf', tarPath, '-C', stagedExtract, '--no-same-owner'])
    const extractedDist = join(stagedExtract, 'dist')
    if (!existsSync(join(extractedDist, 'sitemap.xml'))) throw new Error('Unpacked IndexNow bundle lacks sitemap.xml')
    prepareIndexNowKey(extractedDist, key)
    writeFileSync(join(extractedDist, MARKER), stagedRelease + '\n')
    rmSync(join(siteRoot, 'dist'), { recursive: true, force: true })
    renameSync(extractedDist, join(siteRoot, 'dist'))
    const extractedHidden = join(stagedExtract, '.hidden.json')
    rmSync(join(siteRoot, '.hidden.json'), { force: true })
    if (existsSync(extractedHidden)) renameSync(extractedHidden, join(siteRoot, '.hidden.json'))
  } finally {
    rmSync(scratch, { recursive: true, force: true })
    rmSync(stagedExtract, { recursive: true, force: true })
  }
}

async function checkedLive(url, expected, message, fetcher) {
  let response
  try {
    response = await fetcher(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15_000) })
  } catch {
    throw new Error(message)
  }
  if (!response.ok || !expected(await response.text())) throw new Error(message)
}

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
    if (!validRelease(entry?.release) || !validCommit(entry.commit)) throw new Error('Invalid IndexNow release snapshot')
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
  if (!validRelease(release) || !validCommit(commit)) throw new Error('Invalid IndexNow deploy identity')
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

export async function githubDeployToken(requestUrl, credential, fetcher = fetch) {
  if (!requestUrl || !credential) throw new Error('IndexNow needs the GitHub deploy job identity')
  const url = new URL(requestUrl)
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.actions.githubusercontent.com') || url.port || url.username || url.password) {
    throw new Error('Unexpected GitHub Actions OIDC host')
  }
  url.searchParams.set('audience', STATE_URL)
  let response
  try {
    response = await fetcher(url, {
      headers: { authorization: `Bearer ${credential}` }, redirect: 'error', signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new Error('Cannot get the IndexNow deploy identity')
  }
  if (!response.ok) throw new Error(`Cannot get the IndexNow deploy identity (HTTP ${response.status})`)
  const { value } = await response.json()
  if (typeof value !== 'string' || !value) throw new Error('Missing IndexNow deploy identity')
  return value
}

export function workerIndexNowState(token, fetcher = fetch) {
  const request = (method, body) => fetcher(STATE_URL, {
    method, body, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15_000),
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
  })
  return {
    async read() {
      const response = await request('GET')
      if (response.status === 204) return undefined
      if (!response.ok) throw new Error(`Cannot read the IndexNow outbox (HTTP ${response.status})`)
      return response.json()
    },
    async write(value) {
      const response = await request('PUT', JSON.stringify(value))
      if (!response.ok) throw new Error(`Cannot save the IndexNow outbox (HTTP ${response.status})`)
    },
  }
}

function writeGithubOutputs(outputPath, entries) {
  if (!outputPath) return
  const lines = []
  for (const [k, v] of Object.entries(entries)) {
    if (!/^[a-z0-9_]+$/.test(k) || typeof v !== 'string' || !/^[a-f0-9-]+$/.test(v)) {
      throw new Error('Invalid GitHub Actions output value')
    }
    lines.push(`${k}=${v}\n`)
  }
  appendFileSync(outputPath, lines.join(''))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , command, firstArg, secondArg] = process.argv
  const {
    INDEXNOW_KEY: key,
    INDEXNOW_HANDOFF_KEY: handoffKey,
    INDEXNOW_HANDOFF_RELEASE: handoffRelease,
    INDEXNOW_STAGED_RELEASE: stagedRelease,
    INDEXNOW_EXPECTED_MANIFEST_SHA256: expectedManifestSha256,
    INDEXNOW_EXPECTED_BUNDLE_SHA256: expectedBundleSha256,
    INDEXNOW_EXPECTED_BUNDLE_ENC_SHA256: expectedBundleEncSha256,
    ACTIONS_ID_TOKEN_REQUEST_URL: tokenUrl,
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: credential,
    GITHUB_SHA: commit,
    GITHUB_RUN_ID: run,
    GITHUB_RUN_ATTEMPT: attempt,
    GITHUB_OUTPUT: outputPath,
  } = process.env
  const currentRelease = `${run}-${attempt}`
  try {
    if (command === 'pack') {
      const packed = await packIndexNowHandoff({
        siteDir: firstArg, outDir: secondArg, release: currentRelease, commit, handoffKey,
      })
      writeGithubOutputs(outputPath, {
        release: packed.release,
        manifest_sha256: packed.manifestSha256,
        bundle_sha256: packed.bundleSha256,
        bundle_enc_sha256: packed.bundleEncSha256,
      })
      console.log(`IndexNow handoff sealed (${packed.pageCount} pages)`)
    } else if (command === 'stage') {
      if (!sameRunAtOrBefore(handoffRelease, currentRelease)) throw new Error('IndexNow handoff release mismatch')
      const manifest = readSealedIndexNowManifest({
        manifestEncPath: firstArg, handoffRelease, commit, handoffKey, expectedManifestSha256, expectedBundleSha256,
      })
      const state = workerIndexNowState(await githubDeployToken(tokenUrl, credential))
      await stageIndexNow({ release: currentRelease, commit, pages: manifest.pages, state })
      writeGithubOutputs(outputPath, {
        staged_release: currentRelease,
        bundle_sha256: manifest.bundleSha256,
      })
      console.log(`IndexNow release ${currentRelease} staged (${Object.keys(manifest.pages).length} pages)`)
    } else if (command === 'unpack') {
      if (!sameRunAtOrBefore(stagedRelease, currentRelease)) throw new Error('IndexNow staged release mismatch')
      await unpackIndexNowBundle({
        bundleEncPath: firstArg, siteDir: secondArg, handoffRelease, stagedRelease, commit, handoffKey, key,
        expectedBundleSha256, expectedBundleEncSha256,
      })
      console.log(`IndexNow release ${stagedRelease} unpacked`)
    } else if (command === 'notify') {
      if (!sameRunAtOrBefore(stagedRelease, currentRelease)) throw new Error('IndexNow staged release mismatch')
      const state = workerIndexNowState(await githubDeployToken(tokenUrl, credential))
      const result = await notifyIndexNow({ release: stagedRelease, key, state })
      console.log(result.baseline ? 'IndexNow baseline saved' : `IndexNow accepted ${result.submitted} changed URLs`)
    } else {
      throw new Error('Usage: indexnow.mjs pack SITE_DIR OUT_DIR | stage MANIFEST_ENC | unpack BUNDLE_ENC SITE_DIR | notify')
    }
  } catch (error) {
    console.error(`::warning::${error.message}`)
    process.exitCode = 1
  }
}
