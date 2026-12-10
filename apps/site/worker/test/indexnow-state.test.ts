import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { handle, type Env } from '../index'

const issuer = 'https://token.actions.githubusercontent.com'
const route = 'https://aquatome.com/api/internal/indexnow-state'
const objectKey = 'site-deploy/indexnow-v1.json'
const commit = 'a'.repeat(40)
const journal = { version: 1, staged: { release: '123-1', commit, pages: { 'https://aquatome.com/': 'b'.repeat(64) } }, pending: [] }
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
  repository_id: '1436734971', ref: 'refs/heads/main', runner_environment: 'github-hosted',
  workflow_ref: 'deathemperor/aquatome.com/.github/workflows/deploy.yml@refs/heads/main',
  event_name: 'push', run_id: '123', run_attempt: '1', sha: commit,
}

const tokenFor = (overrides: JWTPayload = {}, key = pair.privateKey) => new SignJWT({
  ...claims, iss: issuer, aud: route, sub: 'fixture', iat: Math.floor(Date.now() / 1000),
  exp: Math.floor(Date.now() / 1000) + 300, ...overrides,
}).setProtectedHeader({ alg: 'RS256', kid: 'indexnow-test' }).sign(key)

function fixture() {
  const get = vi.fn<(key: string) => Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>>().mockResolvedValue(null)
  const put = vi.fn<(key: string, value: ArrayBuffer) => Promise<unknown>>().mockResolvedValue({})
  const env = { UPLOADS: { get, put }, ACCOUNT_HMAC_KEY: accountKey, ASSETS: { fetch: () => new Response(null, { status: 404 }) } } as unknown as Env
  return { env, get, put }
}

test('the main deploy can round-trip exactly one private, authenticated journal object', async () => {
  const { env, get, put } = fixture()
  const headers = { authorization: 'Bearer ' + await tokenFor(), 'content-type': 'application/json' }
  const send = (method: string, body?: string) => handle(new Request(route, { method, headers, body }), env)
  expect((await send('GET')).status).toBe(204)
  expect(get.mock.calls).toEqual([[objectKey]])
  expect((await send('PUT', JSON.stringify(journal))).status).toBe(204)
  expect(put).toHaveBeenCalledTimes(1)
  const [key, sealed] = put.mock.calls[0]!
  expect(key).toBe(objectKey)
  expect(new TextDecoder().decode(sealed)).not.toContain('https://aquatome.com/')
  get.mockResolvedValue({ arrayBuffer: async () => sealed })
  const restored = await send('GET')
  expect(restored.headers.get('cache-control')).toBe('private, no-store')
  expect(await restored.json()).toEqual(journal)
  const tampered = sealed.slice(0)
  const bytes = new DataView(tampered)
  bytes.setUint8(bytes.byteLength - 1, bytes.getUint8(bytes.byteLength - 1) ^ 1)
  get.mockResolvedValue({ arrayBuffer: async () => tampered })
  expect((await send('GET')).status).toBe(503)
})

test('wrong identities, objects, methods and runs never touch the bucket', async () => {
  const { env, get, put } = fixture()
  env.AB_DASH_TOKEN = 'test-dashboard-token'
  const other = await generateKeyPair('RS256')
  const denied = [
    '', 'Bearer test-dashboard-token', 'Bearer ' + await tokenFor({ aud: 'another-audience' }),
    'Bearer ' + await tokenFor({ repository_id: '1' }), 'Bearer ' + await tokenFor({ ref: 'refs/heads/draft' }),
    'Bearer ' + await tokenFor({ workflow_ref: claims.workflow_ref.replace('deploy.yml', 'ci.yml') }),
    'Bearer ' + await tokenFor({ event_name: 'pull_request' }), 'Bearer ' + await tokenFor({ exp: 1 }),
    'Bearer ' + await tokenFor({}, other.privateKey),
  ]
  for (const authorization of denied) {
    expect((await handle(new Request(route, { headers: { authorization } }), env)).status).toBe(404)
  }
  const headers = { authorization: 'Bearer ' + await tokenFor({ event_name: 'workflow_dispatch' }), 'content-type': 'application/json' }
  for (const target of [route + '/owner-feedback/', route + '?object=owner-feedback', route.replace('aquatome.com', 'staging.aquatome.com')]) {
    expect((await handle(new Request(target, { headers }), env)).status).toBe(404)
  }
  expect((await handle(new Request(route, { method: 'DELETE', headers }), env)).status).toBe(404)
  expect((await handle(new Request(route, { headers }), { ...env, STAGING: '1' })).status).toBe(404)
  const badRun = { ...journal, staged: { ...journal.staged, release: '456-1' } }
  expect((await handle(new Request(route, { method: 'PUT', headers, body: JSON.stringify(badRun) }), env)).status).toBe(400)
  expect(get).not.toHaveBeenCalled()
  expect(put).not.toHaveBeenCalled()
})
