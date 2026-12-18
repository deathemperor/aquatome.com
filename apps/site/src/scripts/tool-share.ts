import { ct } from './ct'

/** Default tank dimensions (cm) in /cong-cu/nuoi-chung/: omitted from the URL when unchanged so shared links stay short. */
export const DEFAULT_TANK = { l: 60, w: 30, h: 36 } as const

const validPositive = (n: number | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0

/**
 * Build the shareable query string for /cong-cu/nuoi-chung/: keeps `ca=slug:n` unencoded and appends `l`, `w`, `h`
 * whenever any side differs from the 60 × 30 × 36 cm default, plus `flow` whenever given.
 */
export function tankMatesSearch(
  currentSearch: string,
  species: readonly { slug: string; count: number }[],
  tank?: { l?: number; w?: number; h?: number; flow?: number },
): string {
  const rest = new URLSearchParams(currentSearch)
  for (const k of ['ca', 'l', 'w', 'h', 'flow']) rest.delete(k)
  const parts: string[] = []
  if (species.length) parts.push(`ca=${species.map(s => `${s.slug}:${s.count}`).join(',')}`)
  const dims = new URLSearchParams()
  if (tank) {
    const { l, w, h, flow } = tank
    const customDims = (validPositive(l) && l !== DEFAULT_TANK.l)
      || (validPositive(w) && w !== DEFAULT_TANK.w)
      || (validPositive(h) && h !== DEFAULT_TANK.h)
    if (customDims) {
      if (validPositive(l)) dims.set('l', String(l))
      if (validPositive(w)) dims.set('w', String(w))
      if (validPositive(h)) dims.set('h', String(h))
    }
    if (validPositive(flow)) dims.set('flow', String(flow))
  }
  const dimsStr = dims.toString()
  if (dimsStr) parts.push(dimsStr)
  const restStr = rest.toString()
  if (restStr) parts.push(restStr)
  return parts.length ? `?${parts.join('&')}` : ''
}

/** Copy plain text via the async Clipboard API, falling back to a temporary readonly textarea when unavailable. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch { /* fall through to textarea fallback */ }
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const box = document.createElement('textarea')
  try {
    box.value = text
    box.setAttribute('readonly', '')
    box.style.position = 'fixed'
    box.style.opacity = '0'
    box.style.pointerEvents = 'none'
    document.body.append(box)
    box.select()
    box.setSelectionRange(0, text.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    box.remove()
    active?.focus()
  }
}

export type CopyLinkHandle = {
  show(on: boolean): void
  reset(): void
  announce(text: string, opts?: { error?: boolean }): void
  root: HTMLElement | null
  generation(): number
}

/** Wire a CopyLink component on a tool page to copy the current shareable page address. */
export function initCopyLink(root: HTMLElement | null = document.querySelector<HTMLElement>('.copy-link')): CopyLinkHandle {
  if (!root) return { show() {}, reset() {}, announce() {}, root: null, generation: () => 0 }
  const button = root.querySelector<HTMLButtonElement>('[data-copy-link]')
  const status = root.querySelector<HTMLElement>('[role=status]')
  let timer: ReturnType<typeof setTimeout> | undefined
  let gen = 0
  const clearStatus = () => {
    if (timer !== undefined) { clearTimeout(timer); timer = undefined }
    if (status) {
      status.textContent = ''
      status.classList.remove('error')
    }
  }
  const reset = () => {
    gen += 1
    clearStatus()
  }
  const announce = (text: string, opts?: { error?: boolean }) => {
    if (!status) return
    clearStatus()
    status.textContent = text
    if (opts?.error) status.classList.add('error')
    timer = setTimeout(clearStatus, 3000)
  }
  button?.addEventListener('click', () => {
    const href = location.href
    const at = gen
    void copyText(href).then(ok => {
      if (!ok || gen !== at || location.href !== href) return
      announce(ct('Đã chép'))
    })
  })
  return {
    show(on) {
      root.hidden = !on
      if (!on) reset()
    },
    reset,
    announce,
    root,
    generation: () => gen,
  }
}

/**
 * Wire the sibling "Lưu ảnh" button inside a CopyLink row. The heavy `<canvas>` renderer is passed as a lazy callback
 * (loaded via dynamic `import(...)` on first click) so initial JS stays inside Lighthouse's 50 KB budget.
 */
export function initShareImage(
  copy: CopyLinkHandle,
  render: () => Promise<{ blob: Blob; filename: string } | null>,
): void {
  const button = copy.root?.querySelector<HTMLButtonElement>('[data-share-image]')
  if (!button) return
  let busy = false

  button.addEventListener('click', () => {
    if (busy) return
    busy = true
    button.disabled = true
    button.setAttribute('aria-busy', 'true')
    const at = copy.generation()

    void (async () => {
      try {
        const res = await render()
        if (!res || !res.blob || res.blob.size === 0) throw new Error('empty image')
        const file = new File([res.blob], res.filename, { type: 'image/png' })
        let shared = false

        if (typeof navigator.canShare === 'function' && typeof navigator.share === 'function') {
          const withUrl = { files: [file], title: document.title, url: location.href }
          const filesOnly = { files: [file], title: document.title }
          const payload = navigator.canShare(withUrl)
            ? withUrl
            : navigator.canShare(filesOnly)
              ? filesOnly
              : navigator.canShare({ files: [file] })
                ? { files: [file] }
                : null
          if (payload) {
            try {
              await navigator.share(payload)
              shared = true
              if (copy.generation() === at) copy.reset()
            } catch (err) {
              if (err instanceof Error && err.name === 'AbortError') {
                if (copy.generation() === at) copy.reset()
                return
              }
              // Non-AbortError share failure falls back to direct download.
            }
          }
        }

        if (!shared) {
          const url = URL.createObjectURL(res.blob)
          const a = document.createElement('a')
          a.href = url
          a.download = res.filename
          a.style.display = 'none'
          document.body.append(a)
          a.click()
          a.remove()
          setTimeout(() => URL.revokeObjectURL(url), 1000)
          if (copy.generation() === at) copy.announce(ct('Đã lưu ảnh'))
        }
      } catch {
        if (copy.generation() === at) copy.announce(ct('Không tạo được ảnh.'), { error: true })
      } finally {
        busy = false
        button.disabled = false
        button.removeAttribute('aria-busy')
      }
    })()
  })
}
