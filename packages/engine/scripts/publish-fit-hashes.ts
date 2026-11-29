import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CardSchema, cardShownIn, LANGS } from '@aq/schema'
import { fitKey, fitText, type FitCheck, type FitEntry, type FitState } from '../src/fit'
import { carriedChecks, gateCall, gateChecks, HAND_READ, HOLD_ALWAYS } from '../src/gate'
import { loadCards, loadPages, type Page } from '../src/pages'
import { norm } from '../src/reader'

// Reuse the gate’s comparison on pages copied from Git.
const [root, requestFile, ...requested] = process.argv.slice(2)
if (!root || !requestFile) throw new Error('publish-fit-hashes needs a content root and reviews')
const json = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'))
const { current, before, runRoot } = json(requestFile) as {
  current: FitState; before?: { root: string; fit: FitState }; runRoot?: string
}
const langs = LANGS.filter(lang => requested.includes(lang))
const load = async (path: string) => [...await loadPages(path, langs, { publication: true }), ...await loadCards(path, langs)]
const pages = before || Object.keys(current).length ? await load(root) : []
const oldPages = new Map(before && pages.length ? (await load(before.root)).map(p => [fitKey(p), p]) : [])
const runPages = new Map(runRoot && pages.length ? (await load(runRoot)).map(p => [fitKey(p), p]) : [])
const newlyVisible: string[] = [], comparedMain: string[] = [], sameMain: string[] = [], sameRun: string[] = [], needsFreshReview: string[] = []
// Keep the raw hash for matching saved reads. Publication decisions use the sections the build actually displays.
const publicText = (page: Page) => {
  const { publicFields: fields } = page
  return !fields || fields.length === page.fields.length && fields.every((field, i) =>
    field.field === page.fields[i]?.field && field.html === page.fields[i]?.html) ? page : { ...page, fields }
}
const shownIn = (path: string, page: Page) => page.kind !== 'cards' ||
  cardShownIn(CardSchema.parse(json(join(path, 'cards', page.id, 'entity.json'))), page.lang)
const publicKey = (page: Page) => JSON.stringify([page.title,
  page.fields.filter(f => !f.field.startsWith('sections.references')), page.lines])
function publicReview(raw: Page, visible: Page, entry?: FitEntry, baseline = false): FitEntry | undefined {
  if (!entry || raw === visible) return entry
  const words = (page: Page) => fitText(page).parts.map(part => ({ ...part, text: norm(part.text) }))
  const all = words(raw), shown = words(visible)
  const parts = new Map(all.map(part => [part.id, part]))
  const count = (items: typeof all, quote: string) =>
    items.reduce((n, part) => n + part.text.split(quote).length - 1, 0)
  const relevant = (quote: string) => {
    const q = norm(quote)
    if (!q) return !baseline
    const from = count(all, q), to = count(shown, q)
    return baseline ? from > 0 && to === from : to > 0 || from === 0
  }
  const shownFinding = (finding: FitEntry['findings'][number]) => {
    const quote = norm(finding.quote)
    const part = parts.get(finding.part)
    if (quote && part?.text.includes(quote)) {
      const from = count([part], quote), to = count(shown.filter(item => item.field === part.field), quote)
      // A saved part ID identifies the whole list. A duplicate across a removed and a retained row cannot prove that
      // main already exposed the finding. On outgoing text, keep the finding if its quote still appears in that part.
      return baseline ? to === from : to > 0
    }
    return relevant(finding.quote)
  }
  // A recorded finding or dose can be attached to a quote the public page never showed.
  return { ...entry, findings: (entry.findings ?? []).filter(shownFinding), products: (entry.products ?? []).filter(relevant),
    ...(entry.doses ? { doses: entry.doses.filter(d => relevant(d.quote)) } : {}) }
}
const results = pages.flatMap(page => {
  const key = fitKey(page), hash = fitText(page).hash, recorded = current[key]
  let entry = recorded?.hash === hash ? recorded : undefined
  const old = oldPages.get(key), oldHash = old && fitText(old).hash, saved = before?.fit[key]
  const shown = publicText(page), oldShown = old && publicText(old)
  let reviewed = publicReview(page, shown, entry)
  if (before && shownIn(root, page)) {
    const now = publicKey(shown)
    const oldVisible = old && shownIn(before.root, old)
    if (!oldVisible) newlyVisible.push(key)
    else {
      comparedMain.push(key)
      if (oldShown && publicKey(oldShown) === now) sameMain.push(key)
    }
    if (runRoot) {
      const run = runPages.get(key)
      const runShown = run && publicText(run)
      if (run && runShown && shownIn(runRoot, run) && publicKey(runShown) === now) {
        sameRun.push(key)
        // Hidden merge edits can change the stored hash without changing anything the run showed and reviewed.
        if (!entry && recorded && recorded.hash === fitText(run).hash) {
          entry = recorded
          reviewed = publicReview(run, runShown, recorded)
        }
      } else needsFreshReview.push(key)
    }
  }
  if (!before && !entry) return []
  const unkit = (checks: Iterable<FitCheck>) => [...checks].filter(c => c !== 'kit' || !(HAND_READ.has(key) || entry?.pass === true))
  const checks = unkit(gateChecks(shown, reviewed)).sort()
  // Without a matching read the gate can still decide harm from its rules.
  if (!entry && !checks.includes('harm')) return []
  const liveEdit = before && gateCall(new Set(checks), {
    isNew: !old, wasHeld: false,
    ...(old && oldShown ? { before: new Set(unkit([
      ...gateChecks(oldShown, publicReview(old, oldShown, saved?.hash === oldHash ? saved : undefined, true)),
      ...carriedChecks(shown, reviewed, oldShown),
    ])) } : {}),
  })
  return [[key, { checks, always: checks.filter(c => HOLD_ALWAYS.includes(c)), liveEdit }] as const]
})
process.stdout.write(JSON.stringify({ reviews: Object.fromEntries(results), newlyVisible, comparedMain, sameMain, sameRun, needsFreshReview }))
