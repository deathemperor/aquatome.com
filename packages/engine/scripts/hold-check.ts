/**
 * A pull request's check (ci.yml, the chief of staff, 19 Dec 2026): a guide's hold taken off by hand, or a guide's new
 * language file put out with no hold, goes only at a text a reader read whole for the safety edge, as the gate's own release
 * does (src/hold-check.ts). Run in the checkout of the PR's head merged into main, naming the commit it merges into:
 *
 *   pnpm --filter @aq/engine exec tsx scripts/hold-check.ts <the base commit>
 */
import { execFileSync } from 'node:child_process'
import { holdCheck, holdCheckReport } from '../src/hold-check'

const base = process.argv[2]
if (!base) { console.error('usage: hold-check.ts <the commit the pull request merges into>'); process.exit(2) }
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
const { out, err, code } = holdCheckReport(await holdCheck(root, base))
for (const l of out) console.log(l)
for (const l of err) console.error(l)
process.exit(code)
