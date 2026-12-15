import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const site = 'https://aquatome.com'
const key = 'fixture-indexnow-key'
const handoffKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
const firstSha = '1'.repeat(40)
const nextSha = '2'.repeat(40)
const hash = char => char.repeat(64)

function jobBlock(yml, id) {
  const start = yml.indexOf(`\n  ${id}:\n`)
  assert.ok(start >= 0, `missing job ${id}`)
  const rest = yml.slice(start + 1)
  const next = rest.slice(1).search(/\n  [a-z0-9_-]+:\n/i)
  return next >= 0 ? rest.slice(0, next + 1) : rest
}

test('deploy.yml keeps OIDC out of setup, tests, build and upload and preserves the switch-off path', () => {
  const deployYml = readFileSync(new URL('../../../.github/workflows/deploy.yml', import.meta.url), 'utf8')
  const stageYml = readFileSync(new URL('../../../.github/workflows/indexnow-stage.yml', import.meta.url), 'utf8')
  const notifyYml = readFileSync(new URL('../../../.github/workflows/indexnow-notify.yml', import.meta.url), 'utf8')

  // All three workflows deny default permissions at top level.
  for (const [name, yml] of [['deploy.yml', deployYml], ['indexnow-stage.yml', stageYml], ['indexnow-notify.yml', notifyYml]]) {
    assert.match(yml, /^permissions: \{\}$/m, `${name} sets top-level permissions: {}`)
    assert.doesNotMatch(yml, /secrets:\s*inherit/, `${name} never inherits all secrets`)
    assert.doesNotMatch(yml, /pull_request/, `${name} never triggers on pull requests`)
    assert.doesNotMatch(yml, /INDEXNOW_STATE_/, `${name} has no legacy bucket S3 variables`)
  }

  // Trigger order: deploy -> indexnow-stage -> upload -> indexnow-notify.
  const deployJob = jobBlock(deployYml, 'deploy')
  const stageJob = jobBlock(deployYml, 'indexnow-stage')
  const uploadJob = jobBlock(deployYml, 'upload')
  const notifyJob = jobBlock(deployYml, 'indexnow-notify')

  // OIDC permission exists ONLY on the isolated journal jobs, never on deploy or upload.
  assert.doesNotMatch(deployJob, /id-token/)
  assert.doesNotMatch(uploadJob, /id-token/)
  assert.match(deployJob, /permissions:\n\s+contents: read\n/)
  assert.match(uploadJob, /permissions:\n\s+contents: read\n/)
  assert.match(stageJob, /permissions:\n\s+contents: read\n\s+id-token: write/)
  assert.match(notifyJob, /permissions:\n\s+contents: read\n\s+id-token: write/)

  // Reusable workflow wiring and job dependencies.
  assert.match(stageJob, /needs: deploy/)
  assert.match(stageJob, /if: github\.ref == 'refs\/heads\/main' && vars\.INDEXNOW_ENABLED == 'on'/)
  assert.match(stageJob, /uses: \.\/\.github\/workflows\/indexnow-stage\.yml/)
  assert.match(uploadJob, /needs: \[deploy, indexnow-stage\]/)
  assert.match(uploadJob, /if: github\.ref == 'refs\/heads\/main' && vars\.INDEXNOW_ENABLED == 'on'/)
  assert.match(notifyJob, /needs: \[indexnow-stage, upload\]/)
  assert.match(notifyJob, /if: github\.ref == 'refs\/heads\/main' && vars\.INDEXNOW_ENABLED == 'on'/)
  assert.match(notifyJob, /uses: \.\/\.github\/workflows\/indexnow-notify\.yml/)

  // Switch-off path stays inside deploy (same as main today), and pack/artifacts are strictly gated on switch-on.
  assert.match(deployJob, /name: Upload it to Cloudflare\n\s+timeout-minutes: 10\n\s+if: github\.ref != 'refs\/heads\/main' \|\| vars\.INDEXNOW_ENABLED != 'on'/)
  assert.match(deployJob, /name: Seal the checked release and manifest for IndexNow\n\s+if: github\.ref == 'refs\/heads\/main' && vars\.INDEXNOW_ENABLED == 'on'/)
  assert.doesNotMatch(deployJob, /secrets\.INDEXNOW_KEY/)

  // Strict secret boundaries on isolated jobs.
  assert.doesNotMatch(stageJob, /CLOUDFLARE_API_TOKEN|AB_DASH_TOKEN|INDEXNOW_KEY\b/)
  assert.doesNotMatch(stageYml, /CLOUDFLARE_API_TOKEN|AB_DASH_TOKEN|INDEXNOW_KEY\b|pnpm install/)
  assert.doesNotMatch(stageYml, /continue-on-error: true/)
  assert.match(stageYml, /on:\n\s+workflow_call:/)
  assert.match(stageYml, /sparse-checkout:/)
  assert.match(stageYml, /persist-credentials: false/)

  assert.doesNotMatch(notifyJob, /CLOUDFLARE_API_TOKEN|AB_DASH_TOKEN|INDEXNOW_HANDOFF_KEY/)
  assert.doesNotMatch(notifyYml, /CLOUDFLARE_API_TOKEN|AB_DASH_TOKEN|INDEXNOW_HANDOFF_KEY|pnpm install/)
  assert.match(notifyYml, /continue-on-error: true/)
  assert.match(notifyYml, /on:\n\s+workflow_call:/)
  assert.match(notifyYml, /sparse-checkout:/)
  assert.match(notifyYml, /persist-credentials: false/)

  // Upload job binds strictly to indexnow-stage's outputs before publishing.
  assert.match(uploadJob, /INDEXNOW_STAGED_RELEASE: \$\{\{ needs\.indexnow-stage\.outputs\.staged_release \}\}/)
  assert.match(uploadJob, /INDEXNOW_EXPECTED_BUNDLE_SHA256: \$\{\{ needs\.indexnow-stage\.outputs\.bundle_sha256 \}\}/)
  assert.doesNotMatch(uploadJob, /AB_DASH_TOKEN/)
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

test('sealed handoff keeps unpublished build and manifest private and rejects tampering or archive traversal', async t => {
  const { packIndexNowHandoff, readSealedIndexNowManifest, unpackIndexNowBundle } = await import('./indexnow.mjs')
  const work = mkdtempSync(join(tmpdir(), 'aquatome-handoff-'))
  t.after(() => rmSync(work, { recursive: true, force: true }))
  const srcSite = join(work, 'src-site')
  const srcDist = join(srcSite, 'dist')
  const outDir = join(work, 'handoff')
  const dstSite = join(work, 'dst-site')
  mkdirSync(join(srcDist, 'ca/neon'), { recursive: true })
  mkdirSync(dstSite, { recursive: true })
  writeFileSync(join(srcDist, 'sitemap.xml'), `<sitemapindex><sitemap><loc>${site}/sitemap-fish.xml</loc></sitemap></sitemapindex>`)
  writeFileSync(join(srcDist, 'sitemap-fish.xml'), `<urlset><url><loc>${site}/ca/neon/</loc></url></urlset>`)
  writeFileSync(join(srcDist, 'ca/neon/index.md'), '# Secret Draft Content Marker\n')
  writeFileSync(join(srcDist, 'ca/neon/index.html'), '<main>Secret Draft Content Marker</main>')
  writeFileSync(join(srcSite, '.hidden.json'), JSON.stringify({ '/ca/hidden-slug/': 1 }))

  const packed = await packIndexNowHandoff({
    siteDir: srcSite, outDir, release: '100-1', commit: firstSha, handoffKey,
  })
  const manifestEnc = readFileSync(join(outDir, 'manifest.enc'))
  const bundleEnc = readFileSync(join(outDir, 'bundle.enc'))
  // Ciphertexts reveal neither URLs, unpublished HTML/Markdown nor hidden-page paths.
  for (const raw of [manifestEnc.toString('latin1'), bundleEnc.toString('latin1')]) {
    assert.ok(!raw.includes('aquatome.com'))
    assert.ok(!raw.includes('Secret Draft Content Marker'))
    assert.ok(!raw.includes('hidden-slug'))
  }

  // Stage decrypts manifest (also works on a later attempt of the same run_id, e.g. re-run failed stage).
  const manifest = readSealedIndexNowManifest({
    manifestEncPath: join(outDir, 'manifest.enc'),
    handoffRelease: '100-1',
    commit: firstSha,
    handoffKey,
    expectedManifestSha256: packed.manifestSha256,
    expectedBundleSha256: packed.bundleSha256,
  })
  assert.deepEqual(Object.keys(manifest.pages), [`${site}/ca/neon/`])

  // Wrong key, wrong digest, wrong commit, or tampered ciphertext all fail.
  assert.throws(() => readSealedIndexNowManifest({
    manifestEncPath: join(outDir, 'manifest.enc'), handoffRelease: '100-1', commit: firstSha,
    handoffKey: 'f'.repeat(64), expectedManifestSha256: packed.manifestSha256, expectedBundleSha256: packed.bundleSha256,
  }))
  assert.throws(() => readSealedIndexNowManifest({
    manifestEncPath: join(outDir, 'manifest.enc'), handoffRelease: '100-1', commit: nextSha,
    handoffKey, expectedManifestSha256: packed.manifestSha256, expectedBundleSha256: packed.bundleSha256,
  }))
  assert.throws(() => readSealedIndexNowManifest({
    manifestEncPath: join(outDir, 'manifest.enc'), handoffRelease: '100-1', commit: firstSha,
    handoffKey, expectedManifestSha256: packed.manifestSha256, expectedBundleSha256: hash('0'),
  }))

  // Upload unpacks exact staged bundle and writes key + staged release marker (supports re-run stage attempt 100-2).
  await unpackIndexNowBundle({
    bundleEncPath: join(outDir, 'bundle.enc'),
    siteDir: dstSite,
    handoffRelease: '100-1',
    stagedRelease: '100-2',
    commit: firstSha,
    handoffKey,
    key,
    expectedBundleSha256: packed.bundleSha256,
    expectedBundleEncSha256: packed.bundleEncSha256,
  })
  assert.equal(readFileSync(join(dstSite, 'dist/ca/neon/index.md'), 'utf8'), '# Secret Draft Content Marker\n')
  assert.equal(readFileSync(join(dstSite, '.hidden.json'), 'utf8'), JSON.stringify({ '/ca/hidden-slug/': 1 }))
  assert.equal(readFileSync(join(dstSite, 'dist', key + '.txt'), 'utf8'), key + '\n')
  assert.equal(readFileSync(join(dstSite, 'dist/_indexnow-release.txt'), 'utf8'), '100-2\n')

  // Tampering with bundle ciphertext fails and leaves no stray files.
  const badBundle = join(work, 'bad-bundle.enc')
  const mutated = Buffer.from(bundleEnc)
  mutated[mutated.length - 1] ^= 1
  writeFileSync(badBundle, mutated)
  await assert.rejects(unpackIndexNowBundle({
    bundleEncPath: badBundle, siteDir: dstSite, handoffRelease: '100-1', stagedRelease: '100-1',
    commit: firstSha, handoffKey, key, expectedBundleSha256: packed.bundleSha256, expectedBundleEncSha256: packed.bundleEncSha256,
  }), /digest mismatch/i)

  // Archive containing a symlink is rejected before extraction.
  const badSrc = join(work, 'symlink-site')
  mkdirSync(join(badSrc, 'dist'), { recursive: true })
  symlinkSync('/etc/hosts', join(badSrc, 'dist/evil'))
  const evilTar = join(work, 'evil.tar.gz')
  execFileSync('tar', ['-czf', evilTar, '-C', badSrc, 'dist'])
  const { sealHandoffFile, sha256File } = await import('./indexnow.mjs')
  const evilPlainSha = await sha256File(evilTar)
  const evilEnc = join(work, 'evil.enc')
  await sealHandoffFile(evilTar, evilEnc, {
    release: '100-1', commit: firstSha, bundleSha256: evilPlainSha, handoffKey, purpose: 'indexnow-bundle-v1',
  })
  const evilEncSha = await sha256File(evilEnc)
  const cleanDst = join(work, 'clean-dst')
  mkdirSync(cleanDst, { recursive: true })
  await assert.rejects(unpackIndexNowBundle({
    bundleEncPath: evilEnc, siteDir: cleanDst, handoffRelease: '100-1', stagedRelease: '100-1',
    commit: firstSha, handoffKey, key, expectedBundleSha256: evilPlainSha, expectedBundleEncSha256: evilEncSha,
  }), /unexpected archive entry/i)
  assert.equal(existsSync(join(cleanDst, 'dist/evil')), false)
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

test('no notification is sent without the exact live build and its key, and error messages omit secrets', async () => {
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
  await assert.rejects(notifyIndexNow({ ...options, fetcher }), err => {
    assert.match(err.message, /Live IndexNow key/)
    assert.ok(!err.message.includes(key))
    return true
  })
  assert.equal(writes, 1, 'save the pending diff before checking the key')
})

test('IndexNow asks GitHub for a deploy identity scoped to the journal route', async () => {
  const { githubDeployToken } = await import('./indexnow.mjs')
  const request = 'https://pipelines.actions.githubusercontent.com/idtoken?api-version=2.0'
  const issue = async (url, options) => {
    assert.equal(url.origin, new URL(request).origin)
    assert.equal(url.searchParams.get('api-version'), '2.0')
    assert.equal(url.searchParams.get('audience'), site + '/api/internal/indexnow-state')
    assert.equal(options.headers.authorization, 'Bearer runner-credential')
    assert.equal(options.redirect, 'error')
    return Response.json({ value: 'fixture-identity' })
  }
  assert.equal(await githubDeployToken(request, 'runner-credential', issue), 'fixture-identity')
  await assert.rejects(githubDeployToken('https://example.test/token', 'runner-credential', issue), /Unexpected GitHub Actions OIDC host/)
})

test('the private journal distinguishes absence from a failed read or rejected write', async () => {
  const { workerIndexNowState } = await import('./indexnow.mjs')
  let reply
  const fixture = { version: 1, staged: { release: '1-1', commit: firstSha, pages: { [site + '/']: hash('a') } }, pending: [] }
  const state = workerIndexNowState('fixture-identity', async (input, options) => {
    const request = new Request(input, options)
    assert.equal(request.url, `${site}/api/internal/indexnow-state`)
    assert.equal(request.headers.get('authorization'), 'Bearer fixture-identity')
    assert.equal(request.redirect, 'error')
    if (request.method === 'PUT') assert.deepEqual(await request.json(), fixture)
    return reply
  })
  reply = new Response(null, { status: 204 })
  assert.equal(await state.read(), undefined)
  reply = new Response(null, { status: 404 })
  await assert.rejects(state.read(), /Cannot read.*HTTP 404/)
  reply = new Response(null, { status: 403 })
  await assert.rejects(state.read(), /Cannot read.*HTTP 403/)
  reply = new Response(null, { status: 503 })
  await assert.rejects(state.read(), /Cannot read.*HTTP 503/)
  reply = Response.json(fixture)
  assert.deepEqual(await state.read(), fixture)
  reply = new Response(null, { status: 403 })
  await assert.rejects(state.write(fixture), /Cannot save.*HTTP 403/)
  reply = new Response(null, { status: 204 })
  await state.write(fixture)
})

test('CLI pack and unpack write only digests and release IDs to logs and GITHUB_OUTPUT', async t => {
  const work = mkdtempSync(join(tmpdir(), 'aquatome-cli-'))
  t.after(() => rmSync(work, { recursive: true, force: true }))
  const srcSite = join(work, 'src')
  const outDir = join(work, 'out')
  const dstSite = join(work, 'dst')
  const ghOut = join(work, 'github-output.txt')
  mkdirSync(join(srcSite, 'dist/ca/beta'), { recursive: true })
  mkdirSync(dstSite, { recursive: true })
  writeFileSync(join(srcSite, 'dist/sitemap.xml'), `<sitemapindex><sitemap><loc>${site}/sitemap-fish.xml</loc></sitemap></sitemapindex>`)
  writeFileSync(join(srcSite, 'dist/sitemap-fish.xml'), `<urlset><url><loc>${site}/ca/beta/</loc></url></urlset>`)
  writeFileSync(join(srcSite, 'dist/ca/beta/index.md'), '# Beta\n')
  writeFileSync(join(srcSite, 'dist/ca/beta/index.html'), '<main>Beta</main>')

  const script = new URL('./indexnow.mjs', import.meta.url).pathname
  const packOut = execFileSync(process.execPath, [script, 'pack', srcSite, outDir], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      INDEXNOW_HANDOFF_KEY: handoffKey,
      GITHUB_SHA: firstSha,
      GITHUB_RUN_ID: '777',
      GITHUB_RUN_ATTEMPT: '1',
      GITHUB_OUTPUT: ghOut,
    },
  })
  assert.equal(packOut.trim(), 'IndexNow handoff sealed (1 pages)')
  const outputs = Object.fromEntries(readFileSync(ghOut, 'utf8').trim().split('\n').map(l => l.split('=')))
  assert.equal(outputs.release, '777-1')
  assert.match(outputs.manifest_sha256, /^[a-f0-9]{64}$/)
  assert.match(outputs.bundle_sha256, /^[a-f0-9]{64}$/)
  assert.match(outputs.bundle_enc_sha256, /^[a-f0-9]{64}$/)

  const unpackOut = execFileSync(process.execPath, [script, 'unpack', join(outDir, 'bundle.enc'), dstSite], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      INDEXNOW_KEY: key,
      INDEXNOW_HANDOFF_KEY: handoffKey,
      INDEXNOW_HANDOFF_RELEASE: outputs.release,
      INDEXNOW_STAGED_RELEASE: '777-1',
      INDEXNOW_EXPECTED_BUNDLE_SHA256: outputs.bundle_sha256,
      INDEXNOW_EXPECTED_BUNDLE_ENC_SHA256: outputs.bundle_enc_sha256,
      GITHUB_SHA: firstSha,
      GITHUB_RUN_ID: '777',
      GITHUB_RUN_ATTEMPT: '2',
    },
  })
  assert.equal(unpackOut.trim(), 'IndexNow release 777-1 unpacked')
  for (const text of [packOut, unpackOut, readFileSync(ghOut, 'utf8')]) {
    assert.ok(!text.includes(key))
    assert.ok(!text.includes(handoffKey))
    assert.ok(!text.includes('aquatome.com'))
  }
  assert.equal(readFileSync(join(dstSite, 'dist/_indexnow-release.txt'), 'utf8'), '777-1\n')
})
