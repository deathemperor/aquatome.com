#!/usr/bin/env python3
"""The chief of staff keeps the next turn for one run (AGENTS.md, This Mac):
scripts/next-turn.py [--sim | --checks] <the run's pid, or a word only it has, such as its folder's> [minutes, 30, at most 120]

A pid keeps the turn in its own queue (a sim-run.py's, or the checks queue's); a word, in both unless --sim or --checks.

Both queues are first come, first served: their lock wakes its waiters in the order they came. While a turn is kept, a run
that reaches the front before the named one steps back behind it: apps/ios/scripts/sim-run.py's runs, and scripts/checks.sh's.
A job queued with plain lockf can't step back and isn't seen by its words: name it by its pid. The turn is taken once the
named run has it, or lapses with its minutes or its pid. On 2026-11-09 the chief of staff gave the photo grid's build and
flows the next turns, ahead of two engine cycles, main's job and a lead's run, and neither queue had a way to.

For scripts/checks.sh, whose runs keep their place while they wait:
scripts/next-turn.py --ask checks <a file it has open as descriptor 9>: gives the run its place, and prints its name
scripts/next-turn.py --kept checks <pid,...> <its folder and command>: for the run at the front, its place in AQ_CHECKS_PLACE.
Prints whom it steps back for, the run the turn is kept for or one that asked before it, and exits 0; exits 1 when it goes,
giving its place up and taking the turn kept for it (any of its pids named counts). A run whose checks.sh is an older copy
names no place and steps back only for a kept turn.
"""
import contextlib
import fcntl
import os
import subprocess
import sys
import time

DIR = os.path.expanduser("~/.cache/aquatome")
GRANTER = os.path.expanduser("~/.config/aquatome/owner-report-thread")
MAX_MINUTES = 120


def alive(pid):
    """Whether pid is a process; a number too large for one isn't."""
    try:
        os.kill(pid, 0)
        return True
    except PermissionError:  # another user's
        return True
    except (ProcessLookupError, OverflowError, ValueError):
        return False


def kept_for(queue, pids, text):
    """Whom the queue's next turn is kept for, when it isn't this run (its pids, folder and command), and whether it's kept
    for this one, which takes it. None and False when nothing is kept: the turn lapsed, or the pid it named is gone.
    sim-run.py has its own copy: it runs from copies of the app's folder."""
    path = os.path.join(DIR, f"{queue}.next")
    try:
        with open(path) as f:
            until, who = f.read().split(maxsplit=1)
        until = float(until)
    except (OSError, ValueError):
        return None, False
    if who.isdigit():
        gone, mine = not alive(int(who)), int(who) in pids
    else:
        gone, mine = False, who in text
    lapsed = gone or time.time() > until
    if mine or lapsed:
        with contextlib.suppress(OSError):
            os.unlink(path)
        return None, not lapsed
    return who, False


def ask(queue, path):
    """A run's place among the waiting ones: a file named by when it first asked, locked as long as the run waits. The lock
    is the caller's (its descriptor 9, which this shares), so it ends with the caller and its lockf, however they end. The
    file gets its name once it's locked, so no one takes it for an ended run's."""
    fcntl.flock(9, fcntl.LOCK_EX)
    name = f"{time.time_ns()}-{os.getpid()}"
    os.rename(path, os.path.join(DIR, f"{queue}.waiting", name))
    return name


def asked_before(queue, name):
    """Whether a run that first asked before this one still waits; only the run at the front looks. An ended run let go of
    its file's lock, and its file goes here. One that can't be read (the folder cleared, another user's) holds no one up; a
    run from an older copy of checks.sh, without places, isn't seen. Until 2026-12-19 a run that stepped back went to the end
    of the queue, and every kept turn sent all the waiting ones there."""
    waiting = os.path.join(DIR, f"{queue}.waiting")
    with contextlib.suppress(OSError):
        for other in sorted(n for n in os.listdir(waiting) if n[0] != "." and n < name):
            path = os.path.join(waiting, other)
            with contextlib.suppress(PermissionError, FileNotFoundError), open(path) as place:
                try:
                    fcntl.flock(place, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError:
                    return True
                os.unlink(path)
    return False


def keep(args):
    try:
        with open(GRANTER) as f:
            granter = f.read().strip()
    except OSError:
        granter = ""
    if not granter or os.environ.get("T3CODE_THREAD_ID") != granter:
        sys.exit("next-turn: only the chief of staff keeps the next turn for a run, from their own thread (AGENTS.md, This Mac)")
    queues = ("sim", "checks")
    if args[:1] in (["--sim"], ["--checks"]):
        queues, args = (args[0][2:],), args[1:]
    # A blank name, from a pgrep that found nothing, would keep the turn for no one; so would a dash's, a mistyped option
    # (2026-11-10: `--help` kept both queues' next turns for a run called --help).
    if not args or not args[0].strip() or args[0].startswith("-"):
        sys.exit(__doc__)
    who, minutes = args[0], min(float(args[1]) if len(args) > 1 else 30.0, MAX_MINUTES)
    if who.isdigit():
        if not alive(int(who)):
            sys.exit(f"next-turn: no process {who} on this Mac")
        # A pid is one queue's run: kept in the other, the turn would wait there for nothing.
        command = subprocess.run(["ps", "-ww", "-o", "args=", "-p", who], capture_output=True, text=True).stdout
        queues = ("sim",) if "sim-run.py" in command else ("checks",)
    os.makedirs(DIR, exist_ok=True)
    for queue in queues:
        with open(os.path.join(DIR, f"{queue}.next"), "w") as f:
            f.write(f"{time.time() + minutes * 60:.0f} {who}")
    names = {"sim": "simulator", "checks": "checks"}
    print(f"next-turn: the next {' and '.join(names[q] for q in queues)} turn kept for {who}, for up to {minutes:g} min", flush=True)


def main():
    if sys.argv[1:2] == ["--kept"]:
        (queue, pids), name = sys.argv[2:4], os.environ.get("AQ_CHECKS_PLACE")
        who, mine = kept_for(queue, {int(p) for p in pids.split(",") if p.isdigit()}, " ".join(sys.argv[4:]))
        if who:
            print(who)
        elif name and not mine and asked_before(queue, name):
            print("a run that asked before this one")
        else:
            if name:
                with contextlib.suppress(OSError):
                    os.unlink(os.path.join(DIR, f"{queue}.waiting", name))
            return 1
        return 0
    if sys.argv[1:2] == ["--ask"]:
        print(ask(*sys.argv[2:4]))
        return 0
    if sys.argv[1:2] in (["--help"], ["-h"]):
        print(__doc__)
        return 0
    keep(sys.argv[1:])
    return 0


if __name__ == "__main__":
    sys.exit(main())
