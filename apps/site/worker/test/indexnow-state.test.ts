import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { handle, type Env } from '../index'

const issuer = 'https://token.actions.githubusercontent.com'
const route = 'https://aquatome.com/api/internal/indexnow-state'
const objectKey = 'site-deploy/indexnow-v1.json'
const commit = 'a'.repeat(40)
const priorCommit = '9'.repeat(40)
const stageWorkflow = 'deathemperor/aquatome.com/.github/workflows/indexnow-stage.yml@refs/heads/main'
const notifyWorkflow = 'deathemperor/aquatome.com/.github/workflows/indexnow-notify.yml@refs/heads/main'
const deployWorkflow = 'deathemperor/aquatome.com/.github/workflows/deploy.yml@refs/heads/main'

const stagedJournal = {
  version: 1,
  staged: { release: '123-1', commit, pages: { 'https://aquatome.com/': 'b'.repeat(64) } },
  pending: [],
}
const publishedJournal = {
  version: 1,
  published: { release: '123-1', commit, pages: { 'https://aquatome.com/': 'b'.repeat(64) } },
  pending: ['https://aquatome.com/'],
}
const accountKey = 'test account key only'
let pair: Awaited<ReturnType<typeof generateKeyPair>>
let jwk: Awaited<ReturnType<typeof exportJWK>>

beforeAll(async () => {
  pair = await generateKeyPair('RS256', { extractable: true })
  jwk = { ...await exportJWK(pair.publicKey), kid: 'indexnow-test', alg: 'RS256', use: 'sig' }
})

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    expect(String(input)).toBe(issuer + '/.well-known/jwks')
    return Response.json({ keys: [jwk] })
  }))
})

afterEach(() => vi.unstubAllGlobals())

const claims = {
  repository: 'deathemperor/aquatome.com',
  repository_id: '1436734971',
  repository_owner_id: '4255482',
  ref: 'refs/heads/main',
  runner_environment: 'github-hosted',
  workflow_ref: deployWorkflow,
  workflow_sha: commit,
  job_workflow_ref: stageWorkflow,
  job_workflow_sha: commit,
  event_name: 'push',
  run_id: '123',
  run_attempt: '1',
  sha: commit,
}

const tokenFor = (overrides: JWTPayload = {}, key = pair.privateKey) => new SignJWT({
  ...claims, iss: issuer, aud: route, sub: 'repo:deathemperor/aquatome.com:ref:refs/heads/main',
  iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300, ...overrides,
}).setProtectedHeader({ alg: 'RS256', kid: 'indexnow-test' }).sign(key)

function fixture() {
  const get = vi.fn<(key: string) => Promise<{ size: number; arrayBuffer(): Promise<ArrayBuffer> } | null>>().mockResolvedValue(null)
  const put = vi.fn<(key: string, value: ArrayBuffer) => Promise<unknown>>().mockResolvedValue({})
  const env = { UPLOADS: { get, put }, ACCOUNT_HMAC_KEY: accountKey, ASSETS: { fetch: () => new Response(null, { status: 404 }) } } as unknown as Env
  return { env, get, put }
}

test('isolated stage and notify reusable workflows can round-trip one encrypted journal object', async () => {
  const { env, get, put } = fixture()
  const stageHeaders = { authorization: 'Bearer ' + await tokenFor({ job_workflow_ref: stageWorkflow }), 'content-type': 'application/json' }
  const notifyHeaders = { authorization: 'Bearer ' + await tokenFor({ job_workflow_ref: notifyWorkflow }), 'content-type': 'application/json' }
  const send = (method: string, headers: Record<string, string>, body?: string) => handle(new Request(route, { method, headers, body }), env)

  expect((await send('GET', stageHeaders)).status).toBe(204)
  expect(get.mock.calls).toEqual([[objectKey]])

  // Stage writes staged entry (including a previously published release from an earlier deploy).
  const withPrior = {
    ...stagedJournal,
    published: { release: '100-1', commit: priorCommit, pages: { 'https://aquatome.com/': 'c'.repeat(64) } },
  }
  expect((await send('PUT', stageHeaders, JSON.stringify(withPrior))).status).toBe(204)
  expect(put).toHaveBeenCalledTimes(1)
  const [key, sealed] = put.mock.calls[0]!
  expect(key).toBe(objectKey)
  expect(new TextDecoder().decode(sealed)).not.toContain('https://aquatome.com/')

  get.mockResolvedValue({ size: sealed.byteLength, arrayBuffer: async () => sealed })
  const restored = await send('GET', notifyHeaders)
  expect(restored.status).toBe(200)
  expect(restored.headers.get('cache-control')).toBe('private, no-store')
  expect(restored.headers.get('x-robots-tag')).toBe('noindex, nofollow')
  expect(await restored.json()).toEqual(withPrior)

  // Notify writes published entry with staged cleared; also allowed on a later run_attempt of the same run_id/commit (re-run failed jobs).
  expect((await send('PUT', notifyHeaders, JSON.stringify(publishedJournal))).status).toBe(204)
  const rerunNotifyHeaders = {
    authorization: 'Bearer ' + await tokenFor({ job_workflow_ref: notifyWorkflow, run_attempt: '2' }),
    'content-type': 'application/json',
  }
  expect((await send('PUT', rerunNotifyHeaders, JSON.stringify(publishedJournal))).status).toBe(204)

  // Ciphertext tampering is rejected with 503.
  const tampered = sealed.slice(0)
  const bytes = new DataView(tampered)
  bytes.setUint8(bytes.byteLength - 1, bytes.getUint8(bytes.byteLength - 1) ^ 1)
  get.mockResolvedValue({ size: tampered.byteLength, arrayBuffer: async () => tampered })
  expect((await send('GET', stageHeaders)).status).toBe(503)
})

test('non-isolated deploy jobs, forks, wrong claims, paths, methods and role mismatches are rejected', async () => {
  const { env, get, put } = fixture()
  env.AB_DASH_TOKEN = 'test-dashboard-token'
  const other = await generateKeyPair('RS256')
  const denied = [
    '',
    'Bearer test-dashboard-token',
    // Deploy job itself (even with valid OIDC on main) must never reach the journal.
    'Bearer ' + await tokenFor({ job_workflow_ref: deployWorkflow }),
    'Bearer ' + await tokenFor({ job_workflow_ref: undefined }),
    'Bearer ' + await tokenFor({ job_workflow_sha: priorCommit }),
    'Bearer ' + await tokenFor({ workflow_sha: priorCommit }),
    'Bearer ' + await tokenFor({ aud: 'another-audience' }),
    'Bearer ' + await tokenFor({ repository_id: '1' }),
    'Bearer ' + await tokenFor({ repository_owner_id: '1' }),
    'Bearer ' + await tokenFor({ repository: 'fork/aquatome.com' }),
    'Bearer ' + await tokenFor({ ref: 'refs/heads/draft' }),
    'Bearer ' + await tokenFor({ workflow_ref: deployWorkflow.replace('deploy.yml', 'ci.yml') }),
    'Bearer ' + await tokenFor({ event_name: 'pull_request' }),
    'Bearer ' + await tokenFor({ event_name: 'pull_request_target' }),
    'Bearer ' + await tokenFor({ runner_environment: 'self-hosted' }),
    'Bearer ' + await tokenFor({ exp: 1 }),
    'Bearer ' + await tokenFor({}, other.privateKey),
  ]
  for (const authorization of denied) {
    expect((await handle(new Request(route, { headers: { authorization } }), env)).status).toBe(404)
  }

  const stageHeaders = {
    authorization: 'Bearer ' + await tokenFor({ event_name: 'workflow_dispatch', job_workflow_ref: stageWorkflow }),
    'content-type': 'application/json',
  }
  const notifyHeaders = {
    authorization: 'Bearer ' + await tokenFor({ event_name: 'workflow_dispatch', job_workflow_ref: notifyWorkflow }),
    'content-type': 'application/json',
  }

  for (const target of [route + '/owner-feedback/', route + '?object=owner-feedback', route.replace('aquatome.com', 'staging.aquatome.com')]) {
    expect((await handle(new Request(target, { headers: stageHeaders }), env)).status).toBe(404)
  }
  expect((await handle(new Request(route, { method: 'DELETE', headers: stageHeaders }), env)).status).toBe(404)
  expect((await handle(new Request(route, { headers: stageHeaders }), { ...env, STAGING: '1' })).status).toBe(404)

  // Role state-machine checks:
  // Stage cannot write a different release, different commit, or a published-only payload without staged.
  expect((await handle(new Request(route, { method: 'PUT', headers: stageHeaders, body: JSON.stringify({ ...stagedJournal, staged: { ...stagedJournal.staged, release: '456-1' } }) }), env)).status).toBe(400)
  expect((await handle(new Request(route, { method: 'PUT', headers: stageHeaders, body: JSON.stringify({ ...stagedJournal, staged: { ...stagedJournal.staged, commit: priorCommit } }) }), env)).status).toBe(400)
  expect((await handle(new Request(route, { method: 'PUT', headers: stageHeaders, body: JSON.stringify(publishedJournal) }), env)).status).toBe(400)

  // Notify cannot write staged payloads, a different run_id, a future attempt, or a different commit.
  expect((await handle(new Request(route, { method: 'PUT', headers: notifyHeaders, body: JSON.stringify(stagedJournal) }), env)).status).toBe(400)
  expect((await handle(new Request(route, { method: 'PUT', headers: notifyHeaders, body: JSON.stringify({ ...publishedJournal, staged: stagedJournal.staged }) }), env)).status).toBe(400)
  expect((await handle(new Request(route, { method: 'PUT', headers: notifyHeaders, body: JSON.stringify({ ...publishedJournal, published: { ...publishedJournal.published, release: '456-1' } }) }), env)).status).toBe(400)
  expect((await handle(new Request(route, { method: 'PUT', headers: notifyHeaders, body: JSON.stringify({ ...publishedJournal, published: { ...publishedJournal.published, release: '123-2' } }) }), env)).status).toBe(400)
  expect((await handle(new Request(route, { method: 'PUT', headers: notifyHeaders, body: JSON.stringify({ ...publishedJournal, published: { ...publishedJournal.published, commit: priorCommit } }) }), env)).status).toBe(400)

  expect(get).not.toHaveBeenCalled()
  expect(put).not.toHaveBeenCalled()
})
