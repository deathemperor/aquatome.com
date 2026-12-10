import { createRemoteJWKSet, jwtVerify } from 'jose'
import { readCapped } from './comments/api'

export const INDEXNOW_STATE_PATH = '/api/internal/indexnow-state'
const ORIGIN = 'https://aquatome.com'
const ISSUER = 'https://token.actions.githubusercontent.com'
const MAIN = 'refs/heads/main'
const WORKFLOW = `deathemperor/aquatome.com/.github/workflows/deploy.yml@${MAIN}`
const KEY = 'site-deploy/indexnow-v1.json'
const MAX_BYTES = 8 * 1024 * 1024
const IV_BYTES = 12
const TEXT = new TextEncoder()
const AAD = TEXT.encode(KEY)
const KEYS = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks`), { timeoutDuration: 5000 })

async function deployIdentity(req: Request) {
  const token = /^Bearer ([\w.-]{1,8192})$/.exec(req.headers.get('authorization') ?? '')?.[1]
  if (!token) return
  try {
    const { payload } = await jwtVerify(token, KEYS, {
      issuer: ISSUER, audience: ORIGIN + INDEXNOW_STATE_PATH, algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat'], maxTokenAge: '10m',
    })
    const { repository_id, ref, workflow_ref, event_name, runner_environment, run_id, run_attempt, sha } = payload
    if (repository_id !== '1436734971' || ref !== MAIN || workflow_ref !== WORKFLOW || runner_environment !== 'github-hosted') return
    if (event_name !== 'push' && event_name !== 'workflow_dispatch') return
    if (typeof run_id !== 'string' || !/^\d+$/.test(run_id) || typeof run_attempt !== 'string' || !/^\d+$/.test(run_attempt)) return
    if (typeof sha !== 'string' || !/^[a-f0-9]{40}$/.test(sha)) return
    return { release: `${run_id}-${run_attempt}`, commit: sha }
  } catch { return undefined }
}

/** Keep the journal private even to readers of raw bucket objects. No shared token is accepted at the route. */
async function journalKey(accountKey: string) {
  const material = await crypto.subtle.importKey('raw', TEXT.encode(accountKey), 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: AAD, info: TEXT.encode('IndexNow journal AES-GCM v1') },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

const reply = (status: number, body?: ArrayBuffer) => new Response(body ?? null, {
  status, headers: { 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow', 'content-type': 'application/json' },
})

export async function indexNowState(req: Request, url: URL, env: { STAGING?: string; UPLOADS?: R2Bucket; ACCOUNT_HMAC_KEY?: string }): Promise<Response> {
  if (env.STAGING === '1' || url.origin !== ORIGIN || url.pathname !== INDEXNOW_STATE_PATH || url.search) return reply(404)
  if (req.method !== 'GET' && req.method !== 'PUT') return reply(404)
  const identity = await deployIdentity(req)
  if (!identity) return reply(404)
  if (!env.UPLOADS || !env.ACCOUNT_HMAC_KEY) return reply(503)

  try {
    if (req.method === 'GET') {
      const saved = await env.UPLOADS.get(KEY)
      if (!saved) return reply(204)
      if (saved.size > MAX_BYTES + IV_BYTES + 16) return reply(503)
      const sealed = await saved.arrayBuffer()
      const body = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.slice(0, IV_BYTES), additionalData: AAD },
        await journalKey(env.ACCOUNT_HMAC_KEY), sealed.slice(IV_BYTES))
      return reply(200, body)
    }

    const text = await readCapped(req, MAX_BYTES)
    if (text === null) return reply(413)
    let state
    try { state = JSON.parse(text) } catch { return reply(400) }
    const release = state?.staged ?? state?.published
    if (state?.version !== 1 || !Array.isArray(state.pending) || release?.release !== identity.release || release?.commit !== identity.commit) return reply(400)
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD },
      await journalKey(env.ACCOUNT_HMAC_KEY), TEXT.encode(text))
    const sealed = new Uint8Array(IV_BYTES + ciphertext.byteLength)
    sealed.set(iv)
    sealed.set(new Uint8Array(ciphertext), IV_BYTES)
    await env.UPLOADS.put(KEY, sealed.buffer)
    return reply(204)
  } catch { return reply(503) }
}
