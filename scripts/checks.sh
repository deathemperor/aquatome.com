#!/bin/sh
# Heavy work's turn on this Mac (AGENTS.md, This Mac): scripts/checks.sh <command> waits in the checks queue (lockf on
# ~/.cache/aquatome/checks.lock, first come first served), then runs the command and exits with its status. While the chief
# of staff keeps the next turn for another run (scripts/next-turn.py), this one steps back when it reaches the front: it
# gives the turn up before the command starts, and queues again a little later, behind the run it was kept for. It steps
# back too for a run that first asked before it and still waits, so the waiting runs keep the order they asked in.
[ $# -gt 0 ] || { echo "usage: scripts/checks.sh <command>" >&2; exit 64; }
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$HOME/.cache/aquatome"
# One queue for both users (apps/ios/README.md): a link to the shared file. A plain `lockf` without -k deletes its lock file
# when it ends, and the next one makes a file of this user's, so from 2026-11-09 18:36 to 11-10 13:31 TestFlight's archive
# ran beside everyone's builds and tests. Put back here, as every heavy job comes through.
# Only a real home's: a test's stands in for one, and must never join the real queue.
shared=${AQ_SHARED_LOCKS:-}
case "$HOME" in /Users/*/*) ;; /Users/*) shared=${shared:-/Users/Shared/aquatome} ;; esac
lock=$HOME/.cache/aquatome/checks.lock
if [ -n "$shared" ] && [ -f "$shared/checks.lock" ] && [ ! -L "$lock" ]; then ln -s "$shared/checks.lock" "$lock.$$" && mv -f "$lock.$$" "$lock"; fi
back=$(mktemp "$HOME/.cache/aquatome/checks-back.XXXXXX") || exit 70
# Its place among the waiting runs (next-turn.py, ask): a file this script has open, so it's held while this or its lockf
# waits, and let go however they end. With none (no python3), it goes in the lock's own order.
# The file is tried in a shell of its own first: where it can't be written, `exec 9>` would end this one.
waiting=$HOME/.cache/aquatome/checks.waiting
place=
if mkdir -p "$waiting" && (: >"$waiting/.$$"); then
  exec 9>"$waiting/.$$"
  place=$(python3 "$here/next-turn.py" --ask checks "$waiting/.$$")
fi 2>/dev/null
trap 'rm -f "$back" "$waiting/.$$" "$waiting/${place:-.$$}"' EXIT
said=
while :; do
  : >"$back"
  # Under the lock: a run that steps back writes whom for into $back and gives up the turn. Named by its pid or its
  # lockf's ($PPID there, the one ps shows waiting), it goes, its place closed first, so nothing its command leaves running
  # has it (closed in the same exec, bash 3.2 hands the command a copy). The place goes by the environment and --kept keeps
  # its arguments: a merge under a waiting run leaves this loop with another copy's next-turn.py, and the two must still
  # know the run a turn is kept for, or it steps back for itself and everyone waits.
  lockf -k "$HOME/.cache/aquatome/checks.lock" sh -c \
    'AQ_CHECKS_PLACE="$5" python3 "$1/next-turn.py" --kept checks "$2,$PPID" "$PWD $3" >"$4" 2>/dev/null && exit 0; : >"$4"; shift 5; exec 9>&-; exec "$@"' \
    sh "$here" "$$" "$*" "$back" "$place" "$@"
  status=$?
  [ -s "$back" ] || exit "$status"
  who=$(cat "$back")
  [ "$who" = "$said" ] || echo "checks.sh: the next turn is kept for $who: this one steps back until it has had it" >&2
  said=$who
  sleep "${CHECKS_NEXT_PAUSE:-10}" 9>&- # without the place, which it would hold on to after a run stopped here
done
