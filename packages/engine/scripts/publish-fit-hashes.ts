import { readFileSync } from 'node:fs'
import { LANGS } from '@aq/schema'
import { fitKey, fitText, publicationLines, publicationReview, type FitCheck, type FitState } from '../src/fit'
import { carriedChecks, gateCall, gateChecks, HAND_READ, HOLD_ALWAYS } from '../src/gate'
import { loadCards, loadPages, publicationPage, type Page } from '../src/pages'

// Reuse the gate’s comparison on pages copied from Git.
const [root, requestFile, ...requested] = process.argv.slice(2)
if (!root || !requestFile) throw new Error('publish-fit-hashes needs a content root and reviews')
const json = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'))
const { current, before, runRoot, sweepRoot } = json(requestFile) as {
  current: FitState; before?: { root: string; fit: FitState }; runRoot?: string; sweepRoot?: string
}
const langs = LANGS.filter(lang => requested.includes(lang))
const load = async (path: string) => [...await loadPages(path, langs, { publication: true }), ...await loadCards(path, langs, { publication: true })]
const pages = before || Object.keys(current).length ? await load(root) : []
const oldPages = new Map(before && pages.length ? (await load(before.root)).map(p => [fitKey(p), p]) : [])
const runPages = new Map(runRoot && pages.length ? (await load(runRoot)).map(p => [fitKey(p), p]) : [])
const sweepPages = new Map(sweepRoot && pages.length ? (await load(sweepRoot)).map(p => [fitKey(p), p]) : [])
const exposedBySweep: string[] = [], sameUnderSweep: string[] = []
const newlyVisible: string[] = [], comparedMain: string[] = [], sameMain: string[] = [], sameRun: string[] = [], needsFreshReview: string[] = [], addedMain: string[] = []
const publicKey = (page: Page) => JSON.stringify([page.title,
  page.fields.filter(f => !f.field.startsWith('sections.references')), page.lines])

const results = pages.flatMap(page => {
  const key = fitKey(page), hash = fitText(page).hash, recorded = current[key]
  let entry = recorded?.hash === hash ? recorded : undefined
  const old = oldPages.get(key), oldHash = old && fitText(old).hash, saved = before?.fit[key]
  const shown = publicationPage(page), oldShown = old && publicationPage(old)
  let reviewed = publicationReview(page, shown, entry)
  if (before && page.published !== false) {
    const now = publicKey(shown)
    const oldVisible = old && old.published !== false
    if (!oldVisible) newlyVisible.push(key)
    else {
      comparedMain.push(key)
      const same = oldShown && publicKey(oldShown) === now
      if (same) sameMain.push(key)
      if (sweepRoot) {
        const priorLines = new Set(old ? publicationLines(old) : [])
        const adds = !same && publicationLines(page).some(line => !priorLines.has(line))
        if (adds) addedMain.push(key)
        const priorWithSweep = sweepPages.get(key)
        if (priorWithSweep && priorWithSweep.published !== false) {
          if (publicKey(publicationPage(priorWithSweep)) === now) sameUnderSweep.push(key)
          if (adds && publicationLines(priorWithSweep).some(line => !priorLines.has(line))) exposedBySweep.push(key)
        }
      }
    }
    if (runRoot) {
      const run = runPages.get(key)
      const runShown = run && publicationPage(run)
      if (run && runShown && run.published !== false && publicKey(runShown) === now) {
        sameRun.push(key)
        // Hidden merge edits can change the stored hash without changing anything the run showed and reviewed.
        if (!entry && recorded && recorded.hash === fitText(run).hash) {
          entry = recorded
          reviewed = publicationReview(run, runShown, recorded)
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
      ...gateChecks(oldShown, publicationReview(old, oldShown, saved?.hash === oldHash ? saved : undefined, true)),
      ...carriedChecks(shown, reviewed, oldShown),
    ])) } : {}),
  })
  return [[key, { checks, always: checks.filter(c => HOLD_ALWAYS.includes(c)), liveEdit }] as const]
})
process.stdout.write(JSON.stringify({ reviews: Object.fromEntries(results), newlyVisible, comparedMain, sameMain, sameRun, needsFreshReview, addedMain, exposedBySweep, sameUnderSweep }))
