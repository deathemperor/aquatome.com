const interactionEvents = ['pointerdown', 'keydown', 'wheel'] as const

function linkedTarget(section: HTMLElement) {
  const target = document.getElementById(location.hash.slice(1))
  return target && section.contains(target) ? target : null
}

/** A reader's first interaction starts each widget once. A direct link can open it immediately. */
export function onReaderInteraction(section: HTMLElement, mount: () => Promise<void>) {
  const listeners = new AbortController()
  const start = () => {
    listeners.abort()
    void mount().catch(() => {})
  }
  if (linkedTarget(section)) {
    start()
    return
  }
  const options = { passive: true, capture: true, signal: listeners.signal }
  for (const event of interactionEvents) window.addEventListener(event, start, options)
  window.addEventListener('scroll', start, { passive: true, signal: listeners.signal })
  window.addEventListener('hashchange', () => {
    if (linkedTarget(section)) start()
  }, options)
}

export function revealReaderSection(section: HTMLElement) {
  section.hidden = false
  // A hidden fragment has no position for the browser to scroll to until the data is ready.
  linkedTarget(section)?.scrollIntoView()
}
