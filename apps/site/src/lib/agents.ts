import { createHash } from 'node:crypto'
import { LANG, LANGS, OTHER_LANGS, homeOf, type Lang } from '@aq/schema/langs'
import { APP_STATE } from './app'
import { localizePath, served, translator } from './i18n'

// Agent discovery: /llms.txt, /openapi.json and an agent skill (served with its index under /.well-known/agent-skills/).
// /.well-known/api-catalog and the homepage Link header live in the Worker (they need a content type / header).

const ENGLISH_NAME: Record<Lang, string> = { vi: 'Vietnamese', id: 'Indonesian', th: 'Thai', ms: 'Malay' }
const joinList = (items: string[], conj: 'and' | 'or') =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} ${conj} ${items.at(-1)}`
const LANGUAGES_AND = joinList(LANGS.map(l => ENGLISH_NAME[l]), 'and')
const LANGUAGES_OR = joinList(LANGS.map(l => ENGLISH_NAME[l]), 'or')
const OTHER_LANGUAGES_OR = joinList(OTHER_LANGS.map(l => ENGLISH_NAME[l]), 'or')
const OTHER_PREFIXES = OTHER_LANGS.map(l => `\`${LANG[l].prefix}/\``).join(', ')
const OTHER_OPENAPI = OTHER_LANGS.map(l => `${ENGLISH_NAME[l]} under ${LANG[l].prefix.slice(1)}/`).join(', ')

const SECTIONS = [
  ['/ca/', 'Loài cá', 'fish, shrimp and snail profiles: water parameters, size, temperament, care, breeding'],
  ['/cay/', 'Cây', 'aquarium plant profiles'],
  ['/huong-dan/', 'Hướng dẫn', 'guides: tank setup, care, breeding, planting'],
  ['/video/', 'Video hướng dẫn', 'video guides: aquascaping, tank setup, plant and fish care tutorials with Vietnamese subtitles and chapter links'],
  ['/thiet-bi/', 'Thiết bị', 'equipment: tanks, filters, heaters, lights, food'],
  ['/cong-cu/', 'Công cụ', 'tools: an index of every tool, and the substrate, heater wattage and fertiliser dose calculators'],
  ['/cong-cu/nhan-dien-ca/', 'Đây là cá gì?', 'identify aquarium fish, shrimp, snails and aquatic plants from a photo: species name, variety and care profile in AquaTome'],
  ['/cong-cu/nuoi-chung/', 'Nuôi chung được không? Thả bao nhiêu con?', 'tank-mates and stocking checker: up to 6 species, whether they can share a tank, and how full the tank would be; ?ca=<slug>:<count>,…&l=&w=&h= in cm'],
  ['/cong-cu/the-tich-be/', 'Bể bao nhiêu lít?', 'tank volume for 12 tank shapes (litres, US gallons), real water volume, weight and front glass thickness; ?hinh=<shape>&l=&w=&h= in cm'],
  ['/cong-cu/du-toan-be/', 'Set một bể hết bao nhiêu tiền?', 'whole-setup budget: each part (tank, stand, filter, heater or fan, light, substrate, CO2, test kits, smart plugs) as a VND price range from Vietnamese shops\' list prices, by tank size and tier, and a month\'s electricity (Vietnam, Indonesia, Thailand tariffs), CO2, fertiliser and food; ?co=<l>x<w>x<h>&muc=tiet-kiem|tam-trung|cao-cap&co2=1&tm=1&nuoc=vn|id|th'],
  ['/cong-cu/den-chihiros/', 'Đèn Chihiros', 'control a Chihiros LED light from the browser over Web Bluetooth (Chrome or Edge on Android and computers): daily on/off schedule with sunrise and sunset ramp, brightness per colour channel, clock sync; planted-tank presets'],
  ['/cong-cu/be-cua-toi/', 'Bể của tôi', 'free browser tank journal: save tank dimensions, substrate, fish, plants, notes and Chihiros light schedules locally without an account'],
  ['/thuat-ngu/', 'Thuật ngữ', 'glossary of aquarium terms'],
  ...(APP_STATE === 'on' ? [['/ung-dung/', 'Ứng dụng AquaTome', 'the free iPhone and iPad app (iOS 17+): the handbook readable offline, saved tanks, Chihiros lights over Bluetooth, Smart Life (Tuya) power strips with the reader\'s own Tuya keys']] as const : []),
] as const

const LANGUAGE_SECTIONS = [
  ['/vi/ca/', 'Loài cá'],
  ['/vi/cay/', 'Cây'],
  ['/vi/huong-dan/', 'Hướng dẫn'],
  ['/vi/thiet-bi/', 'Thiết bị'],
  ['/vi/cong-cu/', 'Công cụ'],
  ['/vi/thuat-ngu/', 'Thuật ngữ'],
] as const

export function llmsTxt(site: string): string {
  const u = (p: string) => new URL(p, site).href
  const languages = LANGS.map(lang => {
    const t = translator(lang)
    const links = LANGUAGE_SECTIONS.filter(([path]) => served(lang, path))
      .map(([path, title]) => `[${t(title)}](${u(localizePath(lang, path))})`)
    return `- [${LANG[lang].name}](${u(homeOf(lang))}): ${links.join(', ')}`
  })
  return `# AquaTome

> Cẩm nang cá cảnh & thủy sinh — an aquarium handbook in ${LANGUAGES_AND}. Each profile
> credits the specialist sources it draws on. Care notes include local climate guidance where available.

Every page is also available as Markdown: send \`Accept: text/markdown\` to the page URL. All page URLs are in the sitemaps listed at ${u('/sitemap.xml')}.

## Languages

${languages.join('\n')}

## Vietnamese sections and tools

${SECTIONS.map(([p, name, what]) => `- [${name}](${u(p)}): ${what}`).join('\n')}

## For agents

- [API catalog](${u('/.well-known/api-catalog')}): machine-readable list of the site's read endpoints
- [OpenAPI description](${u('/openapi.json')})
- [Agent skill: look up species care](${u('/.well-known/agent-skills/aquatome-species/SKILL.md')})
`
}

export const SKILL_NAME = 'aquatome-species'
export const SKILL_DESCRIPTION = `Look up aquarium fish, shrimp, snail and plant care (water parameters, size, temperament, tank mates) on AquaTome, in ${LANGUAGES_AND}.`

export const skillMd = (site: string) => {
  const u = (p: string) => new URL(p, site).href
  const entries = LANGS.map(lang =>
    `- ${ENGLISH_NAME[lang]} (${LANG[lang].name}, ${u(homeOf(lang))}): species ${u(localizePath(lang, '/vi/ca/'))}, plants ${u(localizePath(lang, '/vi/cay/'))}, tank mates ${u(localizePath(lang, '/vi/cong-cu/nuoi-chung/'))}`)
  return `---
name: ${SKILL_NAME}
description: ${SKILL_DESCRIPTION}
---

# Look up species care on AquaTome

AquaTome (${u('/')}) is a multilingual aquarium handbook in ${LANGUAGES_AND}; scientific names are in Latin.

## Find a page

${entries.join('\n')}
- Each Vietnamese species profile is \`/ca/<slug>/\`; slugs are the Vietnamese common name without diacritics (for example \`ca-neon-xanh\` for cá neon xanh, the neon tetra Paracheirodon innesi). Other languages use localized paths under their prefix (${OTHER_PREFIXES}).
- Every page URL is in the sitemaps listed at ${u('/sitemap.xml')}, one per kind of page; search them or a language's species list for a common or scientific name.

## Read a page

Request the page URL with \`Accept: text/markdown\` to get Markdown instead of HTML. The front matter has \`title\`,
\`description\`, \`url\` and \`lang\` (plus \`image\` when present); the body starts with a fact list (\`- **Nhiệt độ:** 23–26°C\`,
\`pH\`, \`Độ cứng (dGH)\`, \`Kích thước\`, \`Độ khó\`), then care sections (such as water, local climate guidance and tank mates)
and the credited sources.

## Check tank mates and stocking

Link a person to a language's tank-mates tool (for example ${u('/cong-cu/nuoi-chung/')}?ca=<slug>:<count>,<slug>:<count>,
up to 6 species; the count is optional) to see whether species can share a tank (overlapping temperature, pH and
hardness, size and temperament) and how full the tank would be. Each \`<slug>\` must be that language's own species slug
from its species list above (for example \`ca-neon-xanh\` on the ${ENGLISH_NAME.vi} tool, or the localized species slug on
${OTHER_LANGUAGES_OR}). Add \`&l=<cm>&w=<cm>&h=<cm>\` for the tank size (default 60 × 30 × 36 cm).

## Rules

- Cite the page URL when you use its content; each page names the original source it was translated from.
- Don't follow \`/go/\` links (shop redirects, disallowed in robots.txt).
`
}

export const sha256 = (s: string) => `sha256:${createHash('sha256').update(s).digest('hex')}`

export const skillsIndex = (site: string) => ({
  $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
  skills: [{ name: SKILL_NAME, type: 'skill-md', description: SKILL_DESCRIPTION, url: new URL(`/.well-known/agent-skills/${SKILL_NAME}/SKILL.md`, site).href, digest: sha256(skillMd(site)) }],
})

export const openApi = (site: string) => ({
  openapi: '3.1.0',
  info: { title: 'AquaTome content', version: '1.0.0', description: `Read-only access to AquaTome pages (aquarium handbook in ${LANGUAGES_AND}).` },
  servers: [{ url: new URL('/', site).href.replace(/\/$/, '') }],
  paths: {
    '/{path}/': {
      get: {
        summary: `A page (species, plant, guide, equipment, tool, glossary…) in ${LANGUAGES_OR} as HTML, or Markdown with Accept: text/markdown`,
        parameters: [{ name: 'path', in: 'path', required: true, schema: { type: 'string' }, description: `Page path without leading or trailing slash (${ENGLISH_NAME.vi} at root; ${OTHER_OPENAPI})`, example: 'ca/ca-dia' }],
        responses: { 200: { description: 'The page', content: { 'text/markdown': {}, 'text/html': {} } } },
      },
    },
    '/sitemap.xml': { get: { summary: 'The index of the sitemaps, one per kind of page, that list every page URL', responses: { 200: { description: 'Sitemap index', content: { 'application/xml': {} } } } } },
    '/llms.txt': { get: { summary: 'Site overview for language models', responses: { 200: { description: 'llms.txt', content: { 'text/plain': {} } } } } },
    '/.well-known/agent-skills/index.json': { get: { summary: 'Index of agent skills published by AquaTome with SHA-256 digests', responses: { 200: { description: 'Agent skills index', content: { 'application/json': {} } } } } },
  },
})
