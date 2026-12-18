import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const site = 'https://aquatome.com'
const key = 'fixture-indexnow-key'
const firstSha = '1'.repeat(40)
const nextSha = '2'.repeat(40)
const hash = char => char.repeat(64)

test('the automatic deploy runs IndexNow only after the successful production upload', () => {
  const workflow = readFileSync(new URL('../../../.github/workflows/deploy.yml', import.meta.url), 'utf8')
  const prepare = workflow.indexOf('node apps/site/scripts/indexnow.mjs stage')
  const upload = workflow.indexOf('scripts/deploy.sh upload')
  const notify = workflow.indexOf('node apps/site/scripts/indexnow.mjs notify')
  assert.ok(prepare >= 0 && prepare < upload && upload < notify)
  const stageStep = workflow.slice(workflow.lastIndexOf('      - name:', prepare), prepare)
  assert.match(stageStep, /github\.ref == 'refs\/heads\/main' && vars\.INDEXNOW_ENABLED == 'on'/)
  assert.doesNotMatch(stageStep, /continue-on-error: true/)
  const notifyStep = workflow.slice(workflow.lastIndexOf('      - name:', notify), notify)
  assert.match(notifyStep, /success\(\) && github\.ref == 'refs\/heads\/main' && vars\.INDEXNOW_ENABLED == 'on'/)
  assert.match(notifyStep, /continue-on-error: true/)
  for (const step of [stageStep, notifyStep]) {
    assert.match(step, /INDEXNOW_STATE_ACCESS_KEY_ID: \$\{\{ secrets\.INDEXNOW_STATE_ACCESS_KEY_ID \}\}/)
    assert.match(step, /INDEXNOW_STATE_SECRET_ACCESS_KEY: \$\{\{ secrets\.INDEXNOW_STATE_SECRET_ACCESS_KEY \}\}/)
  }
})

test('the build fingerprints only canonical sitemap pages and includes structured data', async t => {
  const { readIndexNowManifest, prepareIndexNowKey } = await import('./indexnow.mjs')
  const dir = mkdtempSync(join(tmpdir(), 'aquatome-indexnow-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const listed = ['ca/a', 'id/ikan/b']
  writeFileSync(join(dir, 'sitemap.xml'), `<sitemapindex><sitemap><loc>${site}/sitemap-fish.xml</loc></sitemap></sitemapindex>`)
  const sheet = join(dir, 'sitemap-fish.xml')
  writeFileSync(sheet, `<urlset>${listed.map(p => `<url><loc>${site}/${p}/</loc></url>`).join('')}</urlset>`)
  for (const p of [...listed, 'ca/private']) {
    mkdirSync(join(dir, p), { recursive: true })
    writeFileSync(join(dir, p, 'index.md'), `# ${p}\n`)
    writeFileSync(join(dir, p, 'index.html'), '<main>Published page</main>')
  }
  const before = readIndexNowManifest(dir)
  assert.deepEqual(Object.keys(before).sort(), listed.map(p => `${site}/${p}/`))
  writeFileSync(join(dir, 'ca/a/index.html'), '<main class="new">Published page</main>')
  assert.deepEqual(readIndexNowManifest(dir), before)
  const alternate = '<link rel="alternate" hreflang="id" href="https://aquatome.com/id/ikan/a/">'
  writeFileSync(join(dir, 'ca/a/index.html'), alternate + '<main>Published page</main>')
  assert.notEqual(readIndexNowManifest(dir)[`${site}/ca/a/`], before[`${site}/ca/a/`])
  writeFileSync(join(dir, 'ca/a/index.html'), '<script type="application/ld+json">{"@type":"Article"}</script>')
  assert.notEqual(readIndexNowManifest(dir)[`${site}/ca/a/`], before[`${site}/ca/a/`])
  writeFileSync(sheet, '<urlset><url><loc>https://example.org/</loc></url></urlset>')
  assert.throws(() => readIndexNowManifest(dir), /canonical AquaTome URL/)
  assert.throws(() => prepareIndexNowKey(dir, '../outside'), /Invalid IndexNow key/)
  prepareIndexNowKey(dir, key)
  assert.equal(readFileSync(join(dir, key + '.txt'), 'utf8'), key + '\n')
})

test('the next deploy recovers an interrupted upload that was live before it removes the page', async () => {
  const { stageIndexNow, notifyIndexNow } = await import('./indexnow.mjs')
  const same = site + '/ca/same/'
  const temporary = site + '/ca/temporary/'
  const failed = site + '/ca/never-published/'
  let saved
  let live
  const posts = []
  const state = {
    read: async () => saved,
    write: async value => { saved = structuredClone(value) },
  }
  const fetcher = async (url, options) => {
    if (new URL(url).pathname === '/_indexnow-release.txt') return new Response(live, { status: live ? 200 : 404 })
    if (String(url) === site + '/' + key + '.txt') return new Response(key)
    assert.equal(String(url), 'https://api.indexnow.org/indexnow')
    posts.push(JSON.parse(options.body).urlList)
    return new Response('', { status: 200 })
  }
  const stage = (release, commit, pages) => stageIndexNow({ release, commit, pages, state, fetcher })
  const send = release => notifyIndexNow({ release, key, state, fetcher })

  await stage('100-1', firstSha, { [same]: hash('a') })
  live = '100-1'
  await send(live)
  await stage('101-1', nextSha, { [same]: hash('a'), [temporary]: hash('b') })
  live = '101-1'
  // The upload reached production. The runner stopped before running the notification step.
  await stage('102-1', nextSha, { [same]: hash('a'), [failed]: hash('c') })
  assert.deepEqual(saved.pending, [temporary])
  // This upload did not publish. Its staged URL must never reach the search engine.
  await stage('102-2', nextSha, { [same]: hash('a') })
  live = '102-2'
  await send(live)
  assert.deepEqual(posts, [[temporary]])
  assert.deepEqual(saved.pending, [])
})

test('a refused notification leaves the deploy diff queued across later successful deploys', async () => {
  const { stageIndexNow, notifyIndexNow } = await import('./indexnow.mjs')
  const same = site + '/ca/same/'
  const edited = site + '/ca/edited/'
  const removed = site + '/ca/removed/'
  const added = site + '/id/ikan/added/'
  let saved
  let live
  let status = 429
  const posts = []
  const state = {
    read: async () => saved,
    write: async value => { saved = structuredClone(value) },
  }
  const fetcher = async (url, options) => {
    if (new URL(url).pathname === '/_indexnow-release.txt') return new Response(live, { status: live ? 200 : 404 })
    if (String(url) === site + '/' + key + '.txt') return new Response(key + '\n')
    assert.equal(String(url), 'https://api.indexnow.org/indexnow')
    assert.equal(options.method, 'POST')
    const payload = JSON.parse(options.body)
    assert.deepEqual(saved.pending, payload.urlList)
    posts.push(payload)
    return new Response('', { status })
  }
  let run = 0
  const deploy = async (commit, pages) => {
    const release = ++run + '-1'
    await stageIndexNow({ release, commit, pages, state, fetcher })
    live = release
    return notifyIndexNow({ release, key, state, fetcher })
  }
  await deploy(firstSha, { [same]: hash('a'), [edited]: hash('a'), [removed]: hash('a') })
  assert.equal(posts.length, 0, 'the first production deploy establishes the baseline')
  const next = { [same]: hash('a'), [edited]: hash('b'), [added]: hash('c') }
  await assert.rejects(deploy(nextSha, next), /IndexNow returned HTTP 429/)
  const pending = [edited, removed, added]
  assert.deepEqual(saved.pending, pending)
  assert.deepEqual(saved.published.pages, next)
  status = 202
  await deploy('3'.repeat(40), { [same]: hash('a'), [edited]: hash('b') })
  assert.deepEqual(posts, Array.from({ length: 2 }, () => ({
    host: 'aquatome.com', key, keyLocation: site + '/' + key + '.txt', urlList: pending,
  })))
  assert.deepEqual(saved.pending, [])
  await deploy('4'.repeat(40), { [same]: hash('a'), [edited]: hash('b') })
  assert.equal(posts.length, 2)
})

test('no notification is sent without the exact live build and its key', async () => {
  const { notifyIndexNow } = await import('./indexnow.mjs')
  const page = site + '/ca/one/'
  const saved = {
    version: 1, pending: [],
    published: { release: '1-1', commit: firstSha, pages: { [page]: hash('a') } },
    staged: { release: '2-1', commit: nextSha, pages: { [page]: hash('b') } },
  }
  let writes = 0
  const state = { read: async () => saved, write: async () => { writes++ } }
  const options = { release: '2-1', key, state }
  await assert.rejects(notifyIndexNow({ ...options, fetcher: async () => new Response('1-1') }), /Live IndexNow release marker/)
  assert.equal(writes, 0)
  const fetcher = async url => {
    if (new URL(url).pathname === '/_indexnow-release.txt') return new Response('2-1')
    assert.equal(String(url), site + '/' + key + '.txt')
    return new Response('wrong key')
  }
  await assert.rejects(notifyIndexNow({ ...options, fetcher }), /Live IndexNow key/)
  assert.equal(writes, 1, 'save the pending diff before checking the key')
})

test('the private R2 journal distinguishes absence from a failed read or rejected write', async () => {
  const { r2IndexNowState } = await import('./indexnow.mjs')
  const account = 'a'.repeat(32)
  const credentials = { accessKeyId: 'fixture-access-key', secretAccessKey: 'fixture-secret-key' }
  let reply
  const fixture = { version: 1, staged: { release: '1-1', commit: firstSha, pages: { [site + '/']: hash('a') } }, pending: [] }
  const state = r2IndexNowState(account, 'fixture-state', credentials, async (input, options) => {
    const request = new Request(input, options)
    assert.equal(request.url, `https://${account}.r2.cloudflarestorage.com/fixture-state/search/indexnow-v1.json`)
    assert.match(request.headers.get('authorization'), /^AWS4-HMAC-SHA256 Credential=fixture-access-key\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=.+, Signature=[a-f0-9]{64}$/)
    assert.equal(request.redirect, 'error')
    if (request.method === 'PUT') assert.deepEqual(await request.json(), fixture)
    return reply
  })
  reply = new Response('<Error><Code>NoSuchKey</Code></Error>', { status: 404 })
  assert.equal(await state.read(), undefined)
  reply = new Response('<Error><Code>NoSuchBucket</Code></Error>', { status: 404 })
  await assert.rejects(state.read(), /Cannot read.*HTTP 404/)
  reply = new Response(null, { status: 403 })
  await assert.rejects(state.read(), /Cannot read.*HTTP 403/)
  reply = new Response(null, { status: 503 })
  await assert.rejects(state.read(), /Cannot read.*HTTP 503/)
  reply = Response.json(fixture)
  assert.deepEqual(await state.read(), fixture)
  reply = new Response(null, { status: 403 })
  await assert.rejects(state.write(fixture), /Cannot save.*HTTP 403/)
  reply = new Response(null, { status: 200 })
  await state.write(fixture)
})
