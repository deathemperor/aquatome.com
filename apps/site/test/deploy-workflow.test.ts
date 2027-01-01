import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const yml = readFileSync(new URL('../../../.github/workflows/deploy.yml', import.meta.url), 'utf8')

// 10 Nov: three deploys in a row reached the job's 30 minutes with every check passed and the upload still to do. GitHub
// calls a job over its limit "cancelled", as it does a run replaced in the queue, so nothing was reported and nothing went
// live for hours. A step over its own limit fails the run, and a failed run is reported.
// 11 Nov: the static build, not the browser checks, is what fills the step. A long run was near 28 minutes and still
// rising, so the floor is 60 minutes. That is a stopgap of about two weeks, not a faster build. The checks are unchanged.
test('a deploy that runs too long fails rather than being cancelled: its long step has its own limit, inside the job\'s', () => {
  const job = Number(/^ {4}timeout-minutes: (\d+)/m.exec(yml)?.[1])
  const limit = (name: string) => Number(new RegExp(`name: ${name}[^\\n]*\\n\\s+timeout-minutes: (\\d+)`).exec(yml)?.[1])
  const build = limit('Build the real site'), upload = limit('Upload it to Cloudflare')
  expect(build, 'the step\'s limit; a long real-site build was near 28 minutes on 11 Nov and still rising').toBeGreaterThanOrEqual(60)
  expect(upload, 'the upload has a limit of its own, so a long build can\'t take its time').toBeGreaterThanOrEqual(5)
  expect(job, 'the job\'s limit leaves every step its time').toBeGreaterThanOrEqual(build + upload + 10)
})

// 31 Dec: the site's files go to the uploads bucket after the new version is live, so the job keeps the load's 20 minutes.
// 2 Jan: 25, for a budget of 18 minutes: the 13,782 files a deploy had left needed about 790 s of the 840 before.
test('the files\' load runs after the upload, on main, with a limit of its own the job leaves room for', () => {
  const job = Number(/^ {4}timeout-minutes: (\d+)/m.exec(yml)?.[1])
  const limit = (name: string) => Number(new RegExp(`name: ${name}[^\\n]*\\n(?:\\s+(?:id|if|continue-on-error): [^\\n]*\\n)*\\s+timeout-minutes: (\\d+)`).exec(yml)?.[1])
  const load = yml.indexOf('node scripts/site-files-load.ts put && node scripts/site-files-load.ts delete')
  expect(load).toBeGreaterThan(yml.indexOf('scripts/deploy.sh upload'))
  expect(limit('Load the site\'s files into the bucket')).toBe(25)
  expect(job).toBeGreaterThanOrEqual(limit('Build the real site') + limit('Upload it to Cloudflare') + 25 + 10)
  const step = yml.slice(yml.lastIndexOf('      - name:', load), load)
  expect(step).toContain("if: github.ref == 'refs/heads/main'")
  expect(step).toContain('AB_DASH_TOKEN: ${{ secrets.AB_DASH_TOKEN }}')
  // 1 Jan: the load can't fail the run (the version is live, the static copies answer), and nothing up to the upload
  // takes that from it: a failed upload, or a step before it, still ends the run red.
  expect(step).toContain('continue-on-error: true')
  expect(yml.slice(0, yml.indexOf('run: scripts/deploy.sh upload'))).not.toContain('continue-on-error')
  expect(step).toContain('id: files')
  expect(step).toContain('SITE_FILES_REPORT: ${{ runner.temp }}/site-files')
  // A group cut on purpose by over a fifth loads only in a run started by hand that asks for it.
  expect(step).toContain("SITE_FILES_SHRINK: ${{ inputs.files_shrink && 'yes' || '' }}")
  // The load stops sending at 18 minutes, inside the step's 25, so a long load goes on in the next deploy,
  // and at 22 and a half the step's own hard stop ends it as a plain failure, inside its 25.
  expect(yml).toContain("export SITE_FILES_UNTIL=$(( $(date +%s) + 1080 ))\n          timeout -k 15 1350 sh -c 'node scripts/site-files-load.ts put && node scripts/site-files-load.ts delete'")
  expect(1350 + 15).toBeLessThan(limit('Load the site\'s files into the bucket') * 60)
  // A request in flight at the budget may take four tries of 60 s with 2, 4 and 8 s between: the hard stop leaves them room.
  expect(1350 - 1080).toBeGreaterThanOrEqual(4 * 60 + 2 + 4 + 8)
  // The next step says what the load did, as an annotation, whether it ended or failed, and can't fail itself.
  const say = yml.slice(yml.indexOf('      - name: Say what the load did'), yml.indexOf('      - name: Keep the browser checks'))
  expect(yml.indexOf('      - name: Say what the load did')).toBeGreaterThan(load)
  expect(say).toContain("if: steps.files.outcome == 'success' || steps.files.outcome == 'failure'")
  expect(say).toContain('REPORT: ${{ runner.temp }}/site-files')
  expect(say).toContain(`put=$(cat "$REPORT.put" 2>/dev/null || echo`)
  expect(say).toContain(`del=$(cat "$REPORT.delete" 2>/dev/null || echo`)
  expect(say).toContain('echo "::$level title=Site files::')
  expect(yml).toMatch(/workflow_dispatch:\n {4}inputs:\n {6}files_shrink:\n[^\n]*\n {8}type: boolean\n {8}default: false/)
})
