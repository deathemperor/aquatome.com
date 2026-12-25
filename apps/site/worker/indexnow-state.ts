import { createRemoteJWKSet, jwtVerify } from 'jose'
import { readCapped } from './comments/api'

export const INDEXNOW_STATE_PATH = '/api/internal/indexnow-state'
const ORIGIN = 'https://aquatome.com'
const ISSUER = 'https://token.actions.githubusercontent.com'
const MAIN = 'refs/heads/main'
const REPO = 'deathemperor/aquatome.com'
const REPO_ID = '1436734971'
const OWNER_ID = '4255482'
const DEPLOY_WORKFLOW = `${REPO}/.github/workflows/deploy.yml@${MAIN}`
const STAGE_WORKFLOW = `${REPO}/.github/workflows/indexnow-stage.yml@${MAIN}`
const NOTIFY_WORKFLOW = `${REPO}/.github/workflows/indexnow-notify.yml@${MAIN}`
const KEY = 'site-deploy/indexnow-v1.json'
const MAX_BYTES = 8 * 1024 * 1024
const IV_BYTES = 12
const TAG_BYTES = 16
const TEXT = new TextEncoder()
const AAD = TEXT.encode(KEY)
const KEYS = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks`), { timeoutDuration: 5000 })

type Identity = { role: 'stage' | 'notify'; runId: string; runAttempt: number; release: string; commit: string }

async function deployIdentity(req: Request): Promise<Identity | undefined> {
  const token = /^Bearer ([\w.-]{1,8192})$/.exec(req.headers.get('authorization') ?? '')?.[1]
  if (!token) return
  try {
    const { payload } = await jwtVerify(token, KEYS, {
      issuer: ISSUER, audience: ORIGIN + INDEXNOW_STATE_PATH, algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat'], maxTokenAge: '10m',
    })
    const {
      repository, repository_id, repository_owner_id, ref,
      workflow_ref, workflow_sha, job_workflow_ref, job_workflow_sha,
      event_name, runner_environment, run_id, run_attempt, sha,
    } = payload
    if (repository !== REPO || repository_id !== REPO_ID || repository_owner_id !== OWNER_ID) return
    if (ref !== MAIN || workflow_ref !== DEPLOY_WORKFLOW || runner_environment !== 'github-hosted') return
    if (event_name !== 'push' && event_name !== 'workflow_dispatch') return
    if (typeof run_id !== 'string' || !/^\d+$/.test(run_id)) return
    if (typeof run_attempt !== 'string' || !/^\d+$/.test(run_attempt)) return
    const attempt = Number(run_attempt)
    if (!Number.isSafeInteger(attempt) || attempt < 1) return
    if (typeof sha !== 'string' || !/^[a-f0-9]{40}$/.test(sha)) return
    if (workflow_sha !== sha || job_workflow_sha !== sha) return
    const role = job_workflow_ref === STAGE_WORKFLOW ? 'stage' : job_workflow_ref === NOTIFY_WORKFLOW ? 'notify' : undefined
    if (!role) return
    return { role, runId: run_id, runAttempt: attempt, release: `${run_id}-${run_attempt}`, commit: sha }
  } catch { return undefined }
}

function validReleaseEntry(entry: unknown): entry is { release: string; commit: string; pages: Record<string, unknown> } {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false
  const { release, commit, pages } = entry as Record<string, unknown>
  return typeof release === 'string' && typeof commit === 'string' && !!pages && typeof pages === 'object' && !Array.isArray(pages)
}

function validStateForRole(state: unknown, identity: Identity): boolean {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return false
  const { version, pending, staged, published } = state as Record<string, unknown>
  if (version !== 1 || !Array.isArray(pending) || !pending.every(u => typeof u === 'string')) return false
  if (identity.role === 'stage') {
    if (published !== undefined && !validReleaseEntry(published)) return false
    return validReleaseEntry(staged) && staged.release === identity.release && staged.commit === identity.commit
  }
  if (staged !== undefined || !validReleaseEntry(published) || published.commit !== identity.commit) return false
  const match = /^(\d+)-(\d+)$/.exec(published.release)
  if (!match || match[1] !== identity.runId) return false
  const publishedAttempt = Number(match[2])
  return Number.isSafeInteger(publishedAttempt) && publishedAttempt >= 1 && publishedAttempt <= identity.runAttempt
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
      if (saved.size > MAX_BYTES + IV_BYTES + TAG_BYTES) return reply(503)
      const sealed = await saved.arrayBuffer()
      if (sealed.byteLength <= IV_BYTES + TAG_BYTES || sealed.byteLength > MAX_BYTES + IV_BYTES + TAG_BYTES) return reply(503)
      const body = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.slice(0, IV_BYTES), additionalData: AAD },
        await journalKey(env.ACCOUNT_HMAC_KEY), sealed.slice(IV_BYTES))
      return reply(200, body)
    }

    const text = await readCapped(req, MAX_BYTES)
    if (text === null) return reply(413)
    let state: unknown
    try { state = JSON.parse(text) } catch { return reply(400) }
    if (!validStateForRole(state, identity)) return reply(400)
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
