const interactionEvents = ['pointerdown', 'keydown', 'wheel', 'click'] as const

function linkedTarget(section: HTMLElement) {
  const target = document.getElementById(location.hash.slice(1))
  return target && section.contains(target) ? target : null
}

export function hasReaderViewer(viewer: 'comments' | 'reader') {
  return (history.state as { viewer?: unknown } | null)?.viewer === viewer
}

/** Load once on input, a direct section link, or restoration of this widget's photo viewer. */
export function onReaderInteraction(section: HTMLElement, viewer: 'comments' | 'reader', mount: () => Promise<void>) {
  const listeners = new AbortController()
  const start = () => {
    listeners.abort()
    void mount().catch(() => {})
  }
  const restoring = () => linkedTarget(section) || hasReaderViewer(viewer)
  if (restoring()) {
    start()
    return
  }
  const options = { passive: true, capture: true, signal: listeners.signal }
  for (const event of interactionEvents) window.addEventListener(event, start, options)
  const restore = () => { if (restoring()) start() }
  window.addEventListener('hashchange', restore, options)
  window.addEventListener('popstate', restore, options)
}

export function revealReaderSection(section: HTMLElement) {
  section.hidden = false
  // A hidden fragment has no position for the browser to scroll to until the data is ready.
  linkedTarget(section)?.scrollIntoView()
}
