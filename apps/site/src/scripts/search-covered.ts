/**
 * How much of a query word the known words spell out, left to right (0 to 1). Pagefind answers a word it has never
 * seen with the shorter words it starts with: "xyzzyq" finds the "X.-Y." of an author's initials or the "xy" of
 * "ô-xy", which spell out a third of it. A word that starts a known one ("neo" for "neon") counts in full.
 *
 * Every way the words fit is tried: the longest first alone can end where no word goes on, and a Thai name is many short
 * words.
 */
export function covered(term: string, known: string[]): number {
  const reached = new Set([0])
  for (const i of reached) { // what's added on the way is gone through too
    const rest = term.slice(i)
    if (known.some(w => w.startsWith(rest))) return 1
    for (const w of known) if (w && rest.startsWith(w)) reached.add(i + w.length)
  }
  return Math.max(...reached) / term.length
}
