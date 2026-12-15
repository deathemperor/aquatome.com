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
  try {
    const box = document.createElement('textarea')
    box.value = text
    box.setAttribute('readonly', '')
    box.style.position = 'fixed'
    box.style.opacity = '0'
    box.style.pointerEvents = 'none'
    document.body.append(box)
    box.select()
    box.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    box.remove()
    active?.focus()
    return ok
  } catch {
    active?.focus()
    return false
  }
}

/** Wire a CopyLink component on a tool page to copy the current shareable page address. */
export function initCopyLink(root: HTMLElement | null = document.querySelector<HTMLElement>('.copy-link')): {
  show(on: boolean): void
  reset(): void
} {
  if (!root) return { show() {}, reset() {} }
  const button = root.querySelector<HTMLButtonElement>('[data-copy-link]')
  const status = root.querySelector<HTMLElement>('[role=status]')
  let timer: ReturnType<typeof setTimeout> | undefined
  const reset = () => {
    if (timer !== undefined) { clearTimeout(timer); timer = undefined }
    if (status) status.textContent = ''
  }
  button?.addEventListener('click', () => {
    const href = location.href
    void copyText(href).then(ok => {
      if (!ok || !status || location.href !== href) return
      reset()
      status.textContent = ct('Đã chép')
      timer = setTimeout(reset, 3000)
    })
  })
  return {
    show(on) {
      root.hidden = !on
      if (!on) reset()
    },
    reset,
  }
}
