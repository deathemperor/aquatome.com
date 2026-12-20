#!/usr/bin/env python3
"""The app's performance budgets (apps/ios/perf-budgets.json), checked after the performance tests run.

Usage:
  check-perf.py RESULT.xcresult APP_BUNDLE      each measurement's median, and the app's size, within its budget
  check-perf.py --tightens-only OLD.json        no budget in perf-budgets.json looser than in OLD.json without a new
                                                reason (governance, Mobile apps rule 5)
  check-perf.py --paired MAIN CHANGE MAIN CHANGE [...]
                                                a change read against main on one Mac: whether the fling's peak memory
                                                shows a rise (apps/ios/README.md, "Reading a change on one Mac")

A RESULT may also be xcresulttool's metrics saved as JSON (a run's artifact, or a test's).

Medians, not averages: a CI runner that stalls for one of the five runs shouldn't fail the check. A budgeted metric
the result doesn't have, or reads as 0, fails too (the test didn't run, Xcode renamed the metric, or the machine has
no such counter): a budget never checks nothing.
"""
import json, os, subprocess, sys
from statistics import median

here = os.path.dirname(os.path.abspath(__file__))
BUDGETS = os.path.join(here, '..', 'perf-budgets.json')


def budgets(path=BUDGETS):
    return {(b['test'], b['metric']): b for b in json.load(open(path))['budgets']}


def app_size_kb(app):
    """Bytes of every file in the bundle, in kB: the same number on any machine (du counts disk blocks)."""
    total = 0
    for root, _, files in os.walk(app):
        for f in files:
            p = os.path.join(root, f)
            if not os.path.islink(p):
                total += os.path.getsize(p)
    return total / 1000


def metrics(result):
    if not result.endswith('.xcresult'):
        return json.load(open(result))
    return json.loads(subprocess.run(['xcrun', 'xcresulttool', 'get', 'test-results', 'metrics', '--path', result],
                                     check=True, capture_output=True, text=True).stdout)


def measured(xcresult):
    found = {}
    for test in metrics(xcresult):
        for run in test.get('testRuns', []):
            for m in run.get('metrics', []):
                found[(test['testIdentifier'], m['identifier'])] = m['measurements']
    return found


def check(values, app):
    rows, failed = [], False
    for key, b in budgets().items():
        if b['test'] == 'bundle':
            value = app_size_kb(app)
        elif key in values and median(values[key]) > 0:
            value = median(values[key])
        else:
            # Missing, or 0: a counter the machine doesn't have (CPU instructions read 0 on the hosted runners' VMs).
            rows.append((b['name'], 'not measured', b['max'], b['unit'], '✘'))
            failed = True
            continue
        over = value > b['max']
        failed |= over
        rows.append((b['name'], f'{value:.3f}'.rstrip('0').rstrip('.'), b['max'], b['unit'], '✘' if over else '✔'))
    table = ['| | measured | budget | |', '|---|---|---|---|'] + [f'| {n} | {v}{" " + u if v != "not measured" else ""} | {m} {u} | {ok} |' for n, v, m, u, ok in rows]
    print('\n'.join(table))
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as f:
            f.write('### App performance budgets\n\n' + '\n'.join(table) + '\n')
    if failed:
        sys.exit('over budget, or a budgeted measurement is missing: fix the app, not the budget (governance, Mobile apps rule 5)')


def tightens_only(old_path):
    old, new = budgets(old_path), budgets()
    loosened = [b['name'] for k, b in new.items()
                if k in old and b['max'] > old[k]['max'] and b.get('reason') == old[k].get('reason')]
    dropped = [b['name'] for k, b in old.items() if k not in new]
    if loosened or dropped:
        sys.exit(f'budgets loosened without a new reason: {loosened}; budgets removed: {dropped}. '
                 'A budget only tightens; one raised says why in its "reason" (governance, Mobile apps rule 5).')
    print(f'{len(new)} budgets, none looser than before without a reason')


# On the Mac the leads read pairs on (iPhone 17, iOS 26.5, Debug), the fling's peak moves with the build, not only with
# what the code does: on 2026-12-20 main with another change's code compiled in and never called read 565 kB above main,
# and a change whose new code sat unused on the fling's path read 0.9 MB below it. So a pair can't tell a change under
# about 1 MB from main. A rise counts only at that floor or above, past main's own spread in the same turn and with no
# overlap, and then it is shown by its cause (the code taken out, the level back), as the Canvas's and the cards' were on
# 2026-12-18. The budget step on GitHub is the gate; this reading gates nothing.
FLOOR_KB = 1000
# The peak sits on one of two levels about 10 MB apart, the higher taken on after some flings: a run whose own values
# span this much crossed from one to the other, and its median is neither's.
CROSSED_KB = 5000
PEAK = ('PerformanceTests/testFlingingThroughTheFish()', 'com.apple.dt.XCTMetric_Memory-com.aquatome.app.physical_peak')


def paired(results):
    if len(results) < 4 or len(results) % 2:
        print('check-perf.py --paired MAIN CHANGE MAIN CHANGE [...]: the runs in the order they ran, main first, '
              'at least two of each', file=sys.stderr)
        sys.exit(2)
    runs = []
    for i, r in enumerate(results):
        values = measured(r).get(PEAK)
        if not values:
            print(f'{r}: no peak memory of {PEAK[0]} in it', file=sys.stderr)
            sys.exit(2)
        runs.append(('main' if i % 2 == 0 else 'change', r, sorted(values)))
    kb = lambda v: f'{v:,.0f}'
    for n, (which, r, v) in enumerate(runs, 1):
        print(f'{n}. {which:6} {kb(median(v))} kB ({kb(v[0])}-{kb(v[-1])}), {os.path.basename(r)}')
    crossed = [r for _, r, v in runs if v[-1] - v[0] >= CROSSED_KB]
    if crossed:
        print(f'VOID: crossed the two levels (its own values {kb(CROSSED_KB)} kB or more apart): '
              f'{", ".join(os.path.basename(r) for r in crossed)}; read the pair again')
        return
    main = [median(v) for w, _, v in runs if w == 'main']
    change = [median(v) for w, _, v in runs if w == 'change']
    rise = sum(change) / len(change) - sum(main) / len(main)
    spread = max(main) - min(main)
    lowest = min(v[0] for w, _, v in runs if w == 'change')
    highest = max(v[-1] for w, _, v in runs if w == 'main')
    why = ([f'under the floor of {kb(FLOOR_KB)} kB'] if rise < FLOOR_KB else []) + \
          ([f"within main's own spread of {kb(spread)} kB in this turn"] if rise <= spread else []) + \
          ([f"the ranges overlap (the change's lowest {kb(lowest)} kB, main's highest {kb(highest)} kB)"] if lowest <= highest else [])
    if why:
        print(f'NO RISE SHOWN: {rise:+,.0f} kB on average, ' + '; '.join(why))
    else:
        print(f"A RISE OF {rise:+,.0f} kB SHOWN (main's spread {kb(spread)} kB, no overlap): show its cause by taking "
              'the code out; the budget step on GitHub is the gate')


if __name__ == '__main__':
    if sys.argv[1:2] == ['--tightens-only']:
        tightens_only(sys.argv[2])
    elif sys.argv[1:2] == ['--paired']:
        paired(sys.argv[2:])
    else:
        check(measured(sys.argv[1]), sys.argv[2])
