import { piece } from './pieces'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { metricPage, nameKey, POPULAR, QUALITY_THRESHOLD, slugify, STAPLE_SPECIES, TranslationSchema, type Section, type SourceId, type Translation } from '@aq/schema'
import { OTHER_LANGS, type WrittenOtherLang } from '@aq/schema/langs'
import { LlmError, type Llm } from './claude'
import { itemReviews, lastKept, logReviews, type Review } from './review-log'
import { pickSlug } from './merge'
import { steadyRead, WRITER_BAND } from './quality'
import { withTanks } from './round'
import { shopIds } from './shops'
import { sanitizeHtml } from './sanitize'

const WRITE = withTanks(readFileSync(new URL('./prompts/localize.md', import.meta.url), 'utf8'))
const REVIEW = withTanks(readFileSync(new URL('./prompts/localize-review.md', import.meta.url), 'utf8'))
const GLOSSARY = readFileSync(new URL('./prompts/localize-glossary.md', import.meta.url), 'utf8')
const GLOSSARY_REVIEW = readFileSync(new URL('./prompts/localize-glossary-review.md', import.meta.url), 'utf8')
const PLACES = readFileSync(new URL('./prompts/localize-places.md', import.meta.url), 'utf8')

/**
 * The languages the engine translates into (the language table's, served or not): how each is written, and its word for
 * an address when a page's name gives none (slugWords: as its section words, or English where those are English).
 *
 * Malay is Malaysia's written form, which shares its spelling rules and much of its grammar with Indonesian but not its
 * everyday words. Seen in Malaysian writing about the hobby: ikan hiasan, ikan laga, ikan pelaga, gupi and guppy, penternak,
 * makanan ikan, makanan hidup, akuarium, pelet, artemia, klorin, kualiti air, kedai ikan hiasan, RM with no space and a
 * decimal point (Utusan Malaysia 2021, 2024; Sinar Harian 2026); bakteria, ikan emas, "240 liter" (Wikipedia Bahasa
 * Melayu); tangki, penapisan biologi, tumbuhan hidup (akuariyom.blogspot.com); "Akuarium 3 Kaki", pam udara (mudah.my
 * listings' titles); penapis (Kamus Dewan). Where it parts from Indonesian: Utusan Malaysia, 19 Oct 2024 (jenama/merk,
 * percuma/gratis, kedai ubat/apotek, pejabat/kantor, peti ais/kulkas); the number marks: CLDR's ms locale. The rest
 * (pemanas, tukar air, kitaran nitrogen, kuarantin, kekerasan air, sarang buih, baja, cacing darah, kutu air) is standard
 * Malay no hobby page we could read confirmed: Lowyat's forum and mudah.my's listings refuse automated readers.
 */
export const TARGETS = {
  id: {
    lang: 'Indonesian (Bahasa Indonesia)', country: 'Indonesia', place: 'indonesia',
    style: `Style: natural, plain Bahasa Indonesia, friendly but not slangy, addressing the reader neutrally (no "gue/lo"). Use the words Indonesian aquarists use: akuarium, ikan hias, tanaman air, aquascape, filter, suhu, pH, kesadahan (GH), ganti air, siklus nitrogen, karantina, pakan. Decimal comma (1,5), ranges with an en dash (22–26 °C). Live and frozen foods as Indonesian shops name them: cacing darah (bloodworm), cacing sutra (tubifex), kutu air (daphnia, moina), artemia (brine shrimp), pelet, pakan serpihan (flakes). Bubble nest: sarang busa. Ich / white spot: penyakit bintik putih (white spot). Hillstream loaches and stone-clinging stream fish: hillstream loach, never a made-up "loach sungai".`,
    slugWords: { fish: 'ikan', guide: 'panduan', term: 'istilah' },
  },
  th: {
    lang: 'Thai', country: 'Thailand', place: 'thailand',
    style: `Style: natural, plain written Thai, neutral and polite without spoken particles (no ครับ/ค่ะ). Use the words Thai aquarists use: ตู้ปลา, ปลาสวยงาม, ไม้น้ำ, อุณหภูมิ, ค่า pH, ความกระด้าง (GH), เปลี่ยนน้ำ, ระบบกรอง, วงจรไนโตรเจน, กักโรค, อาหารปลา. Decimal point (1.5), ranges with an en dash (22–26 °C); units in running text the Thai way (ซม., ลิตร), the symbols °C and pH as they are. Live and frozen foods as Thai shops name them: หนอนแดง (bloodworm), ไส้เดือนน้ำ (tubifex), ไรแดง (moina, daphnia), ไรทะเล (brine shrimp, artemia), อาหารเม็ด (pellets), อาหารแผ่น (flakes). Bubble nest: หวอด.`,
    slugWords: { fish: 'fish', guide: 'guide', term: 'term' },
  },
  ms: {
    lang: 'Malay (Bahasa Melayu as written in Malaysia)', country: 'Malaysia', place: 'malaysia',
    style: `Style: natural, plain Malaysian Malay, friendly but not slangy, addressing the reader neutrally ("anda" only where needed, in lower case; no "awak", "korang" or "kamu"). This is not Indonesian: spelling and everyday words are Malaysia's. Use the words Malaysian keepers and shops use: akuarium, tangki, ikan hiasan, tumbuhan akuatik, penapis, pam udara, pemanas, aquascape, suhu, pH, kekerasan air (GH), tukar air, kitaran nitrogen, bakteria, kuarantin, makanan ikan, baja, kedai ikan hiasan, penternak. Write wang, kerana, bahawa, boleh, cuba, sahaja, betul, haiwan, kualiti, kuantiti, aktiviti, peratus, minit, ammonia, klorin; never the Indonesian uang, karena, bahwa, bisa, coba, saja, benar (for "correct"), hewan, kualitas, kuantitas, aktivitas, persen, menit, amonia, bakteri, tanaman air, ikan hias, ganti air, siklus nitrogen, karantina, kesadahan, pakan, pupuk, saringan, toko, gratis, merek. Decimal point (1.5) and comma for thousands (1,000), ranges with an en dash (22–26 °C). Metric only, in cm and liter: Malaysian shops size a tank in kaki ("akuarium 3 kaki"), but give its size in cm. Money, where a text has any, in ringgit with no space (RM25, RM3.5 juta), never Rp. Live and frozen foods as Malaysian shops name them: cacing darah (bloodworm), cacing tubifex (tubifex), kutu air (daphnia, moina), artemia (brine shrimp), pelet (pellets), flake (flakes). Betta: ikan laga or ikan pelaga, never cupang. Guppy: guppy or ikan gupi. Bubble nest: sarang buih, never sarang busa. Ich / white spot: penyakit bintik putih (white spot). Hillstream loaches and stone-clinging stream fish: hillstream loach, never a made-up word-for-word name.`,
    slugWords: { fish: 'ikan', guide: 'panduan', term: 'istilah' },
  },
} as const satisfies Record<WrittenOtherLang, { lang: string; country: string; place: string; style: string; slugWords: Record<'fish' | 'guide' | 'term', string> }>
export type TargetLang = keyof typeof TARGETS

/** Species found wild in a place (content/places id): listed under it, or under a region, river or island inside it. */
export async function nativeTo(root: string, place: string): Promise<Set<string>> {
  const parent = new Map<string, string>()
  for (const id of await readdir(join(root, 'content/places')).catch(() => [] as string[])) {
    const p = JSON.parse(await readFile(join(root, 'content/places', id, 'entity.json'), 'utf8').catch(() => '{}')) as { parent?: string }
    if (p.parent) parent.set(id, p.parent)
  }
  const within = (p: string) => { for (let at: string | undefined = p, n = 0; at && n < 10; at = parent.get(at), n++) if (at === place) return true; return false }
  const out = new Set<string>()
  for (const id of (await readdir(join(root, 'content/species'))).sort()) {
    const e = JSON.parse(await readFile(join(root, 'content/species', id, 'entity.json'), 'utf8')) as { places?: string[] }
    if ((e.places ?? []).some(within)) out.add(id)
  }
  return out
}

/**
 * The order species pages get translated in: the staples, what the country's fish shops sell (shops.ts), the most-kept
 * fish, pages a language the site serves already has (so the sites end up with the same fish), the country's own wild
 * fish, then the rest.
 */
export async function speciesOrder(root: string, lang: TargetLang, today = new Date().toISOString().slice(0, 10)): Promise<string[]> {
  const all = (await readdir(join(root, 'content/species'))).sort()
  const others = OTHER_LANGS.filter(l => l !== lang)
  const has = async (id: string) => (await readdir(join(root, 'content/species', id)).catch(() => [] as string[])).some(f => others.some(l => f === `${l}.json`))
  const elsewhere = (await Promise.all(all.map(async id => ((await has(id)) ? id : '')))).filter(Boolean)
  // Ahead of all of them (the chief of staff, 2026-11-11): pages whose English gained sections the translation lacks, then
  // the fish on Khám phá's top cards that have no page in the language yet.
  return [...new Set([...await newPartsIn(root, lang, all), ...await heroesWithout(root, lang, 'species', today), ...STAPLE_SPECIES, ...await shopIds(root, [lang]), ...POPULAR.map(slugify), ...elsewhere, ...await nativeTo(root, TARGETS[lang].place), ...all])].filter(id => all.includes(id))
}

/** Species translated part by part (their record's `parts`) whose English now has a part the translation wasn't made from. */
async function newPartsIn(root: string, lang: TargetLang, ids: string[]): Promise<string[]> {
  const state = JSON.parse(await readFile(join(root, `engine-state/localize-${lang}.json`), 'utf8').catch(() => '{}')) as Record<string, { parts?: Record<string, string> }>
  const translatable = await translatableIn(root)
  const out: string[] = []
  for (const id of ids) {
    const made = state[id]?.parts
    if (!made) continue
    const e = JSON.parse(await readFile(join(root, 'content/species', id, 'entity.json'), 'utf8').catch(() => '{}')) as { sections?: Section[] }
    if ((e.sections ?? []).some(s => s.html.trim() && !s.was && translatable(s.source) && made[`${s.key}:${s.source}`] !== partHash(s.html))) out.push(id)
  }
  return out
}

/**
 * The pages on Khám phá's top cards (content/curation.json, each week's `hero`) of this kind with no page in the language,
 * from the week showing today on, earliest week first: a language without them shows fewer than five cards.
 */
export async function heroesWithout(root: string, lang: TargetLang, kind: 'species' | 'breeds', today: string): Promise<string[]> {
  const c = JSON.parse(await readFile(join(root, 'content/curation.json'), 'utf8').catch(() => '{}')) as { weeks?: { from: string; to: string; hero?: { page: string }[] }[] }
  const weeks = (c.weeks ?? []).filter(w => w.to >= today).sort((a, b) => a.from.localeCompare(b.from))
  const ids = weeks.flatMap(w => (w.hero ?? []).map(h => h.page.split('/')).filter(([k]) => k === kind).map(([, id]) => id!))
  const missing = await Promise.all(ids.map(async id => (await readFile(join(root, 'content', kind, id, `${lang}.json`)).then(() => '', () => id))))
  return [...new Set(missing.filter(Boolean))]
}

const fill = (s: string, lang: TargetLang, species = '') =>
  s.replaceAll('{{LANG}}', TARGETS[lang].lang).replaceAll('{{COUNTRY}}', TARGETS[lang].country).replace('{{STYLE}}', TARGETS[lang].style).replace('{{SPECIES}}', species)

const SCHEMA = {
  type: 'object', required: ['name', 'altNames', 'nameConfidence', 'parts'],
  properties: {
    name: { type: 'string' }, altNames: { type: 'array', items: { type: 'string' } }, nameConfidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    parts: { type: 'array', items: { type: 'object', required: ['id', 'text'], properties: { id: { type: 'string' }, text: { type: 'string' } } } },
  },
}
type Written = { name: string; altNames: string[]; nameConfidence: 'high' | 'medium' | 'low'; parts: { id: string; text: string }[] }
const REVIEW_SCHEMA = { type: 'object', required: ['score', 'notes'], properties: { score: { type: 'number' }, notes: { type: 'array', items: { type: 'string' } } } }

/**
 * A page's name in the language: an owner-fixed name stays; else the translator's, unless another page in the language
 * already has it (two fish under one name can't be told apart, nor picked by name in the tank-mates checker), then the
 * page's name so far, then its scientific name. `taken`: the other pages' names as nameKey keys.
 */
export function localName(proposed: string, prev: { name: string; nameFixed?: boolean } | null, taken: Set<string>, scientificName: string): string {
  if (prev?.nameFixed) return prev.name
  return [proposed, prev?.name ?? ''].map(n => n.trim()).find(n => n && !taken.has(nameKey(n))) ?? scientificName
}

/** A part's English as the translation state keeps it: while a part's English has this hash, its translation was made from it. */
export const partHash = (en: string) => createHash('sha256').update(en).digest('hex').slice(0, 12)
/** New parts that scored under the bar are tried again after this, or as soon as their English changes. */
export const NEW_PARTS_RETRY_DAYS = 7
/** As much of the page's kept translation as the translator sees beside the new parts, for its names and words. */
const BESIDE_CHARS = 12_000

/**
 * One page's English parts → the language's text and names; HTML stays HTML, plain stays plain, every part present.
 * `beside`: the page's parts already translated and kept, shown so the new ones use the same names and words.
 */
async function write(llm: Llm, lang: TargetLang, species: string, parts: { id: string; en: string }[], notes: string[], model?: string, beside: { id: string; text: string }[] = []) {
  const kept = beside.map(b => `### ${b.id}\n${b.text}`).join('\n\n').slice(0, BESIDE_CHARS)
  const prompt = [
    fill(WRITE, lang, species),
    ...(notes.length ? [`A reviewer scored the previous translation low. Fix these:\n${notes.map(n => `- ${n}`).join('\n')}`] : []),
    ...(kept ? [`--- ALREADY ON THE PAGE ---\nThe page's other parts, already in ${TARGETS[lang].lang}. Use the same names and words for the same things. Don't translate them again or return them.\n\n${kept}`] : []),
    `--- PARTS ---\n${parts.map(p => `### ${p.id}\n${p.en}`).join('\n\n')}`,
  ].join('\n\n')
  const r = await llm<Written>({ system: `You translate aquarium-handbook pages into ${TARGETS[lang].lang}. Reply only with JSON.`, prompt, schema: SCHEMA, model })
  // A part may come back empty: the rules drop sales talk and bylines, and some parts are nothing else. The reviewer
  // sees it marked as left out, so a part with real content dropped scores low; a page with nothing left fails.
  const out = new Map<string, string>()
  for (const p of parts) {
    const text = r.parts.find(x => x.id === p.id)?.text.trim() ?? ''
    out.set(p.id, !text ? '' : /<[a-z]/i.test(p.en) ? sanitizeHtml(text) : text.replace(/<[^>]+>/g, '').trim())
  }
  if (![...out.values()].some(Boolean)) throw new Error('translation left out every part')
  return { ...r, parts: out }
}

/** A page's translation against its English parts (0–1, notes); a part left out is shown as such. */
export async function review(llm: Llm, lang: TargetLang, parts: { id: string; en: string }[], done: Map<string, string>) {
  const pairs = parts.map((p, i) => `### ${i + 1}\nEN:\n${p.en}\n${lang.toUpperCase()}:\n${done.get(p.id) || '(left out)'}`).join('\n\n')
  const r = await llm<{ score: number; notes: string[] }>({ system: `You are a strict English→${TARGETS[lang].lang} translation reviewer. Reply only with JSON.`, prompt: `${fill(REVIEW, lang)}\n\n${pairs.slice(0, 80_000)}`, schema: REVIEW_SCHEMA })
  return { score: Math.min(1, Math.max(0, Number(r.score) || 0)), notes: (r.notes ?? []).slice(0, 10) }
}

/** Only text whose source allows translation (its permission scope says so) is translated. */
export async function translatableIn(root: string): Promise<(source: string) => boolean> {
  const sourceInfo = JSON.parse(await readFile(join(root, 'content/sources.json'), 'utf8')) as Record<string, { permission?: { scope: string[] } }>
  return source => !!sourceInfo[source]?.permission?.scope.includes('translation')
}

/**
 * Species (or plant) pages in another site language: each section translated from its English source (entity.json),
 * with the names hobbyists in that country use, scored against the English (one retry on the reviewer's notes; the
 * better one is kept, indexable at the usual threshold). content/<kind>/<id>/<lang>.json; engine-state/localize-<lang>.json
 * (plants: localize-<lang>-plants.json) keeps each page's name confidence and the source date it was made from. Pages
 * already done are skipped unless redo.
 */
/**
 * The translator's record, written whole or not at all: a copy beside it, then a rename. One read while it's written (the
 * recheck reads it to put a page back, localize-recheck.ts) gets the last record or the new one, never half of one, and a
 * write that fails part way leaves the last record as it was (the chief of staff, 22 Nov 2026: a read of a record written
 * in place caught it half-written in #1822's run, and the page was skipped). A copy left by a run killed between the write
 * and the rename is ignored (.gitignore); each write has its own, so two at once don't take each other's.
 */
export async function writeRecord(file: string, text: string) {
  const tmp = `${file}.${process.pid}-${randomUUID().slice(0, 8)}.tmp`
  try {
    await writeFile(tmp, text)
    await rename(tmp, file)
  } catch (e) {
    await rm(tmp, { force: true }).catch(() => {}) // the write's own error is the one to see
    throw e
  }
}

export async function localizeSpecies(root: string, llm: Llm, lang: TargetLang, ids: string[], o: { redo?: boolean; model?: string; now?: () => Date; english?: (sci: string) => Promise<string>; /** Stop after this many pages made. */ limit?: number; kind?: 'species' | 'plants' } = {}) {
  const kind = o.kind ?? 'species'
  const dir = join(root, 'content', kind)
  const stateFile = join(root, `engine-state/localize-${lang}${kind === 'plants' ? '-plants' : ''}.json`)
  /**
   * `parts`: each part's English hash, as the page's translation was made from it. `failed`: new parts whose translation
   * scored under the bar, by hash, and when, so they wait NEW_PARTS_RETRY_DAYS before they are tried again.
   */
  const state = JSON.parse(await readFile(stateFile, 'utf8').catch(() => '{}')) as Record<string, { at: string; from: string; name: string; confidence: string; score: number; notes?: string[]; parts?: Record<string, string>; failed?: { at: string; parts: Record<string, string> } }>
  const taken = new Set<string>()
  const names = new Map<string, string>() // `kind/id` → nameKey of its name in this language
  // Addresses are per section: species and breeds share /ca/, plants have /cay/. Names are kept apart the same way.
  for (const k of kind === 'plants' ? ['plants'] : ['species', 'breeds']) for (const id of await readdir(join(root, 'content', k)).catch(() => [] as string[])) {
    const t = JSON.parse(await readFile(join(root, 'content', k, id, `${lang}.json`), 'utf8').catch(() => '{}')) as { slug?: string; name?: string }
    if (t.slug) taken.add(t.slug) // a page's own address in here is harmless: a page with a file keeps its address
    if (t.name) names.set(`${k}/${id}`, nameKey(t.name))
  }
  const translatable = await translatableIn(root)
  const save = async () => {
    await mkdir(join(root, 'engine-state'), { recursive: true })
    await writeRecord(stateFile, `${JSON.stringify(Object.fromEntries(Object.entries(state).sort()), null, 2)}\n`)
  }
  const report = { done: [] as string[], skipped: [] as string[], failed: [] as string[], stopped: '' }
  for (const id of ids) {
    if (report.done.length >= (o.limit ?? Infinity)) break
    const file = join(dir, id, `${lang}.json`)
    try {
      await piece(`${lang}/${id}`, async () => {
        const e = JSON.parse(await readFile(join(dir, id, 'entity.json'), 'utf8')) as { scientificName: string; family?: string; sections: Section[]; updatedAt: string }
        // Done, and made from the English as it is now: nothing to do. A page that records what each part was made from is
        // judged by its parts, so a new date on the same English costs nothing and parts waiting to be tried again come back.
        const done = await readFile(file, 'utf8').then(() => true, () => false)
        const made = state[id]?.parts
        if (!o.redo && done && !made && (state[id]?.from ?? '') >= e.updatedAt) { report.skipped.push(id); return }
        const parts = e.sections.filter(s => s.html.trim() && !s.was && translatable(s.source)).map(s => ({ id: `${s.key}:${s.source}`, en: s.html, fixed: s.fixed === true }))
        if (!parts.length) { report.skipped.push(`${id}: no English`); return }
        const at = (o.now?.() ?? new Date()).toISOString()
        // A part fixed by hand (`fixed`, in English and in each language beside it) keeps the text it has here, and is taken
        // as made from its English as it is now: no translation replaces it, part by part or a whole page.
        const here = done ? TranslationSchema.safeParse(JSON.parse(await readFile(file, 'utf8'))).data?.sections ?? {} : {}
        const held = (p: { id: string; fixed: boolean }) => p.fixed && here[p.id] !== undefined
        let changes: { prev: Translation; kept: typeof parts; due: typeof parts; still: Record<string, string> } | undefined
        if (!o.redo && done && made) {
          // The English changed, and the page knows what each part was made from: a part whose English is the same keeps its
          // text; only new and changed parts are translated and reviewed (the Writing Lead's rule, the chief of staff, 2026-11-11).
          const prev = TranslationSchema.parse(JSON.parse(await readFile(file, 'utf8')))
          const failed = state[id]?.failed
          const waiting = (p: { id: string; en: string }) => !!failed && failed.parts[p.id] === partHash(p.en) && Date.parse(at) - Date.parse(failed.at) < NEW_PARTS_RETRY_DAYS * 86_400_000
          const kept = parts.filter(p => made[p.id] === partHash(p.en) || held(p))
          const due = parts.filter(p => made[p.id] !== partHash(p.en) && !waiting(p) && !held(p))
          const still = { ...Object.fromEntries(Object.entries(made).filter(([k]) => parts.some(p => p.id === k))), ...Object.fromEntries(parts.filter(held).map(p => [p.id, partHash(p.en)])) }
          if (!due.length) {
            if (state[id]!.from !== e.updatedAt || JSON.stringify(state[id]!.parts) !== JSON.stringify(still)) {
              state[id] = { ...state[id]!, from: e.updatedAt, parts: still }
              await save()
            }
            report.skipped.push(id)
            return
          }
          changes = { prev, kept, due, still }
        }
        // The species' English name (Wikipedia's title for it) points the translator at the trade name. A fish page's text
        // may be about one strain or hybrid of it, so the name is asked for the species; a plant page is about exactly the
        // cultivar or variety it names (Anubias barteri 'Mini Coin' has its own page), so that keeps its name.
        const english = (await o.english?.(e.scientificName).catch(() => undefined)) ?? e.scientificName
        // A plant's Vietnamese page names the trade form ("Bucephalandra Silver" where the scientific name is just "sp.").
        const vi = kind === 'plants' ? (JSON.parse(await readFile(join(dir, id, 'vi.json'), 'utf8').catch(() => '{}')) as { name?: string }).name : undefined
        const species = `${e.scientificName}${e.family ? ` (family ${e.family})` : ''}${english !== e.scientificName ? `, in English "${english}"` : ''}${vi ? `, sold in Vietnam as "${vi}"` : ''}. ${kind === 'plants'
          ? 'The names are for exactly this plant: a cultivar or variety keeps its cultivar or variety name (as sellers write it, e.g. "Anubias Mini Coin"), never just the species name'
          : 'The names are for the species as a whole, never for one strain, colour form or hybrid the text may describe'}`
        if (changes) {
          const { prev, kept, due, still } = changes
          let w = await write(llm, lang, species, due, [], o.model, kept.flatMap(p => (prev.sections[p.id] ? [{ id: p.id, text: prev.sections[p.id]! }] : [])))
          let r = await steadyRead(() => review(llm, lang, due, w.parts), WRITER_BAND)
          const tries = [r]
          if (r.score < QUALITY_THRESHOLD) {
            const again = await write(llm, lang, species, due, r.notes, o.model, kept.flatMap(p => (prev.sections[p.id] ? [{ id: p.id, text: prev.sections[p.id]! }] : [])))
            const r2 = await steadyRead(() => review(llm, lang, due, again.parts), WRITER_BAND)
            tries.push(r2)
            if (r2.score > r.score) { w = again; r = r2 }
          }
          if (r.score < QUALITY_THRESHOLD) {
            // Under the bar: the new parts stay off the page, which keeps its text and score; a changed part keeps its old text.
            state[id] = { ...state[id]!, from: e.updatedAt, parts: still, failed: { at, parts: Object.fromEntries(due.map(p => [p.id, partHash(p.en)])) } }
            await save()
            await logReviews(root, 'localize', { id: `${kind}/${id}`, lang }, tries, undefined, o.now ? { now: o.now() } : {})
            report.failed.push(`${id}: new parts under the bar (${r.score}), the page keeps its text`)
            return
          }
          // Each source keeps its own score: a source with new parts takes the lower of its old score and theirs.
          const sections: Record<string, string> = { ...Object.fromEntries(Object.entries(prev.sections).filter(([k]) => parts.some(p => p.id === k))), ...Object.fromEntries(due.filter(p => w.parts.get(p.id)).map(p => [p.id, w.parts.get(p.id)!])) }
          // An older read's part stays while one of its source's new parts still waits (old-parts.ts).
          for (const o of e.sections.filter(x => x.was)) {
            const k = `${o.key}:${o.source}`, text = prev.sections[k]
            if (text && parts.some(p => p.id.endsWith(`:${o.source}`) && !sections[p.id])) sections[k] = text
          }
          const newSources = new Set(due.map(p => p.id.split(':')[1]!))
          const bySource = Object.fromEntries([...new Set(parts.map(p => p.id.split(':')[1]!))].flatMap(src => {
            const old = prev.quality.bySource?.[src as SourceId]
            if (!newSources.has(src)) return old === undefined ? [] : [[src, old]]
            return [[src, old === undefined || !kept.some(p => p.id.endsWith(`:${src}`)) ? r.score : Math.min(old, r.score)]]
          }))
          const score = Math.min(...Object.values(bySource))
          const t = TranslationSchema.parse(metricPage({ ...prev, sections, quality: { ...prev.quality, score, indexable: score >= QUALITY_THRESHOLD, bySource } }, lang))
          await writeFile(file, `${JSON.stringify(t, null, 2)}\n`)
          await logReviews(root, 'localize', { id: `${kind}/${id}`, lang }, tries, r, o.now ? { now: o.now() } : {})
          state[id] = { at: at.slice(0, 10), from: e.updatedAt, name: prev.name, confidence: state[id]!.confidence, score, notes: r.notes, parts: { ...still, ...Object.fromEntries(due.map(p => [p.id, partHash(p.en)])) } }
          await save()
          report.done.push(`${id}: ${prev.name} (new parts ${due.length}, ${r.score})`)
          return
        }
        // A redo starts from what the last review of the page on the site found, when it was under the bar.
        const before = o.redo ? await lastKept(root, { id: `${kind}/${id}`, lang }, ['localize']) : undefined
        let w = await write(llm, lang, species, parts, before && before.score < QUALITY_THRESHOLD ? before.notes : [], o.model)
        let r = await steadyRead(() => review(llm, lang, parts, w.parts), WRITER_BAND)
        const tries = [r]
        if (r.score < QUALITY_THRESHOLD) {
          const again = await write(llm, lang, species, parts, r.notes, o.model)
          const r2 = await steadyRead(() => review(llm, lang, parts, again.parts), WRITER_BAND)
          tries.push(r2)
          if (r2.score > r.score) { w = again; r = r2 }
        }
        // A passing translation isn't replaced by a whole-page one under the bar (18 pages were, 10 Nov): it stays, and the
        // parts it lacks wait as new parts. Its parts are taken as made from today's English, which the page doesn't record.
        const had = done && !o.redo ? TranslationSchema.safeParse(JSON.parse(await readFile(file, 'utf8'))) : undefined
        if (had?.success && had.data.quality.indexable && r.score < QUALITY_THRESHOLD) {
          const has = (p: { id: string }) => had.data.sections[p.id] !== undefined
          state[id] = {
            at: at.slice(0, 10), from: e.updatedAt, name: had.data.name, confidence: state[id]?.confidence ?? w.nameConfidence, score: had.data.quality.score, notes: [],
            parts: Object.fromEntries(parts.filter(has).map(p => [p.id, partHash(p.en)])), failed: { at, parts: Object.fromEntries(parts.filter(p => !has(p)).map(p => [p.id, partHash(p.en)])) },
          }
          await save()
          await logReviews(root, 'localize', { id: `${kind}/${id}`, lang }, tries, undefined, o.now ? { now: o.now() } : {})
          report.failed.push(`${id}: the whole page again was under the bar (${r.score}), the page keeps its text`)
          return
        }
        // A page keeps its address once made (a redo never moves it); Thai script has no Latin slug, so Thai pages are
        // addressed by the scientific name, and so is the second of two pages with one name.
        const prev = JSON.parse(await readFile(file, 'utf8').catch(() => 'null')) as { slug: string; name: string; altNames: string[]; nameFixed?: boolean } | null
        const name = localName(w.name, prev, new Set([...names].filter(([k]) => k !== `${kind}/${id}`).map(([, n]) => n)), e.scientificName)
        const named = lang !== 'th' && slugify(name) ? pickSlug(name, '', new Set()) : ''
        const slug = prev?.slug ?? (named && !taken.has(named) ? named : pickSlug(e.scientificName, lang, taken))
        taken.add(slug)
        const sources = [...new Set(e.sections.filter(s => translatable(s.source)).map(s => s.source))]
        // The translator's name, when another page has it, stays findable as another name; an owner-fixed page keeps its own.
        const fresh = [...new Set([w.name, ...w.altNames].map(n => n.trim()).filter(n => n && n !== name))].slice(0, 5)
        const t = TranslationSchema.parse(metricPage({
          slug, name, altNames: [...new Set([...(prev?.nameFixed ? prev.altNames : []), ...fresh])].filter(n => n !== name),
          sections: Object.fromEntries(parts.filter(p => held(p) || w.parts.get(p.id)).map(p => [p.id, held(p) ? here[p.id]! : w.parts.get(p.id)!])),
          quality: { score: r.score, indexable: r.score >= QUALITY_THRESHOLD, bySource: Object.fromEntries(sources.map(s => [s, r.score])) },
          ...(prev?.nameFixed ? { nameFixed: true } : {}),
        }, lang))
        names.set(`${kind}/${id}`, nameKey(name))
        await writeFile(file, `${JSON.stringify(t, null, 2)}\n`)
        await logReviews(root, 'localize', { id: `${kind}/${id}`, lang }, tries, r, o.now ? { now: o.now() } : {})
        state[id] = { at: at.slice(0, 10), from: e.updatedAt, name, confidence: w.nameConfidence, score: r.score, notes: r.notes, parts: Object.fromEntries(parts.map(p => [p.id, partHash(p.en)])) }
        await save() // after every page: a stopped batch doesn't redo what it finished
        report.done.push(`${id}: ${name} (${w.nameConfidence}, ${r.score})`)
      })
    } catch (err) {
      if (err instanceof LlmError) { report.stopped = `${id}: ${err.message}`; break }
      report.failed.push(`${id}: ${(err as Error).message.slice(0, 200)}`)
    }
  }
  await save()
  return report
}

const GLOSSARY_SCHEMA = {
  type: 'object', required: ['terms'],
  properties: { terms: { type: 'array', items: { type: 'object', required: ['id', 'name', 'altNames', 'definition'], properties: { id: { type: 'string' }, name: { type: 'string' }, altNames: { type: 'array', items: { type: 'string' } }, definition: { type: 'string' } } } } },
}
type Term = { id: string; name: string; altNames: string[]; definition: string }

/**
 * Glossary terms in another site language, written from the Vietnamese entry (AquaTome's own text) and the English
 * term, in batches; each batch scored (one retry on the reviewer's notes). content/glossary/<id>/<lang>.json; Thai
 * terms are addressed by the English term. A term the reply leaves out is not written (asked again next time); terms
 * already done are skipped unless redo, and a redo keeps the address.
 */
export async function localizeGlossary(root: string, llm: Llm, lang: TargetLang, o: { redo?: boolean; model?: string; batch?: number; /** Only these terms. */ only?: string[] } = {}) {
  const dir = join(root, 'content/glossary')
  const taken = new Set<string>()
  const todo: { id: string; en: string; latin?: string; vi: { name: string; definition?: string }; slug?: string; linkNames?: string[] }[] = []
  for (const id of (await readdir(dir)).sort()) {
    const prev = JSON.parse(await readFile(join(dir, id, `${lang}.json`), 'utf8').catch(() => 'null')) as { slug: string; linkNames?: string[] } | null
    if (prev) taken.add(prev.slug)
    if ((prev && !o.redo) || (o.only && !o.only.includes(id))) continue
    const e = JSON.parse(await readFile(join(dir, id, 'entity.json'), 'utf8')) as { en: string; latin?: string }
    const vi = JSON.parse(await readFile(join(dir, id, 'vi.json'), 'utf8')) as { name: string; definition?: string }
    todo.push({ id, en: e.en, latin: e.latin, vi, slug: prev?.slug, ...(prev?.linkNames?.length ? { linkNames: prev.linkNames } : {}) })
  }
  const report = { done: [] as string[], failed: [] as string[], stopped: '', /** Each batch's score and the reviewer's notes. */ reviews: [] as string[] }
  // Small batches: a batch is scored by its worst entry, so one bad term holds back only a few good ones.
  const size = o.batch ?? 8
  for (let i = 0; i < todo.length; i += size) {
    const batch = todo.slice(i, i + size)
    const terms = batch.map(x => `### ${x.id}\nEnglish: ${x.en}${x.latin ? ` (${x.latin})` : ''}\nVietnamese: ${x.vi.name}: ${x.vi.definition ?? ''}`).join('\n\n')
    const write = (notes: string[]) => llm<{ terms: Term[] }>({
      system: `You write an aquarium-handbook glossary in ${TARGETS[lang].lang}. Reply only with JSON.`, schema: GLOSSARY_SCHEMA, model: o.model,
      prompt: [fill(GLOSSARY, lang), ...(notes.length ? [`A reviewer scored the previous entries low. Fix these:\n${notes.map(n => `- ${n}`).join('\n')}`] : []), `--- TERMS ---\n${terms}`].join('\n\n'),
    })
    const review = async (w: { terms: Term[] }) => {
      const pairs = batch.map(x => { const t = w.terms.find(y => y.id === x.id); return `### ${x.id}\nEN: ${x.en}\nVI: ${x.vi.name}: ${x.vi.definition ?? ''}\n${lang.toUpperCase()}: ${t ? `${t.name}: ${t.definition}` : '(left out)'}` }).join('\n\n')
      const r = await llm<{ score: number; notes: string[] }>({ system: `You are a strict Vietnamese→${TARGETS[lang].lang} reviewer of an aquarium glossary. Reply only with JSON.`, prompt: `${fill(GLOSSARY_REVIEW, lang)}\n\n${pairs}`, schema: REVIEW_SCHEMA })
      return { score: Math.min(1, Math.max(0, Number(r.score) || 0)), notes: (r.notes ?? []).slice(0, 10) }
    }
    try {
      // A redo starts from what the last reviews of these terms on the site found, when they were under the bar.
      const before = o.redo ? (await Promise.all(batch.map(x => lastKept(root, { id: `glossary/${x.id}`, lang }, ['glossary'])))).filter(t => !!t && t.score < QUALITY_THRESHOLD).flatMap(t => t!.notes) : []
      let w = await write([...new Set(before)])
      let r = await steadyRead(() => review(w), WRITER_BAND)
      const tries = [r]
      if (r.score < QUALITY_THRESHOLD) {
        const again = await write(r.notes)
        const r2 = await steadyRead(() => review(again), WRITER_BAND)
        tries.push(r2)
        if (r2.score > r.score) { w = again; r = r2 }
      }
      report.reviews.push(`${batch[0]!.id}…: ${r.score}${r.notes.length ? `\n  - ${r.notes.join('\n  - ')}` : ''}`)
      for (const x of batch) {
        const got = w.terms.find(t => t.id === x.id)
        const name = got?.name.trim() ?? ''
        const definition = got?.definition.replace(/<[^>]+>/g, '').trim() ?? ''
        if (!name || !definition) { report.failed.push(`${x.id}: left out`); continue }
        const slug = x.slug ?? pickSlug(lang === 'th' || !slugify(name) ? x.en : name, TARGETS[lang].slugWords.term, taken)
        taken.add(slug)
        // A redo keeps the term's link phrases, which are never its other names (the chief of staff, 18 Nov 2026).
        const links = new Set((x.linkNames ?? []).map(n => n.toLowerCase()))
        const t = TranslationSchema.parse({
          slug, name, altNames: [...new Set(got!.altNames.map(n => n.trim()).filter(n => n && n !== name && !links.has(n.toLowerCase())))].slice(0, 4),
          ...(x.linkNames?.length ? { linkNames: x.linkNames } : {}), sections: {}, definition,
          quality: { score: r.score, indexable: r.score >= QUALITY_THRESHOLD },
        })
        await writeFile(join(dir, x.id, `${lang}.json`), `${JSON.stringify(t, null, 2)}\n`)
        // The batch's score is each term's; its notes, the ones about this term or none in particular.
        const mine = itemReviews(tries, r, batch.map(y => [y.id, y.en, y.vi.name, w.terms.find(t => t.id === y.id)?.name ?? '']), batch.indexOf(x))
        await logReviews(root, 'glossary', { id: `glossary/${x.id}`, lang }, mine.tries, mine.kept)
        report.done.push(x.id)
      }
    } catch (err) {
      if (err instanceof LlmError) { report.stopped = (err as Error).message; break }
      report.failed.push(...batch.map(x => `${x.id}: ${(err as Error).message.slice(0, 200)}`))
    }
  }
  // The site links a term's names wherever they appear in running text: other names are kept only when they can't be
  // an everyday word (several words, or an abbreviation such as NH3, dGH) and no other term has them, as a name or a link phrase.
  const files = (await readdir(dir)).map(id => join(dir, id, `${lang}.json`))
  const all = (await Promise.all(files.map(f => readFile(f, 'utf8').then(s => ({ f, t: JSON.parse(s) as { name: string; altNames: string[]; linkNames?: string[] } }), () => null)))).filter(x => x !== null)
  const uses = new Map<string, number>()
  for (const { t } of all) for (const n of new Set([t.name, ...t.altNames, ...(t.linkNames ?? [])].map(n => n.toLowerCase()))) uses.set(n, (uses.get(n) ?? 0) + 1)
  const linkable = (n: string) => (/\s/.test(n.trim()) || /[A-Z].*[A-Z0-9]|\d/.test(n)) && uses.get(n.toLowerCase()) === 1
  for (const { f, t } of all) {
    const kept = t.altNames.filter(linkable)
    if (kept.length !== t.altNames.length) await writeFile(f, `${JSON.stringify({ ...t, altNames: kept }, null, 2)}\n`)
  }
  return report
}

const PLACES_SCHEMA = { type: 'object', required: ['places'], properties: { places: { type: 'array', items: { type: 'object', required: ['id', 'name'], properties: { id: { type: 'string' }, name: { type: 'string' } } } } } }
const VIETNAMESE = /[ạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹđơư]/i

/** A place's line for the writer and the reviewer: its id, kind, where it is and its Vietnamese name. */
export async function placeLine(dir: string, id: string): Promise<{ id: string; line: string }> {
  const e = JSON.parse(await readFile(join(dir, id, 'entity.json'), 'utf8')) as { kind: string; parent?: string; countries?: string[] }
  const vi = JSON.parse(await readFile(join(dir, id, 'vi.json'), 'utf8').catch(() => '{}')) as { name?: string }
  const where = e.parent ?? e.countries?.join(', ')
  return { id, line: `### ${id} (${e.kind}${where ? `, in ${where}` : ''}): ${vi.name ?? id}` }
}

/** A batch of place names in the language, as an atlas there writes them (0–1; notes: the wrong ones, quoted). */
export async function reviewPlaces(llm: Llm, lang: TargetLang, batch: { id: string; line: string }[], named: Map<string, string>): Promise<Review> {
  const r = await llm<{ score: number; notes: string[] }>({
    system: `You check ${TARGETS[lang].lang} place names. Reply only with JSON.`, schema: REVIEW_SCHEMA,
    prompt: `Score 0–1 how correct these ${TARGETS[lang].lang} place names are, as an atlas in ${TARGETS[lang].country} writes them (1.0 all right; below 0.75 any wrong place, or a name not in ${TARGETS[lang].lang}). notes: the wrong ones, quoted.\n\n${batch.map(x => `${x.line} → ${named.get(x.id) || '(none)'}`).join('\n')}`,
  })
  return { score: Math.min(1, Math.max(0, Number(r.score) || 0)), notes: (r.notes ?? []).slice(0, 10) }
}

/**
 * Place names (continents, countries, rivers, regions) in another site language, in batches, each batch checked once by
 * a reviewer. content/places/<id>/<lang>.json (addressed by the place's id, as in Vietnamese). A place left without a
 * name, or given a Vietnamese one, is not written (asked again next time); places already done are skipped unless redo.
 */
export async function localizePlaces(root: string, llm: Llm, lang: TargetLang, o: { redo?: boolean; model?: string; batch?: number } = {}) {
  const dir = join(root, 'content/places')
  const todo: { id: string; line: string }[] = []
  for (const id of (await readdir(dir)).sort()) {
    if (!o.redo && (await readFile(join(dir, id, `${lang}.json`), 'utf8').then(() => true, () => false))) continue
    todo.push(await placeLine(dir, id))
  }
  const report = { done: [] as string[], failed: [] as string[], stopped: '', reviews: [] as string[] }
  const size = o.batch ?? 100
  for (let i = 0; i < todo.length; i += size) {
    const batch = todo.slice(i, i + size)
    try {
      const w = await llm<{ places: { id: string; name: string }[] }>({ system: `You name places in ${TARGETS[lang].lang}. Reply only with JSON.`, schema: PLACES_SCHEMA, model: o.model, prompt: `${fill(PLACES, lang)}\n\n--- PLACES ---\n${batch.map(x => x.line).join('\n')}` })
      const named = new Map(w.places.map(p => [p.id, p.name.trim()]))
      const checked = await steadyRead(() => reviewPlaces(llm, lang, batch, named), WRITER_BAND)
      const score = checked.score
      report.reviews.push(`${batch[0]!.id}…: ${score}${checked.notes.length ? `\n  - ${checked.notes.join('\n  - ')}` : ''}`)
      for (const x of batch) {
        const name = named.get(x.id) ?? ''
        if (!name || VIETNAMESE.test(name)) { report.failed.push(`${x.id}: no name`); continue }
        const t = TranslationSchema.parse({ slug: x.id, name, altNames: [], sections: {}, quality: { score, indexable: score >= QUALITY_THRESHOLD } })
        await writeFile(join(dir, x.id, `${lang}.json`), `${JSON.stringify(t, null, 2)}\n`)
        // The batch's score is each place's; its notes, the ones about this place or none in particular.
        const mine = itemReviews([checked], checked, batch.map(y => [y.id, y.line.replace(/^### [^:]*: /, ''), named.get(y.id) ?? '']), batch.indexOf(x))
        await logReviews(root, 'places', { id: `places/${x.id}`, lang }, mine.tries, mine.kept)
        report.done.push(x.id)
      }
    } catch (err) {
      if (err instanceof LlmError) { report.stopped = (err as Error).message; break }
      report.failed.push(...batch.map(x => `${x.id}: ${(err as Error).message.slice(0, 200)}`))
    }
  }
  return report
}
