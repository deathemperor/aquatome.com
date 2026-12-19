#!/usr/bin/env bash
# The engine cycle's and the video jobs' checks before they publish, and their start from main (sourced by engine-cycle.sh,
# video-cycle.sh and video-recheck.sh, which define log and TEST_LOG).
# The Mac's engine parts and video job share one machine, so their builds and test runs take turns: two suites at once
# slowed a 0.6 s test past vitest's 5 s and failed a cycle. GitHub runs one part a runner.
# The Mac's load also comes from the iOS simulators and builds: 500 and more on 16 cores at times (2026-11-04), when even
# 30 s per test isn't enough. The checks wait for the 5-minute load to fall under 4 a core, up to 45 minutes, then run.
# The turns are lockf's on ~/.cache/aquatome/checks.lock. It hands the lock over in the order the waiters came, and a
# waiter that is stopped keeps its place, holding up everyone behind it. Each step of the checks (the build, then the
# tests) takes the lock on its own, so whoever waits goes in between: on 2026-11-07, at a load of 300 to 600, one part's
# build and tests held it for 3 h 23 min, with four jobs waiting behind them, another lead's iOS build for 80 min.
# Other jobs on this Mac: take the lock only to run tests (vitest), which time out when another suite runs beside them.
# A simulator run takes its turn in its own queue instead (apps/ios/scripts/sim-run.py). A build that only compiles
# (xcodebuild build, a site build) has no timeouts and doesn't need either: in the queue, it only holds up the tests
# behind it. The engine takes it only for its tests too (verify_cycle).

# The wall clock and the seconds the Mac has slept since it started, "1794527337 31355": the clock that counts sleep less
# the one that doesn't, 0 where they can't be told apart (GitHub's runners, which don't sleep). AQ_CLOCK stands in for it
# in tests.
clock() {
  if [ -n "${AQ_CLOCK:-}" ]; then "$AQ_CLOCK"; return; fi
  perl -MTime::HiRes -e 'my $s = eval { Time::HiRes::clock_gettime(Time::HiRes::CLOCK_MONOTONIC()) - Time::HiRes::clock_gettime(Time::HiRes::CLOCK_UPTIME_RAW()) }; printf "%d %d\n", time, $s // 0'
}
# `net git <fetch|pull|push> …`: a call to GitHub given GIT_NET_SECONDS (600) at most. On 12 Nov 2026 the Mac's 23:10
# photos cycle began its opening fetch as the Mac fell asleep with its lid shut; the connection died on GitHub's side, ours
# never learned, and launchd starts no run of a part while the last one lives, so no photos run started behind it. Past
# the limit the call is stopped, the log says so (and how long the Mac slept in it), and it fails as a refused fetch or
# push does: the opening fetch ends the cycle, which frees the next run (finish reports it to GitHub, engine-mac.yml).
net() {
  local limit="${GIT_NET_SECONDS:-600}" status=0 t0 z0 t1 z1 slept why
  read -r t0 z0 < <(clock)
  # The call runs in a process group of its own, so the stop reaches what it started too (git pull's fetch, ssh, a merge
  # driver), and that group is led by a keeper, not by the call: the keeper makes the group before the call starts, and its
  # number, which is the group's, stays taken until the supervisor below has sent its last signal and reaped it, so no
  # other program can have that group and nothing but the call's is ever signalled. A watchdog that found the call by its
  # number through ps could stop another program that had the number, and a ps that failed left the call with no limit
  # (Astra's read, 13 Nov). The keeper outlives a TERM and writes how the call ended to the supervisor, which waits for
  # that word and reads the clock each second, by the clock and not by how many waits it took (a Mac asleep or busy
  # stretches them). At the limit it sends TERM to the group, and KILL to what's left once the call has ended or 10 s on,
  # so a call that exits 0 on TERM is still stopped, children and all, and ends with 124. A call that ends in time is let
  # go at once with its own status; what it left running in its group runs on without the limit, as git's own leftovers
  # (gc, an ssh master) leave the group anyway. Its input is /dev/null, as a call run in the background had.
  perl -e '
    use POSIX ();
    my ($limit, $t0) = splice @ARGV, 0, 2;
    pipe my $r, my $w or die "pipe: $!\n";
    my $keeper = fork // die "fork: $!\n";
    unless ($keeper) {
      close $r; setpgrp 0, 0;
      my $call = fork // die "fork: $!\n";
      unless ($call) { exec { $ARGV[0] } @ARGV; die "$ARGV[0]: $!\n" }
      $SIG{TERM} = "IGNORE";
      waitpid $call, 0;
      my $s = $? & 127 ? 128 + ($? & 127) : $? >> 8;
      print $w "$s\n"; exit 0;
    }
    close $w; POSIX::setpgid($keeper, $keeper);
    my $ended = sub { my $in = ""; vec($in, fileno $r, 1) = 1; select($in, undef, undef, shift) > 0 };
    my $now = sub { my $t = $ENV{AQ_CLOCK} ? (split " ", qx{"$ENV{AQ_CLOCK}"})[0] : time; $t // time };
    until ($ended->(1)) {
      next if $now->() - $t0 < $limit;
      kill TERM => -$keeper; $ended->(10); kill KILL => -$keeper; waitpid $keeper, 0; exit 124;
    }
    my $s = <$r>; waitpid $keeper, 0; exit($s // 1);
  ' -- "$limit" "$t0" "$@" </dev/null || status=$?
  [ "$status" -eq 124 ] || return "$status"
  read -r t1 z1 < <(clock)
  # A call that exits 124 itself, inside its limit, wasn't stopped.
  [ $((t1 - t0)) -ge "$limit" ] || return 124
  slept=$((z1 - z0)); why="$*: no answer from GitHub in $((t1 - t0)) s, stopped"
  [ "$slept" -lt 60 ] || why="$why; the Mac slept $((slept / 60)) min of that, and a connection doesn't outlive a sleep"
  log "$why"; return 124
}
calm() { [ -z "${GITHUB_ACTIONS:-}" ] || return 0; local cores; cores=$(sysctl -n hw.ncpu); for _ in $(seq 90); do [ "$(sysctl -n vm.loadavg | awk '{print int($3)}')" -lt $((cores * 4)) ] && return; sleep 30; done; log "load still high after 45 min: checking anyway"; }
# Engine work waits for cooler hours: under heat macOS takes cores away from work, and on 2026-11-08 it ran work on 6-8 of
# its 16 while every lead's work slowed, a 0.4 s job taking up to 54 s. A run waits while any core is taken away, up to 2 h,
# then goes ahead at its low priority. Its heat level alone says less: it read heavy with all 16 cores at work and that job
# at 0.3 s. Anywhere without these readings counts none taken. In GitHub Actions it waits only on this Mac's own runner
# (TestFlight's upload, testflight.yml): GitHub's runners aren't this Mac.
cores_taken() {
  local all mask n=0
  all=$(sysctl -n hw.ncpu 2>/dev/null) && mask=$(sysctl -n kern.sched_recommended_cores 2>/dev/null) || { echo 0; return; }
  while [ "${mask:-0}" -gt 0 ]; do n=$((n + (mask & 1))); mask=$((mask >> 1)); done
  [ "$all" -gt "$n" ] 2>/dev/null && echo $((all - n)) || echo 0
}
cool() {
  [ -z "${GITHUB_ACTIONS:-}" ] || [ "${RUNNER_ENVIRONMENT:-}" = self-hosted ] || return 0
  for _ in $(seq "${COOL_TRIES:-240}"); do
    [ "$(cores_taken)" -eq 0 ] && return 0
    sleep "${COOL_PAUSE:-30}"
  done
  log "still hot after the wait: going ahead"
}
# Before a check's second try: the first try's own load gone. calm alone didn't wait for it: at 02:28 on 2026-11-12 the
# photos part's second try began the moment its first ended, at a 5-minute load far under calm's 4 a core, and ran two
# to four times slower than the first, its site tests out of time. The first try's workers (then two packages' side by
# side) leave the 1-minute load as they end: the second try waits a minute, then until that load is under one a core, up to
# 10 more minutes, then goes ahead. GitHub's runners run one part each, so there it doesn't wait.
settled() {
  [ -z "${GITHUB_ACTIONS:-}" ] || return 0
  local cores
  cores=$(sysctl -n hw.ncpu)
  sleep "${SETTLE_FIRST:-60}"
  for _ in $(seq "${SETTLE_TRIES:-20}"); do
    [ "$(sysctl -n vm.loadavg | awk '{print int($2)}')" -lt "$cores" ] && return 0
    sleep "${SETTLE_PAUSE:-30}"
  done
  log "the load stayed high after the first try: trying again anyway"
}
# One step, under the lock on the Mac (GitHub: a runner of its own). Through checks.sh, which steps back while the chief of
# staff keeps the next turn for another run: a content update can wait, the owner's builds can't (2026-11-09).
CHECKS_SH="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/checks.sh"
turn() { "$CHECKS_SH" "$@"; }
checks() { if [ -n "${GITHUB_ACTIONS:-}" ]; then bash -c "$1"; else turn bash -c "$1"; fi; }
# The checks, a step an argument, their output in $TEST_LOG. A step that fails runs once more, once the load has fallen
# (calm), and the steps before it, which passed, don't: on 2026-11-07 the pages part's tests ran out of time, and their
# second run queued the whole build again. Tests that ran out of time ran on a Mac too busy for them, not on a broken
# build (the sf cycle of 2026-11-04 lost five hours of pages to 32 timeouts at a 5-minute load of 700 on 16 cores), and
# one flaky test cost the sf cycle of 2026-11-10 its 207 files. It's the whole step, not the failed tests' files, because
# the root `pnpm test` gives up at a package's first failure, so the others may not have finished, and a package can fail
# with no test named. A step that passes the second time goes on, and its failed tests are logged as "flaky:" to be
# fixed. The second try starts once the first's own load has gone (settled), and runs the packages one at a time
# (pnpm's workspace-concurrency, set for the whole step; on the Mac the first try too, since 16 Nov): the same tests and
# the same limits, on half the load of its own. If it fails again: TIMED_OUT when tests ran out of time on that run, and the run's work is kept
# (keep_unpublished).
# Each test's time limits, times AQ_TEST_TIME_SCALE (the vitest configs and @aq/schema/test-time read it): 1 on a Mac at
# full strength, HOT_TIME_SCALE while heat has taken cores away and on a check's second try on the Mac. Waiting for cool
# hours (cool) and calm (calm, settled) wasn't enough on 2026-11-13: with cores cut to 8, three cycles in a day lost
# their checks to the clock, tests with a 30 s limit running 100–180 s (the sf cycle's at 15:43, its slowest 182 s),
# hooks past their 120 s and 300 s (the photos run that started 11:10, still unpublished at 16:28). Not a hung test:
# those ran to the end. A limit 6 times as long holds those; a test that really hangs still fails, later.
# The second try also starts SECOND_TRY_WORKERS of vitest's workers at a time, not one a core: vitest gives a worker
# 60 s to start, a limit of its own that nothing raises, and that photos run's second try (16:25) lost 25 of the
# schema's 28 test files to workers that hadn't started in time.
# A busy Mac gets them too, heat or none: the first tries of the night of 2026-11-13 ran at a 5-minute load past one a
# core with every core at work, at their own limits, and ran out of time.
HOT_TIME_SCALE=6
SECOND_TRY_WORKERS=2
# The first try on the Mac starts FIRST_TRY_WORKERS at a time and tests one package at a time, at night too: pnpm ran up to
# four packages side by side, each with a vitest worker for every core but one, and an engine run's checks could take
# every core of a Mac the leads, the simulators and the owner share ("you are killing the machine", the owner, 16 Nov
# 2026; the chief of staff's cap, that day). GitHub's runner is a machine of its own and keeps vitest's own number.
FIRST_TRY_WORKERS=4
# The 5-minute load and the cores, "load cores"; nothing where there's no reading (not a Mac).
load5() { local l c; l=$(sysctl -n vm.loadavg 2>/dev/null) && c=$(sysctl -n hw.ncpu 2>/dev/null) || return 0; echo "$(awk '{print int($3)}' <<<"$l") $c"; }
# Why a check's tests get more than their own time, or nothing: heat has taken cores, or (on the Mac, not on GitHub's
# runners) the 5-minute load is at least one a core.
slow_mac() {
  local load cores
  [ "$(cores_taken)" -gt 0 ] && { echo "cores taken away by heat"; return 0; }
  [ -z "${GITHUB_ACTIONS:-}" ] || return 0
  read -r load cores <<<"$(load5)"
  [ -n "$cores" ] && [ "$load" -ge "$cores" ] && echo "a busy Mac, its 5-minute load $load on $cores cores"
  return 0
}
# Keep each failed try's own bytes before another check can truncate the working log.
archive_failed_try() {
  [ -n "${TEST_FAILURES_DIR:-}" ] || return 0
  local stem path
  stem=${TEST_LOG##*/}
  if mkdir -p "$TEST_FAILURES_DIR" &&
      path=$(mktemp "$TEST_FAILURES_DIR/${stem%.log}.$(date -u +%Y%m%dT%H%M%SZ).try-$2.XXXXXX") &&
      tail -c "+$(($1 + 1))" "$TEST_LOG" >"$path"; then
    log "check try $2 failed, output kept at $path"
  else
    log "check try $2 failed, could not copy its output from $TEST_LOG; its output follows"
    tail -c "+$(($1 + 1))" "$TEST_LOG" || log "check try $2 output could not be read"
  fi
}
# For video rechecks a check may only read the committed tree, including on its second try.
# Return 2 for changed inputs so recovery keeps the batch eligible for another run.
verify_try() {
  local from=$1 attempt=$2 failed=0
  shift 2
  if [ -n "${video_verify_tree:-}" ] && ! video_recheck_unchanged "$video_verify_tree"; then return 2; fi
  "$@" >>"$TEST_LOG" 2>&1 || failed=1
  if [ -n "${video_verify_tree:-}" ] && ! video_recheck_unchanged "$video_verify_tree"; then failed=2; fi
  [ "$failed" = 0 ] || archive_failed_try "$from" "$attempt"
  return "$failed"
}
verify() {
  local step from first name names workers why result
  : >"$TEST_LOG"
  TIMED_OUT=
  if [ -n "${MIGRATE_FAILED:-}" ]; then log "photo records not migrated: not tested, not published"; return 1; fi
  calm
  export AQ_TEST_TIME_SCALE
  for step in "$@"; do
    from=$(wc -c <"$TEST_LOG")
    why=$(slow_mac)
    AQ_TEST_TIME_SCALE=1
    [ -z "$why" ] || { AQ_TEST_TIME_SCALE=$HOT_TIME_SCALE; log "$why: tests get $AQ_TEST_TIME_SCALE times their time"; }
    result=0
    if [ -n "${GITHUB_ACTIONS:-}" ]; then
      verify_try "$from" 1 checks "$step" || result=$?
    else
      VITEST_MAX_WORKERS=$FIRST_TRY_WORKERS verify_try "$from" 1 checks "export pnpm_config_workspace_concurrency=1; $step" || result=$?
    fi
    [ "$result" != 0 ] || continue
    [ "$result" != 2 ] || return 2
    first=$from
    if ran_out "$first"; then log "tests ran out of time on a busy Mac: checking again once it is calmer"; else log "a check failed: running it once more once the Mac is calmer"; fi
    settled
    calm
    from=$(wc -c <"$TEST_LOG")
    # On the Mac only: GitHub's runner is a machine of its own, with no heat, and its second try keeps the first's.
    workers=
    [ -n "${GITHUB_ACTIONS:-}" ] || { AQ_TEST_TIME_SCALE=$HOT_TIME_SCALE; workers=$SECOND_TRY_WORKERS; }
    result=0
    VITEST_MAX_WORKERS=$workers verify_try "$from" 2 checks "export pnpm_config_workspace_concurrency=1; $step" || result=$?
    [ "$result" != 2 ] || return 2
    if [ "$result" = 0 ]; then
      names=$(failed_tests "$first")
      [ -n "$names" ] || log "flaky: $step failed once and passed the second time, no test named"
      while IFS= read -r name; do [ -z "$name" ] || log "flaky: $name"; done <<<"$names"
      continue
    fi
    ran_out "$from" && TIMED_OUT=1
    return 1
  done
}
# The tests that failed in $TEST_LOG since byte $1, one a line: vitest's FAIL lines, with pnpm's prefix and the colours off.
# The prefix is "<package> test: ", or "<package> test:content: " from a content run's short step (CONTENT_STEP).
failed_tests() { tail -c +"$(($1 + 1))" "$TEST_LOG" | sed -E "s/$(printf '\033')\[[0-9;]*m//g" | sed -nE 's/^([^[:space:]]+ test(:content)?:)?[[:space:]]*FAIL[[:space:]]+//p' | sort -u; }
# Whether the tests' output since byte $1 of $TEST_LOG has one that ran out of time: vitest's own line for a test, a hook
# (beforeAll and the like) or a worker that didn't start in time, "Error: Test timed out in 30000ms.", at the start of a
# line after pnpm's prefix, colours off. Only those: a failing test that quotes one, in its assertion, a diff, its title,
# a stack line or its source, ran out of nothing (at 22:36 and 23:35 on 2026-11-13 one did, and its run's work was kept,
# to be tried for ever, instead of held). Its limit: a test that itself prints vitest's line at the start of a line (a
# console.log, a later line of a many-line message) still reads as out of time, which keeps the work and loses nothing;
# a stricter pattern risks the other way, a real time-out held, its retries lost (the chief of staff, 14 Nov). grep reads
# it all (-c, not -q): under pipefail, tail cut off by grep's early exit would make a match read as none.
ran_out() { tail -c +"$(($1 + 1))" "$TEST_LOG" | sed -E "s/$(printf '\033')\[[0-9;]*m//g" | grep -cE '^([^[:space:]]+ test(:content)?: )?Error: ((Test|Hook) timed out in [0-9]+ms\.|\[vitest-pool[^]]*\]: Timeout (waiting for worker to respond|starting [a-z]+ runner))' >/dev/null; }

# A run whose tests ran out of time even on their second try (TIMED_OUT) ran on a Mac too busy for them, not on broken
# work: its commit goes on a branch of its own, kept/<job>/<when>, which the next run's start from main (from_main)
# leaves alone, and that run publishes it before its own work (publish_kept). Until 2026-11-08 the next run dropped it:
# that day a videos run and a photos run lost their work to load, redone from nothing. Only in the Mac's engine clones,
# which a run resets as it starts, and in the cloud's cycle (engine_cloud); any other checkout is someone's own.
# A run whose checks failed twice for another reason goes on held/<job>/<when>, which nothing publishes as it is: it gets
# one more try once main's code has changed since it was held (retry_held), the Machine Load Lead looks at those, never
# the owner, and a run drops its job's after 14 days (drop_old_held).
# Work out of time OUT_CYCLES cycles in a row is no longer put down to a busy Mac: it fails as broken work does (count_outs).
# `keep_unpublished <job> [original video recheck commit]`, where a run gives up publishing.
engine_clone() { [ -z "${GITHUB_ACTIONS:-}" ] && case "$PWD/" in "$HOME/.local/share/aquatome/"*) true ;; *) false ;; esac; }
# The cloud's cycle (engine.yml) keeps its work the same way, but a runner keeps nothing past its run, so each of those
# branches is on GitHub too, pushed over the key the cycle pushes main with: on 2026-11-12 a cloud cycle lost 682 model
# calls ($39) to one failed test (the chief of staff, that day). One engine.yml run at a time (its concurrency group), and
# only it makes, publishes and deletes its job's branches there, each by its exact name. Not another workflow's checkout,
# as ci.yml's tests.
engine_cloud() { [ -n "${GITHUB_ACTIONS:-}" ] && case "${GITHUB_WORKFLOW_REF:-}" in */.github/workflows/engine.yml@*) true ;; *) false ;; esac; }
keep_unpublished() {
  engine_clone || engine_cloud || return 0
  local when saved=HEAD lane=held suffix= branch
  when=$(date -u +%Y%m%dT%H%M%S)
  if [ -n "${2:-}" ]; then saved=$(video_recheck_recovery_commit "$2") || return 1; fi
  if [ -n "${TIMED_OUT:-}" ]; then
    lane=kept suffix=-out1
  elif [ -n "${MIGRATE_FAILED:-}" ]; then
    lane=kept
  fi
  branch="$lane/$1/$when$suffix"
  if [ -n "${2:-}" ]; then
    video_recheck_record_pending_queue "$2" "$branch" "$saved" || log "could not record the pending video recheck queue"
    branch=$(keep_video_recheck_ref "$branch" "$saved" "$2") || return 1
  else
    keep_branch "$branch" "$saved" || return 0
  fi
  case "$lane$suffix" in
    kept-out1) log "tests ran out of time: this run's work is kept on $branch for the next run" ;;
    kept)
      FAILED="photo records not migrated: this run's work is kept on $branch for the next run"
      log "$FAILED"
      ;;
    # Off main at once: a next run that couldn't fetch would carry on from this commit, and could publish it.
    held) git reset -q --hard origin/main && log "checks failed twice: this run's work is on $branch, not published" ;;
  esac
  # Its callers go on to say they aren't publishing, under set -e.
  return 0
}
# Give an occupied timestamp a separate batch identity while preserving the queue and timeout count.
keep_video_recheck_ref() {
  local branch=$1 saved base
  saved=$(git rev-parse --verify "$2^{commit}") || return 1
  base=$(uncounted "$branch")
  if [ -n "$(batch_names "${base#*/}")" ] || ! keep_branch "$branch" "$saved" new >&2; then
    branch="${base}_${saved}${branch#"$base"}"
    if ! keep_branch "$branch" "$saved" new >&2; then
      if [ -z "${3:-}" ] || [ ! -s "$(video_recheck_queue_archive "$3")" ]; then
        archive_video_recheck_ref "$branch" "$saved" "${3:-}" >&2 || log "could not archive $branch at $saved" >&2
      fi
      return 1
    fi
  fi
  printf '%s\n' "$branch"
}
# If neither recovery ref can be written, preserve the commit and its queue name outside the checkout.
archive_video_recheck_ref() {
  local parent=${TEST_FAILURES_DIR:-"$HOME/.cache/aquatome/engine-check-failures"} archive link temp
  mkdir -p "$parent" && archive=$(mktemp -d "$parent/video-recheck-ref.XXXXXXXX") || return 1
  git init -q --bare "$archive" && net git push -q "$archive" "$2:refs/heads/$1" || return 1
  log "saved $1 in $archive"
  if [ -n "${3:-}" ]; then
    link=$(video_recheck_queue_archive "$3")
    temp=$(mktemp "$link.XXXXXXXX") || return 1
    printf '%s\n' "$archive" > "$temp" && mv -f -- "$temp" "$link" || return 1
  fi
}
# Mac batches may contain text that did not pass its checks. Keep the archive off the public remote and outside the
# engine checkout. A temporary repository borrows the objects, so bundling does not need to write a ref in the clone.
archive_mac_batch() (
  engine_clone || return 0
  case "$1" in held/*|kept/*) ;; *) return 0 ;; esac
  local ref="refs/heads/$1" saved objects format directory bundle stage base checkout
  local -a revisions
  git check-ref-format "$ref" && saved=$(git rev-parse --verify "$2^{commit}") &&
    objects=$(git rev-parse --path-format=absolute --git-path objects) &&
    format=$(git rev-parse --show-object-format) && checkout=$(pwd -P) || return 1
  directory="$HOME/.cache/aquatome/engine-batch-bundles/$1"
  umask 077
  mkdir -p -- "$directory" && directory=$(cd "$directory" && pwd -P) || return 1
  case "$directory/" in "$checkout/"*) return 1 ;; esac
  bundle="$directory/$saved.bundle"

  # A matching header can survive a damaged pack. Regenerate into staging before replacing the last saved copy.
  revisions=("$ref")
  if base=$(git rev-parse --verify 'origin/main^{commit}' 2>/dev/null); then
    if git merge-base --is-ancestor "$saved" "$base"; then base=$(git rev-parse --verify "$saved^" 2>/dev/null) || base=; fi
    [ -z "$base" ] || revisions+=("^$base")
  fi
  stage=$(mktemp -d "$directory/.bundle.XXXXXXXX") || return 1
  trap 'rm -r -- "$stage"' EXIT
  git init -q --bare --object-format="$format" "$stage/repo" || return 1
  printf '%s\n' "$objects" > "$stage/repo/objects/info/alternates" || return 1
  git -C "$stage/repo" update-ref "$ref" "$saved" &&
    git -C "$stage/repo" bundle create "$stage/batch.bundle" "${revisions[@]}" &&
    git bundle verify "$stage/batch.bundle" >/dev/null &&
    mv -f -- "$stage/batch.bundle" "$bundle" || return 1
  log "archived $1 at $saved in $bundle" >&2
)

record_mac_batch() {
  archive_mac_batch "$1" "$2" || { log "could not archive $1 at $2"; return 1; }
}

# HEAD or commit $2 goes on branch $1, with a verified bundle on the Mac or a pushed ref in the cloud.
keep_branch() {
  local saved emergency
  saved=$(git rev-parse --verify "${2:-HEAD}^{commit}") || return 1
  if ! record_mac_batch "$1" "$saved"; then
    # A storage error leaves a named emergency ref even if the next run resets main. It is outside the publish queues.
    emergency="refs/aquatome/unarchived/$1/$saved"
    if git update-ref "$emergency" "$saved"; then
      FAILED="could not archive $1: recover this run's work manually from $emergency before disposing of the checkout"
    else
      FAILED="could not archive $1 or save an emergency ref: this run's commit $saved needs manual recovery"
    fi
    log "$FAILED"
    return 1
  fi
  if [ "${3:-}" = new ]; then
    git branch -q "$1" "$saved"
  else
    git branch -q -f "$1" "$saved"
  fi || return 1
  engine_cloud || return 0
  net git push -q origin "refs/heads/$1:refs/heads/$1" || { log "$1 couldn't be pushed to GitHub: this run's work is lost with the runner"; return 1; }
}
# Branch $1 deleted, and in the cloud GitHub's of that exact name, GitHub's first. Until 14 Nov this clone's went first:
# when GitHub then refused, a batch under two names (one_name) had one name left here, which was published, while GitHub
# kept the other for the next run to publish again (Codex's read, that day). Now a refusal leaves both names here, and
# the batch's other name is left this run too.
drop_branch() {
  if engine_cloud; then
    net git push -q origin --delete "refs/heads/$1"
  fi || return 1
  git branch -q -D "$1"
}
# `move_branch <from> <to>`, once its work failed its tests (push_kept): <to> is the work as it was last checked, on the
# main it failed on, so its one more try waits for a main newer than that (retry_held). On the Mac too since 14 Nov: a
# rename there kept the work's first main, so a branch just held was tried again in the same run. In the cloud, GitHub's
# <to> made and <from> deleted in one push, both or neither, so no branch is ever in two places. Neither a move nor a
# rename goes over a branch that exists (the chief of staff, 14 Nov). Both sides also require the exact source commit
# seen before archiving, so a changed source stays in the queue.
batch_branch_available() {
  local ref=$1 worktree common dir state name updates
  worktree=$(git for-each-ref --format='%(worktreepath)' -- "$ref") &&
    common=$(git rev-parse --path-format=absolute --git-common-dir) || return 1
  [ -z "$worktree" ] || return 1
  # A rebase or bisect can still be using a branch after detaching its worktree's HEAD.
  for dir in "$common" "$common"/worktrees/*; do
    for state in rebase-merge/head-name rebase-apply/head-name BISECT_START; do
      [ -f "$dir/$state" ] || continue
      name=$(cat "$dir/$state") || return 1
      if [ "$name" = "$ref" ] || [ "$name" = "${ref#refs/heads/}" ]; then return 1; fi
    done
    if [ -f "$dir/rebase-merge/update-refs" ]; then
      updates=$(cat "$dir/rebase-merge/update-refs") || return 1
      if grep -Fqx -- "$ref" <<<"$updates"; then return 1; fi
    fi
  done
  return 0
}

replace_batch_branch() {
  local from="refs/heads/$1" to="refs/heads/$2" previous=$3 saved=$4
  git check-ref-format "$to" && record_mac_batch "$2" "$saved" && batch_branch_available "$from" || return 1
  if git symbolic-ref -q "$from" >/dev/null 2>&1 || git symbolic-ref -q "$to" >/dev/null 2>&1; then return 1; fi
  if engine_cloud; then
    net git push -q --atomic --force-with-lease="$from:$previous" --force-with-lease="$to:" origin "$saved:$to" ":refs/heads/$1" || return 1
  fi
  printf 'option no-deref\ncreate %s %s\noption no-deref\ndelete %s %s\n' "$to" "$saved" "$from" "$previous" | git update-ref --stdin
}

move_branch() {
  local previous saved original
  previous=$(git rev-parse --verify "refs/heads/$1^{commit}") || return 1
  case "$1" in
    kept/video-recheck/*|held/video-recheck/*)
      original=$(video_recheck_recovery_parent "$previous" 1) &&
        saved=$(video_recheck_recovery_commit "$original") || return 1
      ;;
    *) saved=$(git rev-parse --verify 'HEAD^{commit}') || return 1 ;;
  esac
  replace_batch_branch "$1" "$2" "$previous" "$saved"
}
# `rename_branch <from> <to>`: the same work under another name (its count, count_outs), and in the cloud GitHub's in one
# push, both or neither; never over a branch that exists.
rename_branch() {
  local saved
  saved=$(git rev-parse --verify "refs/heads/$1^{commit}") || return 1
  replace_batch_branch "$1" "$2" "$saved" "$saved"
}
# `copy_branch <from> <to>`: <from>'s work under a second name as well, and in the cloud on GitHub too; never over a branch
# that exists.
copy_branch() {
  local saved
  saved=$(git rev-parse --verify "refs/heads/$1^{commit}") || return 1
  record_mac_batch "$2" "$saved" || return 1
  if engine_cloud; then net git push -q --force-with-lease="refs/heads/$2:" origin "$saved:refs/heads/$2" || return 1; fi
  git branch -q "$2" "$saved"
}
# The same work out of time OUT_CYCLES cycles in a row is no longer put down to a busy Mac (the chief of staff, 14 Nov): it
# fails as work whose tests failed does, its output kept and the run failed with a notice. A branch's count is in its name,
# the one thing a cloud runner and the Mac's clone share: kept/<job>/<when>-out1 is work out of time in its own run, and
# each next run whose check of it runs out of time again moves it on, -out2, then the bound. A check that passed ends the
# row at that moment, before any push is tried (ended_row); one that didn't run (a clash with main before any pass, its
# photo records) leaves it as it is. A branch with no count (kept for its photo records, held for a real failure, or kept
# before 14 Nov) is at 0. A count that can't be written (its rename refused) leaves the work under its present name, and
# the run says so in a FAULT line: until 14 Nov it said so only in its log, and a rename refused every run would have kept
# the work short of the bound for ever (the chief of staff, that day).
OUT_CYCLES=3
outs() { case "$1" in *-out[0-9]) echo "${1##*-out}" ;; *) echo 0 ;; esac; }
uncounted() { echo "${1%-out[0-9]}"; }
# After push_kept failed <branch>: BRANCH, its name now (moved on); or at the bound, OUT_FAILED, its count, with
# KEPT_FAILED set, its output in the log and kept, and the notice in FAULT. Always 0, under set -e.
count_outs() {
  local n to
  BRANCH=$1 OUT_FAILED=
  # A pass this run couldn't record (ended_row) left a count that's wrong: nothing is counted on it, nothing held on it.
  # Left for the next run, the work gets its name with no count beside the counted one, on its own commit (HEAD is the
  # work rebased, and a batch on two commits is touched by no run). one_name reads the two as a pass's rename half-done:
  # the next run drops the counted name by its exact name and goes on from the other, or processes neither until it can.
  # Until 14 Nov the next run knew nothing of the pass, and out of time it held the work at -out3 (Codex's read, that
  # day). Not earlier in the run: a publish would delete one name and leave the other for the next run to publish again.
  if [ -n "${PASS_UNRECORDED:-}" ]; then
    [ -z "$KEPT_FAILED" ] || return 0
    to=$(uncounted "$1")
    if copy_branch "$1" "$to"; then log "$1 passed and couldn't lose its count: $to is beside it on the same work, the name the next run takes"
    else log "$1 passed and couldn't lose its count, nor have $to beside it: only this run's FAULT line records the pass"; fi
    return 0
  fi
  [ "$KEPT_WHY" = "tests out of time again" ] || return 0
  n=$(($(outs "$1") + 1))
  if [ "$n" -ge "$OUT_CYCLES" ]; then
    OUT_FAILED=$n KEPT_FAILED=1
    out_of_time_output "$(uncounted "$1")" "$n"
    return 0
  fi
  KEPT_WHY="tests out of time again: $n of $OUT_CYCLES cycles in a row"
  to="$(uncounted "$1")-out$n"
  if rename_branch "$1" "$to"; then BRANCH=$to; return 0; fi
  FAULT="${FAULT:+$FAULT; }$1 ran out of time again and couldn't be renamed $to: it stays as $1, its count not moved on"
  return 0
}
# A check of kept or held work that passed ends its row of time-outs then, before any push is tried (the chief of staff,
# 14 Nov): a batch at -out2 that passed, lost its push to another job's and ran out of time on main's newer commit was
# held as three cycles in a row with a pass between them, and one whose pass a clash followed kept its count. BRANCH
# loses its count. A rename refused leaves a count that's wrong: this run counts nothing on it and holds nothing on it
# (PASS_UNRECORDED, count_outs), and says so in a FAULT line. A later run reads it only from the name with no count that
# count_outs puts beside the counted one, the one record a cloud runner and the Mac's clone share. On the Mac only a fault
# of the clone itself (a lock left behind, a full disk) refuses a rename one_name has cleared the way for: a branch
# already at the name is one batch under two names. That name refused too, here or on GitHub, the pass is recorded
# nowhere but the FAULT line, and the name is put right by hand before a later run counts on it.
ended_row() {
  local to
  to=$(uncounted "$BRANCH")
  [ "$to" != "$BRANCH" ] || return 0
  if rename_branch "$BRANCH" "$to"; then BRANCH=$to; return 0; fi
  PASS_UNRECORDED=1
  FAULT="${FAULT:+$FAULT; }$BRANCH passed its checks and couldn't be renamed $to: it stays as $BRANCH, and its count is wrong until it is"
}
# The output of work failed at the bound, `out_of_time_output <branch> <cycles>`: its time-out lines and failed tests in the
# log (a worker that never started names no test), on the Mac a copy of its whole test log in
# ~/.cache/aquatome/engine-held/ ($TEST_LOG is in /tmp, and the run's next check empties it), and one line in FAULT.
out_of_time_output() {
  local where="this run's log" copy line
  log "$1 ran out of time $2 cycles in a row, so it's no longer put down to a busy Mac: it fails as broken work does. Its tests:"
  while IFS= read -r line; do [ -z "$line" ] || log "  $line"; done < <(
    { sed -E "s/$(printf '\033')\[[0-9;]*m//g" "$TEST_LOG" | grep -E '(Test|Hook) timed out in|\[vitest-pool' | sort -u | head -20; failed_tests 0 | sed 's/^/FAIL /' | head -20; } || true)
  if [ -z "${GITHUB_ACTIONS:-}" ]; then
    copy="$HOME/.cache/aquatome/engine-held/$(tr / - <<<"$1").log"
    if mkdir -p "${copy%/*}" && cp "$TEST_LOG" "$copy"; then where=$copy; fi
  fi
  FAULT="${FAULT:+$FAULT; }$1 ran out of time $2 cycles in a row and failed as broken work: its tests' output is in $where"
}
HELD_DAYS=14
drop_old_held() {
  local cutoff branch
  cutoff=$(date -u -v-"$HELD_DAYS"d +%Y%m%dT%H%M%S 2>/dev/null || date -u -d "$HELD_DAYS days ago" +%Y%m%dT%H%M%S)
  for branch in $(git for-each-ref --format='%(refname:short)' "refs/heads/held/$1/"); do
    [[ "${branch##*/}" < "$cutoff" ]] || continue
    # One that can't go (a worktree someone is reading it in) mustn't stop the run.
    if drop_branch "$branch"; then log "$branch was held $HELD_DAYS days: dropped"; else log "$branch is past $HELD_DAYS days and couldn't be dropped"; fi
  done
}
# A batch's names, `batch_names <job>/<when>`, one a line: kept/<job>/<when>[-…], held/<job>/<when>[-…].
batch_names() { git for-each-ref --format='%(refname:short)' "refs/heads/kept/$1" "refs/heads/kept/$1-*" "refs/heads/held/$1" "refs/heads/held/$1-*"; }
# A batch one_name leaves under two names is processed by no run until a person puts its names right, so it mustn't sit
# unnoticed (the chief of staff, 14 Nov): the first run that leaves it says so in FAULT, which fails the run, and on the
# Mac again once a day while it lasts, not every run. Each run that leaves it counts in the clone's record
# (TWO_NAMES_FILE, a line a batch: "<job>/<when>\t<runs>\t<last FAULT, epoch seconds>\t<why>"), which
# scripts/mac-status.py lists, and the record goes once the batch has one name or none (forget_two_names). A runner keeps
# nothing past its run, so in the cloud each run that leaves it says so. `two_names <job>/<when> <why>`: once a run.
TWO_NAMES_FILE=aquatome-two-names
TWO_NAMES_EVERY=82800 # 23 h: a part's run near the same hour the next day says it again
two_names() {
  local file now runs last
  [[ " ${SPLIT:-} " != *" $1 "* ]] || return 0
  SPLIT="${SPLIT:-} $1"
  engine_clone || { FAULT="${FAULT:+$FAULT; }$2"; return 0; }
  file="$(git rev-parse --absolute-git-dir)/$TWO_NAMES_FILE"
  now=$(date +%s)
  read -r runs last < <(awk -F'\t' -v k="$1" '$1 == k { print $2, $3 }' "$file" 2>/dev/null) || true
  runs=$((${runs:-0} + 1))
  if [ $((now - ${last:-0})) -ge "$TWO_NAMES_EVERY" ]; then
    FAULT="${FAULT:+$FAULT; }$2 (left by $runs run$([ "$runs" = 1 ] || echo s))"
    last=$now
  else
    log "$2 (left by $runs runs; said in FAULT once a day)"
  fi
  { awk -F'\t' -v k="$1" '$1 != k' "$file" 2>/dev/null || true; printf '%s\t%s\t%s\t%s\n' "$1" "$runs" "$last" "$2"; } >"$file.new" && mv "$file.new" "$file" ||
    log "$1's count of runs that left it couldn't be written: the next run says it in FAULT again"
}
# The record's lines for <job>'s batches that are no longer under two names, dropped. `forget_two_names <job>`.
forget_two_names() {
  local file line
  engine_clone || return 0
  file="$(git rev-parse --absolute-git-dir)/$TWO_NAMES_FILE"
  [ -f "$file" ] || return 0
  while IFS= read -r line; do
    case "$line" in "$1"/*) [ "$(batch_names "${line%%$'\t'*}" | grep -c .)" -gt 1 ] || continue ;; esac
    printf '%s\n' "$line"
  done <"$file" >"$file.new" && mv "$file.new" "$file" || log "the record of batches under two names couldn't be tidied"
}
# One batch is one run's work, by its job and its time: kept/<job>/<when>[-out<n>], then held/<job>/<when>[-out<n>], then
# held/<job>/<when>-tried. Under two names at once, a rename or a move half-worked (a run stopped between its two steps;
# before 14 Nov, a forced one), and each name would be processed, the work published twice (the chief of staff, 14 Nov).
# On one commit the old name goes, by its exact name: the newer is held over kept, tried over held, and within one of
# those no count over a count (a pass's rename; were it a time-out's from no count, it costs one more cycle, where the
# other way could hold work on a count with a pass in it), else the higher count. On different commits none of them is
# touched, and the run says so in a FAULT line. `one_name <branch>`: true when <branch> is its batch's one name, now or
# once the others are dropped; false, to leave it this run, otherwise.
one_name() {
  local job=${1#*/} when=${1##*/} names b rank top=-1 newest=
  job=${job%/*} when=${when%%-*}
  names=$(batch_names "$job/$when")
  [ "$(wc -l <<<"$names")" -gt 1 ] || return 0
  # shellcheck disable=SC2086 # branch names have no spaces
  if [ "$(git rev-parse $names | sort -u | wc -l)" -gt 1 ]; then
    # shellcheck disable=SC2086
    two_names "$job/$when" "$job/$when is on $(echo $names | sed 's/ /, /g'), on different commits: none of them is touched"
    return 1
  fi
  for b in $names; do
    case "$b" in
      held/*-tried) rank=300 ;;
      held/*-out[0-9]) rank=$((200 + $(outs "$b"))) ;;
      held/*) rank=299 ;;
      *-out[0-9]) rank=$((100 + $(outs "$b"))) ;;
      *) rank=199 ;;
    esac
    [ "$rank" -le "$top" ] || { top=$rank; newest=$b; }
  done
  for b in $names; do
    [ "$b" != "$newest" ] || continue
    if ! drop_branch "$b"; then
      log "$b is the same work as $newest and couldn't be dropped: neither is processed this run"
      # shellcheck disable=SC2086
      two_names "$job/$when" "$job/$when is on $(echo $names | sed 's/ /, /g'), the same work, and $b couldn't be dropped: none of them is processed"
      return 1
    fi
    log "$b is the same work as $newest, left by a rename that half-worked: dropped"
  done
  [ "$1" = "$newest" ]
}
# The work earlier runs of <job> kept, oldest first: each on main as it is now, swept and checked as any run's commit is,
# then pushed. Only tests that fail twice for real move it to held/<job>/<when>, never pushed, as the gate's crash keeps
# its work (gate_or_keep); anything else (tests out of time again, a push that didn't land, a clash it couldn't settle)
# keeps it for the run after. Then this run's own work starts from main. `publish_kept <job>`, after the run's install
# and merge drivers. In the cloud, the job's branches come from GitHub first.
publish_kept() {
  local branch held why as
  engine_clone || engine_cloud || return 0
  if engine_cloud; then
    net git fetch -q origin "+refs/heads/kept/$1/*:refs/heads/kept/$1/*" "+refs/heads/held/$1/*:refs/heads/held/$1/*" || log "the kept work on GitHub couldn't be fetched: left for the next run"
  fi
  [ "$1" != video-recheck ] || settle_video_recheck_outgoing || return 1
  drop_old_held "$1"
  forget_two_names "$1"
  for branch in $(git for-each-ref --sort=refname --format='%(refname:short)' "refs/heads/kept/$1/"); do
    # Gone already, the old name of a batch under two (one_name).
    git show-ref -q --verify "refs/heads/$branch" || continue
    one_name "$branch" || continue
    log "publishing $branch, kept by an earlier run"
    reset_recovery_checkout "$1" "$branch" || return 1
    if push_kept "$branch"; then
      finish_published_branch "$BRANCH" || return 1
      log "published $branch"
      net git fetch -q origin || true
      reset_recovery_checkout "$1" origin/main || return 1
      continue
    fi
    count_outs "$BRANCH"
    if [ -n "$KEPT_FAILED" ]; then
      # Held at the bound keeps its count, so its one more try out of time again is its last (retry_held); a real
      # failure ends the row.
      held="held/$(uncounted "${branch#kept/}")${OUT_FAILED:+-out$OUT_FAILED}"
      why="failed its tests twice"
      [ -z "$OUT_FAILED" ] || why="ran out of time $OUT_FAILED cycles in a row"
      if move_branch "$BRANCH" "$held"; then
        log "$branch $why: on $held, not published"
      else
        log "$branch $why and couldn't be moved to $held: it stays kept for the next run"
      fi
    else
      as=
      [ "$BRANCH" = "$branch" ] || as=", as $BRANCH"
      log "$branch isn't published yet ($KEPT_WHY): it stays kept for the next run$as"
      # Kept work held back by its records goes on to the next run, never silently: the run reports it when it ends, as
      # a failed run is reported (FAULT, engine-cycle.sh finish; the chief of staff, 13 Nov).
      [ -z "${MIGRATE_FAILED:-}" ] || FAULT="${FAULT:+$FAULT; }$branch isn't published: its photo records couldn't be migrated, and it stays kept"
      # So does work whose sweep didn't finish: kept, never held, as held work is dropped after HELD_DAYS.
      [ "$KEPT_WHY" != "$SWEEP_UNFINISHED" ] || FAULT="${FAULT:+$FAULT; }$branch isn't published: $SWEEP_UNFINISHED, and it stays kept"
    fi
    net git fetch -q origin || true
    reset_recovery_checkout "$1" origin/main || return 1
  done
  # On the Mac too since 14 Nov: until then a held batch there sat until someone renamed it by hand (13 Nov, three).
  retry_held "$1" || return 1
  # Kept work's failed migration is that work's: the run's own goes on to its own (video-cycle.sh tests with no merge).
  MIGRATE_FAILED=
}
# A video job's EXIT trap, last: a fault the job went on past (FAULT: kept work its photo records held back) fails the
# job and is reported on GitHub as a part's failed cycle is (engine-mac.yml), as engine-cycle.sh's finish does for the
# parts. Without it a video job that kept work back exited 0 and said nothing (Astra's read, 13 Nov). A job that failed
# already keeps its own status. `fault_exit <status> <job>`.
fault_exit() {
  local status=$1
  if [ -n "${FAULT:-}" ]; then
    log "$FAULT"
    [ "$status" != 0 ] || status=1
    [ -n "${GITHUB_ACTIONS:-}" ] || gh workflow run engine-mac.yml -R deathemperor/aquatome.com -f part="$2" -f why="exit $status: $FAULT" || true
  fi
  exit "$status"
}
drop_published_branch() {
  git branch -q -D "$1" && return 0
  log "published $1 but its local branch could not be removed"
  return 1
}
finish_published_branch() {
  local batch queued
  case "$1" in
    kept/video-recheck/*|held/video-recheck/*)
      batch=$(video_recheck_recovery_parent "$1" 1) &&
        queued=$(video_recheck_batch_refs "$batch") &&
        drop_video_recheck_queue_refs "$queued" &&
        clear_video_recheck_outgoing "$batch"
      ;;
    *) drop_published_branch "$1" ;;
  esac
}
# Each held branch of <job> not yet tried again, once main's code (anything but the engine's output and the docs) has
# changed since the main it was checked on: published as kept work is, or, failing its tests for real again, or out of
# time in OUT_CYCLES tries in a row (count_outs), moved to <branch>-tried, which nothing tries again. Out of time fewer
# times, or not pushed, it stays held for the next run's try.
retry_held() {
  local branch base tested tried why as
  for branch in $(git for-each-ref --sort=refname --format='%(refname:short)' "refs/heads/held/$1/"); do
    case "$branch" in *-tried) continue ;; esac
    git show-ref -q --verify "refs/heads/$branch" || continue
    one_name "$branch" || continue
    tested=$branch
    if [ "$1" = video-recheck ]; then tested=$(video_recheck_recovery_parent "$branch" 2) || return 1; fi
    base=$(git merge-base "$tested" origin/main) || continue
    git diff --quiet "$base" origin/main -- . ':!content' ':!sources' ':!engine-state' ':!docs' ':!*.md' && continue
    log "trying $branch once more: main's code has changed since it was held"
    reset_recovery_checkout "$1" "$branch" || return 1
    if push_kept "$branch"; then
      finish_published_branch "$BRANCH" || return 1
      log "published $branch"
      net git fetch -q origin || true
      reset_recovery_checkout "$1" origin/main || return 1
      continue
    fi
    count_outs "$BRANCH"
    if [ -n "$KEPT_FAILED" ]; then
      tried="$(uncounted "$branch")-tried"
      why="failed its tests again"
      [ -z "$OUT_FAILED" ] || why="ran out of time $OUT_FAILED cycles in a row"
      if move_branch "$BRANCH" "$tried"; then
        log "$branch $why: on $tried, not tried again"
      else
        log "$branch $why and couldn't be moved to $tried: it stays held"
      fi
    else
      as=
      [ "$BRANCH" = "$branch" ] || as=", as $BRANCH"
      log "$branch isn't published yet ($KEPT_WHY): it stays held for the next run's try$as"
    fi
    net git fetch -q origin || true
    reset_recovery_checkout "$1" origin/main || return 1
  done
}
# Pages a later run put on main while this work was kept, and that this work wrote too: main's stay as main has them. They
# are live under main's names: at 03:14 on 14 Nov a kept batch landing on four fish pages live since 02:49 gave them its
# own names, and their first addresses answered 404. A page is its folder (content/<kind>/<id>/): one main added, not
# there when <branch> was cut, goes out as main has it, whole, and the kept work's files in it are dropped; the engine
# translates main's page in a later cycle. Until 14 Nov it went file by file, and main's entity.json could go out beside
# the kept work's translation of another draft, half one page and half another (the chief of staff, that day). Any other
# file both added (one in a folder that was there, a page of one file such as content/gallery/<id>.json) goes back to
# main's. Added is absent where <branch> was cut, renames not followed: git's rename detection read a page main moved to
# a path the kept work also wrote as moved, not added, and the kept version won (that day too). The kept work's are what
# any of its commits added, not only what its last one has: the rebase replays each commit, and a page it added and a
# later commit deleted was added on main's and then deleted, main's page with it (Codex's read, 14 Nov). All in a commit
# of its own. `main_pages <branch> [<main>]`, after the pull.
main_pages() {
  local base ours theirs shared page_dirs pages files upstream=${2:-origin/main}
  if ! base=$(git merge-base "$1" "$upstream") ||
    ! ours=$(ever_added "$base" "$1") || ! theirs=$(added "$base" "$upstream"); then
    log "main's pages: could not compare the added files"
    return 1
  fi
  shared=$(comm -12 <(printf '%s\n' "$ours") <(printf '%s\n' "$theirs")) || return 1
  ours=$(added_page_dirs <<<"$ours") && theirs=$(added_page_dirs <<<"$theirs") || return 1
  page_dirs=$(comm -12 <(printf '%s\n' "$ours") <(printf '%s\n' "$theirs")) || return 1
  pages=$(
    while IFS= read -r page; do
      [ -n "$page" ] || continue
      entry=$(git ls-tree --full-tree "$base" -- "$page") || exit 1
      [ -n "$entry" ] || printf '%s\n' "$page"
    done <<<"$page_dirs"
  ) || return 1
  files=$(
    while IFS= read -r file; do
      [ -n "$file" ] || continue
      grep -qxF "${file%/*}" <<<"$pages" || printf '%s\n' "$file"
    done <<<"$shared"
  ) || return 1
  [ -n "$pages$files" ] || return 0
  # shellcheck disable=SC2086 # content paths have no spaces
  git checkout --no-overlay "$upstream" -- $pages $files || return 1
  git diff --cached --quiet && return 0
  commit_reconciled_changes "content: main's pages as main has them ($(grep -c . <<<"$pages" || true) pages and $(grep -c . <<<"$files" || true) other files a later run published first)" || return 1
  log "$1: $(grep -c . <<<"$pages" || true) pages and $(grep -c . <<<"$files" || true) other files a later run published first stay as main has them"
}
# The content files added between commits $1 and $2, renames not followed, sorted.
added() (
  set -o pipefail
  git diff --name-only --no-renames --diff-filter=A "$1" "$2" -- content | sort
)
# The content files any commit after $1 up to $2 added, renames not followed, sorted: one a later commit deleted too.
ever_added() (
  set -o pipefail
  git log --format= --name-only --no-renames --diff-filter=A "$1..$2" -- content | sed '/^$/d' | sort -u
)
added_page_dirs() (
  set -o pipefail
  sed -nE 's#^(content/[^/]+/[^/]+)/[^/]+$#\1#p' | sort -u
)
# After a pull that brought main's commits in, clean or not: a page's hold follows the record that won, so a release on
# main during a run stands, and so does a hold (main-holds.mjs says which pages and why; Page Recovery and the chief of
# staff, 16 Nov 2026). Only the hold moves, and only on a page whose text is main's. One whose text isn't never goes out
# open: it keeps the run's hold, or waits held for its next read, and one the merge holds already stays as merged and is
# counted in the log (main-holds.mjs; the chief of staff, 20 Nov). Each in a commit of its own.
# `main_holds <this run's HEAD before the pull> [<baseline>, @{u}] [recovery|sweep]` is 1 when it committed holds, so
# the caller checks again, as a clash does. It's 2 when the holds couldn't be compared, or their commit failed: the pull is
# undone in the ordinary publishing checkout, and the caller keeps the original commit for another try. A private
# video reconciliation leaves the snapshot available to archive and keeps the separately recorded batch.
CYCLE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
main_holds() {
  local up=${2:-} base out holds texts harms keeps unreads owns besides manuals merge_holds written
  [ -n "$up" ] || up='@{u}'
  if ! up=$(git rev-parse "$up") || ! base=$(git merge-base "$1" "$up"); then
    uncompared "$1" "main, or where this run left it, couldn't be found"; return 2
  fi
  # Recovery can start with work the older publisher already rebased and a stale fit record.
  if [ "$base" = "$up" ] && [ -z "${2:-}" ]; then return 0; fi
  if ! out=$(node "$CYCLE_DIR/main-holds.mjs" "$base" "$up" "$1" "${3:-}"); then
    uncompared "$1" "the pages main read during this run couldn't be compared"; return 2
  fi
  # What main-holds.mjs said, each kind of line apart; a list that can't be read publishes nothing.
  holds=$(sed -n 's/^hold //p' <<<"$out") && texts=$(sed -n 's/^text //p' <<<"$out") &&
    harms=$(sed -n 's/^harm //p' <<<"$out") && keeps=$(sed -n 's/^keep //p' <<<"$out") &&
    unreads=$(sed -n 's/^unread //p' <<<"$out") && owns=$(sed -n 's/^own //p' <<<"$out") &&
    besides=$(sed -n 's/^beside //p' <<<"$out") && manuals=$(sed -n 's/^manual //p' <<<"$out") &&
    merge_holds=$(sed -n 's/^merge //p' <<<"$out") && written=$(sed -n -E 's/^(keep|unread|own|beside|manual|merge) //p' <<<"$out") ||
    { uncompared "$1" "the pages main read during this run couldn't be listed"; return 2; }
  [ -z "$texts" ] || log "$(grep -c . <<<"$texts") pages main read during this run have main's record and this run's text, left as merged: $(head -5 <<<"$texts" | tr '\n' ' ')"
  [ -z "$harms" ] || log "$(grep -c . <<<"$harms") pages main read during this run stay held: another of their languages is held for harm: $(head -5 <<<"$harms" | tr '\n' ' ')"
  if [ -n "$written" ]; then
    # shellcheck disable=SC2086 # content paths have no spaces
    { git add -- $written && commit_reconciled_changes "content: holds on $(grep -c . <<<"$written") pages as this run's push ends"; } || { uncompared "$1" "this run's holds couldn't be committed"; return 2; }
    if [ -n "$keeps" ]; then
      if [ "${3:-}" = recovery ]; then
        log "$(grep -c . <<<"$keeps") recovered pages held on the final tree: $(head -5 <<<"$keeps" | tr '\n' ' ')"
      elif [ "${3:-}" = sweep ]; then
        log "$(grep -c . <<<"$keeps") pages held after the sweep: $(head -5 <<<"$keeps" | tr '\n' ' ')"
      else
        log "$(grep -c . <<<"$keeps") pages main read during this run have main's record and this run's text: held until their next read: $(head -5 <<<"$keeps" | tr '\n' ' ')"
      fi
    fi
    [ -z "$unreads" ] || log "$(grep -c . <<<"$unreads") pages both sides changed, whose text together no record read: held until their next read: $(head -5 <<<"$unreads" | tr '\n' ' ')"
    [ -z "$owns" ] || log "$(grep -c . <<<"$owns") pages main read during this run take main's hold on this run's file, as its record read their text: $(head -5 <<<"$owns" | tr '\n' ' ')"
    [ -z "$besides" ] || log "$(grep -c . <<<"$besides") pages held beside another of their languages held for harm: $(head -5 <<<"$besides" | tr '\n' ' ')"
    [ -z "$manuals" ] || log "$(grep -c . <<<"$manuals") translations held by the manual registry: $(head -5 <<<"$manuals" | tr '\n' ' ')"
    [ -z "$merge_holds" ] || log "$(grep -c . <<<"$merge_holds") translations held after checking the merged text: $(head -5 <<<"$merge_holds" | tr '\n' ' ')"
  fi
  if [ -n "$holds" ]; then
    # shellcheck disable=SC2086
    git checkout "$up" -- $holds || { uncompared "$1" "main's holds couldn't be restored"; return 2; }
    if ! git diff --cached --quiet; then
      commit_reconciled_changes "content: main's holds on $(grep -c . <<<"$holds") pages main read during this run" ||
        { uncompared "$1" "main's holds couldn't be committed"; return 2; }
    elif [ -z "$written" ]; then
      return 0
    fi
    log "$(grep -c . <<<"$holds") pages main read during this run take main's hold, as its record has it: $(head -5 <<<"$holds" | tr '\n' ' ')"
  fi
  [ -n "$holds$written" ] || return 0
  return 1
}
# main_holds' failure: said, and the pull undone, back to the run's commit $1.
uncompared() {
  if [ -n "${video_publish_head:-}" ]; then
    log "main's holds: $2, leaving the video recheck queued"
    return 0
  fi
  log "main's holds: $2, so this run's work isn't published: the pull is undone"
  git reset -q --hard "$1" 2>/dev/null || log "the pull couldn't be undone: this run's commit is $1"
}

# from_main loads these rules once. A video recheck that pulls new rules leaves its work for the next process.
video_recheck_rules_current() {
  [ -n "${AQ_SCRIPT_HEAD:-}" ] &&
    git diff --quiet "$AQ_SCRIPT_HEAD" HEAD -- \
      scripts/cycle-checks.sh scripts/video-recheck.sh scripts/video-recheck-publish.sh \
      .nvmrc .npmrc pnpm-workspace.yaml pnpm-lock.yaml ':(glob)**/package.json'
}
VIDEO_RECHECK_PENDING_REF=refs/aquatome/video-recheck/pending
VIDEO_RECHECK_PENDING_QUEUE_PREFIX='content: queue video recheck on '
video_recheck_pending() {
  git for-each-ref --format='%(objectname)' "$VIDEO_RECHECK_PENDING_REF"
}
video_recheck_queue_archive() {
  printf '%s/video-recheck-queue.%s' "${TEST_FAILURES_DIR:-"$HOME/.cache/aquatome/engine-check-failures"}" "$1"
}
# Keep the queue name and both commit identities before attempting either queue ref write.
video_recheck_record_pending_queue() {
  local pending record
  pending=$(video_recheck_pending) || return 1
  [ -n "$pending" ] || return 0
  [ "$pending" = "$1" ] || return 1
  if record=$(git commit-tree "$3^{tree}" -p "$3" -m "$VIDEO_RECHECK_PENDING_QUEUE_PREFIX$2") &&
    git update-ref "$VIDEO_RECHECK_PENDING_REF" "$record" "$pending"; then return 0; fi
  # A cache archive records the disposition even when this clone's refs are unwritable.
  archive_video_recheck_ref "$2" "$3" "$1"
}
# Keep the original batch and the failing checkout reachable from one ref. The ref's tree
# shows what failed. Recovery starts from its first parent and remembers the second for the retry gate.
VIDEO_RECHECK_RECOVERY_SUBJECT='content: record video recheck recovery'
video_recheck_recovery_commit() {
  local tested
  tested=$(git rev-parse HEAD) || return 1
  if [ "$tested" = "$1" ]; then printf '%s\n' "$tested"; return; fi
  git commit-tree "$tested^{tree}" -p "$1" -p "$tested" -m "$VIDEO_RECHECK_RECOVERY_SUBJECT"
}
video_recheck_recovery_parent() {
  local subject
  subject=$(git show -s --format=%s "$1") || return 1
  if [ "$subject" = "$VIDEO_RECHECK_RECOVERY_SUBJECT" ]; then
    git rev-parse "$1^$2"
  else
    git rev-parse "$1"
  fi
}
# A held ref can point to a record with the original batch as its first parent.
video_recheck_batch_refs() {
  local branches branch original
  branches=$(git for-each-ref --format='%(refname)' refs/heads/kept/video-recheck/ refs/heads/held/video-recheck/) || return 1
  for branch in $branches; do
    original=$(video_recheck_recovery_parent "$branch" 1) || return 1
    if [ "$original" = "$1" ]; then printf '%s\n' "${branch#refs/heads/}"; fi
  done
}

VIDEO_RECHECK_OUTGOING=refs/aquatome/video-recheck/outgoing
record_video_recheck_outgoing() {
  git update-ref "$VIDEO_RECHECK_OUTGOING/$1/$2" "$2"
}
video_recheck_outgoing_commits() {
  git for-each-ref --format='%(objectname)' "$VIDEO_RECHECK_OUTGOING/$1/"
}
video_recheck_push_reached_main() {
  local commit
  for commit in $1; do
    if git merge-base --is-ancestor "$commit" "$2"; then return 0
    elif [ "$?" != 1 ]; then return 2; fi
  done
  return 1
}
clear_video_recheck_outgoing() {
  local refs ref commit
  refs=$(git for-each-ref --format='%(refname) %(objectname)' "$VIDEO_RECHECK_OUTGOING/$1/") || return 1
  while read -r ref commit; do
    [ -n "$ref" ] || continue
    git update-ref -d "$ref" "$commit" || return 1
  done <<<"$refs"
}
drop_video_recheck_queue_refs() {
  local branch
  for branch in $1; do drop_published_branch "$branch" || return 1; done
}
# Check recorded pushes before deciding whether to retry the queue.
settle_video_recheck_outgoing() {
  local refs batch queued outgoing main=''
  refs=$(git for-each-ref --format='%(refname:lstrip=4)' "$VIDEO_RECHECK_OUTGOING/") || return 1
  for batch in $(cut -d/ -f1 <<<"$refs" | sort -u); do
    queued=$(video_recheck_batch_refs "$batch") || return 1
    if [ -z "$queued" ]; then
      clear_video_recheck_outgoing "$batch" || return 1
      continue
    fi
    if [ -z "$main" ]; then main=$(video_recheck_fetch_main) || return 1; fi
    outgoing=$(video_recheck_outgoing_commits "$batch") || return 1
    if video_recheck_push_reached_main "$outgoing" "$main"; then
      log "main already contains the verified video recheck commit for $batch"
      drop_video_recheck_queue_refs "$queued" && clear_video_recheck_outgoing "$batch" || return 1
    elif [ "$?" != 1 ]; then return 1; fi
  done
}
# Read the commit fetched for this attempt, then use it even if main advances during a rebase.
video_recheck_fetch_main() {
  net git fetch -q origin main >&2 || return 1
  git rev-parse --verify 'FETCH_HEAD^{commit}'
}
video_recheck_rebase_attempt() {
  local upstream=$1 batch=$2 action="aquatome-video-recheck-$$-$RANDOM-$RANDOM" replayed history
  shift 2
  GIT_REFLOG_ACTION=$action net git rebase -q "$@" --no-update-refs --no-autosquash --no-rebase-merges "$upstream" "$batch" || return 1
  # Read the commits Git recorded when it updated HEAD for each pick.
  replayed=$(git reflog show --format=%H --basic-regexp --grep-reflog="^$action (pick):" HEAD) || return 1
  if [ -n "$replayed" ]; then
    VIDEO_RECHECK_REBASED=${replayed%%$'\n'*}
    history=$(git rev-list --first-parent "$upstream..$VIDEO_RECHECK_REBASED") || return 1
    if [ "$history" != "$replayed" ]; then
      log "the video recheck rebase includes commits outside its replay"
      return 1
    fi
  elif git merge-base --is-ancestor "$upstream" "$batch"; then
    VIDEO_RECHECK_REBASED=$batch
  else
    VIDEO_RECHECK_REBASED=$upstream
  fi
}
video_recheck_rebase() {
  local upstream=$1 batch=$2 clash
  if ! video_recheck_rebase_attempt "$upstream" "$batch"; then
    clash=$(git diff --name-only --diff-filter=U | tr '\n' ' ')
    git rebase --abort 2>/dev/null || return 1
    [ -n "$clash" ] || return 1
    log "another job changed the same files: $clash"
    if ! video_recheck_rebase_attempt "$upstream" "$batch" -X theirs; then
      git rebase --abort 2>/dev/null || true
      return 1
    fi
  fi
  if [ "$(git rev-parse HEAD)" != "$VIDEO_RECHECK_REBASED" ]; then
    log "the checkout moved after the video recheck rebase"
    return 1
  fi
}
# Keep the whole batch through the rebase, except a calendar that must be replanned on main.
# Comparing against the original base catches patches Git skipped after main applied and then reverted them.
video_recheck_batch_calendar() {
  local batch=$1 upstream=$2 pulled=$3 base tip edits calendar=content/curation.json combined status=0
  git merge-base --is-ancestor "$upstream" "$pulled" || return 1
  # The guide commit starts the batch, before any sweep commits. Main can already share part of that history.
  base=$(git log -1 --first-parent --format=%P --grep='^content: video guides checked again ' "$batch") || return 1
  if [ -z "$base" ]; then
    base=$(git merge-base "$pulled" "$batch") || return 1
    if [ "$base" = "$batch" ]; then base=$(git rev-parse "$batch^") || return 1; fi
  fi
  # Rebase considers patches in both histories, even when either side later undid its calendar edit.
  for tip in "$batch" "$upstream"; do
    edits=$(git rev-list -1 --full-history "$base..$tip" -- "$calendar") || return 1
    if [ -z "$edits" ]; then calendar=; break; fi
  done
  if [ "$pulled" != "$batch" ]; then
    combined=$(git merge-tree --write-tree --name-only --no-messages --merge-base="$base" "$pulled" "$batch" 2>/dev/null) || status=$?
    if [ -n "$calendar" ]; then
      # merge-tree prints the tree first, then unresolved paths. Only the calendar is replaced below.
      case "$status" in
        0) ;;
        1) [ "${combined#*$'\n'}" = "$calendar" ] || return 1 ;;
        *) return 1 ;;
      esac
      git diff --quiet "${combined%%$'\n'*}" "$pulled" -- . ":(exclude)$calendar" || return 1
    elif [ "$status" != 0 ] || [ "$combined" != "$(git rev-parse "$pulled^{tree}")" ]; then
      return 1
    fi
  fi
  printf '%s' "$calendar"
}
# Start the sweep from main's calendar, then plan with the pages and photos the sweep leaves.
restore_video_recheck_calendar() {
  git checkout "$1" -- content/curation.json || return 1
  git diff --cached --quiet || commit_reconciled_changes "content: restore main's calendar"
}

commit_reconciled_changes() {
  if [ -z "${video_publish_head:-}" ]; then
    git commit -q -m "$1"
    return
  fi
  # The video publishers carry an expected commit through reconciliation and verification.
  # A commit advances it only when the update succeeds against the old value.
  local tree commit
  tree=$(git write-tree) &&
    commit=$(git commit-tree "$tree" -p "$video_publish_head" -m "$1") &&
    git update-ref -m "$1" HEAD "$commit" "$video_publish_head" || return 1
  video_publish_head=$commit
}
# Content loaders can read ignored paths within their input directories. last-run.json is a local run report.
video_recheck_local_files() {
  git ls-files --others --exclude-standard "$@" &&
    git ls-files --others --ignored --exclude-standard "$@" -- \
      content sources engine-state docs/review apps/site/.hidden.json apps/site/test/fixture-content apps/site/test/engine-state \
      ':(exclude)engine-state/last-run.json'
}
# Content checks enumerate entity directories, even though Git cannot track a directory with no files.
video_recheck_empty_dirs() {
  local root fixture_state=apps/site/test/engine-state
  for root in content apps/site/test/fixture-content; do
    [ ! -d "$root" ] || find "$root" -depth -mindepth 2 -type d -empty "$@" || return 1
  done
  if [ -d "$fixture_state" ]; then find "$fixture_state" -depth -mindepth 1 -type d -empty "$@"; fi
}
video_recheck_tree() {
  local status files empty commit
  status=$(git status --porcelain=v1 --untracked-files=no) &&
    files=$(video_recheck_local_files) &&
    empty=$(video_recheck_empty_dirs -print) &&
    [ -z "$status$files$empty" ] && commit=$(git rev-parse "${1:-${video_publish_head:-HEAD}}^{commit}") || return 1
  [ "$(git rev-parse HEAD)" = "$commit" ] || return 1
  git rev-parse "$commit^{tree}"
}

video_recheck_open_worktree() {
  local phase=$1 base=$2 git_dir snapshot worktrees
  git_dir=$(git rev-parse --absolute-git-dir) || return 1
  snapshot="$git_dir/aquatome-video-$phase"
  worktrees=$(git worktree list --porcelain) || return 1
  if grep -Fx "worktree $snapshot" <<<"$worktrees" >/dev/null; then
    if [ -d "$snapshot" ]; then
      (cd "$snapshot" && archive_video_recheck_checkout) >&2 || return 1
    fi
    git worktree remove --force "$snapshot" >&2 || return 1
  fi
  git worktree add -q --detach --no-checkout "$snapshot" "$base" || return 1
  printf '%s\n' "$snapshot"
}

# A hard reset can replace an untracked file when the destination commit tracks that path.
reset_recovery_checkout() {
  local target=$2
  if [ "$1" = video-recheck ]; then
    if ! archive_video_recheck_checkout; then
      log "could not preserve the video recheck checkout before resetting"
      return 1
    fi
    case "$target" in
      kept/video-recheck/*|held/video-recheck/*)
        target=$(video_recheck_recovery_parent "$target" 1) || return 1
        ;;
    esac
  fi
  git reset -q --hard "$target"
}

# Keep untracked inputs outside the dedicated video recheck checkout so its sweep cannot stage them.
archive_video_recheck_inputs() {
  local parent=${TEST_FAILURES_DIR:-"$HOME/.cache/aquatome/engine-check-failures"} archive file to files
  files=$(video_recheck_local_files) || return 1
  if [ -z "$files" ]; then
    video_recheck_empty_dirs -delete
    return
  fi
  mkdir -p "$parent" || return 1
  archive=$(mktemp -d "$parent/video-recheck-inputs.XXXXXXXX") || return 1
  video_recheck_local_files -z > "$archive/paths" || return 1
  if [ ! -s "$archive/paths" ]; then
    rm "$archive/paths" && rmdir "$archive"
    return
  fi
  log "saving untracked video recheck files in $archive"
  while IFS= read -r -d '' file; do
    to="$archive/files/$file"
    mkdir -p "$(dirname "$to")" && mv -- "$file" "$to" || return 1
  done < "$archive/paths"
  video_recheck_empty_dirs -delete
}

# Preserve staged and working edits before a reset, even when an attempt could not commit a sweep.
archive_video_recheck_checkout() {
  archive_video_recheck_inputs || return 1
  if git diff --quiet && git diff --cached --quiet; then return 0; fi
  local parent=${TEST_FAILURES_DIR:-"$HOME/.cache/aquatome/engine-check-failures"} archive
  mkdir -p "$parent" || return 1
  archive=$(mktemp -d "$parent/video-recheck-checkout.XXXXXXXX") || return 1
  git rev-parse HEAD > "$archive/head" &&
    git diff --no-ext-diff --no-textconv --binary --cached > "$archive/staged.patch" &&
    git diff --no-ext-diff --no-textconv --binary > "$archive/working.patch" || return 1
  log "saved the video recheck checkout at $archive"
}

# Use only in the dedicated video recheck checkout.
prepare_video_recheck() {
  video_recheck_tree >/dev/null && return 0
  archive_video_recheck_inputs && video_recheck_tree >/dev/null
}

video_recheck_unchanged() {
  [ "$(video_recheck_tree)" = "$1" ] && return 0
  archive_video_recheck_inputs || log "could not save all files verification created"
  return 1
}

# Use the pinned checkout's engine, prompts and workspace packages. The publishing checkout already populated the store.
install_video_recheck_engine() {
  pnpm --filter @aq/engine... install --offline --frozen-lockfile --silent
}

reconcile_video_recheck() {
  local mode=$1 batch=$2 upstream=$3 pulled=$4 calendar=$5 before=$6
  local checked=${7:-} must_check=${8:-}
  local snapshot result reconciled migration recheck sweep='' hold_base hold_mode
  snapshot=$(video_recheck_open_worktree reconcile "$pulled") || return 1
  result=$(git -C "$snapshot" rev-parse --absolute-git-dir) || return 1
  result="$result/aquatome-reconcile-result"
  git -C "$snapshot" read-tree --reset -u "$pulled" || return 1
  if ! (
    cd "$snapshot" || exit 1
    CYCLE_DIR="$snapshot/scripts"
    video_publish_head=$pulled
    if [ "$mode" = recovery ] && ! main_pages "$batch" "$upstream"; then exit 1; fi
    install_video_recheck_engine || exit 1
    if [ "$mode" = recovery ] || [ "$upstream" != "$before" ]; then
      main_holds "$batch" "$upstream" || { [ "$?" = 1 ] || exit 1; }
    fi
    if [ -n "$calendar" ] && ! restore_video_recheck_calendar "$upstream"; then exit 1; fi
    if [ "$video_publish_head" != "$pulled" ]; then must_check=1; fi
    if [ "$upstream" != "$before" ] ||
      { [ "$mode" = recovery ] && { [ -n "$calendar$must_check${MIGRATE_FAILED:-}" ] ||
        [ "$(git rev-parse "$video_publish_head^{tree}")" != "$checked" ]; }; }; then
      sweep=1
    fi
    # Fresh reconciliation already compared the merged inputs. Only reconsider what the sweep changed.
    hold_base=$video_publish_head hold_mode=sweep
    if [ "$mode" = recovery ]; then hold_base=$upstream hold_mode=recovery; fi
    if [ -n "$sweep" ] && ! AQ_PHOTO_PRE_REBASE="$batch" sweep_merged strict; then exit 1; fi
    if [ -n "$calendar" ] && ! curate_merged_calendar strict; then exit 1; fi
    if [ "$mode" = recovery ] || [ -n "$sweep" ]; then
      main_holds "$batch" "$hold_base" "$hold_mode" || { [ "$?" = 1 ] || exit 1; }
    fi
    video_recheck_tree >/dev/null || exit 1
    printf '%s %s %s\n' "$video_publish_head" "${MIGRATE_FAILED:-0}" "${must_check:-0}" > "$result"
  ); then
    if (cd "$snapshot" && archive_video_recheck_checkout); then
      git worktree remove --force "$snapshot" || log "could not remove the video reconciliation checkout"
    fi
    return 1
  fi
  read -r reconciled migration recheck < "$result" || return 1
  git worktree remove --force "$snapshot" || return 1
  # Import only the reconciled commit. A change in the publishing checkout stays available for recovery to archive.
  video_recheck_tree "$pulled" >/dev/null &&
    git read-tree -m -u "$pulled" "$reconciled" &&
    git update-ref -m "video recheck: use the reconciled tree" HEAD "$reconciled" "$pulled" || return 1
  video_publish_head=$reconciled
  MIGRATE_FAILED=
  if [ "$migration" != 0 ]; then MIGRATE_FAILED=$migration; fi
  if [ "$mode" = recovery ] && [ "$recheck" != 0 ]; then check=1; fi
}

# The checked-out kept work on top of main, swept and checked, pushed. As push() does, lines both changed give way to the
# kept work's, a clash in the calendar plans it again, and after any merge it's swept and checked again. KEPT_FAILED
# when its tests failed for real; KEPT_WHY says why it isn't published; BRANCH, the branch's name now (a check that
# passed ends its row, ended_row). `push_kept [<branch>]`: in the cloud, GitHub's branch of that exact name is deleted in
# the same push as main's, both or neither, so work published is never published again from a branch left behind.
SWEEP_UNFINISHED="the sweep did not finish and commit"
push_kept() {
  local check=1 clash main head swept run video_recheck= batch pulled refreshed calendar='' outgoing checked_tree= verification_failed commit publish rejected_commit=
  local video_publish_head=''
  # Each branch's own: an earlier branch's failed migration says nothing of this one (Astra's read, 13 Nov).
  KEPT_FAILED= KEPT_WHY= MIGRATE_FAILED= PASS_UNRECORDED= BRANCH=${1:-}
  case "$BRANCH" in kept/video-recheck/*|held/video-recheck/*) video_recheck=1 ;; esac
  if [ -n "$video_recheck" ]; then
    batch=$(video_recheck_recovery_parent "$BRANCH" 1) || { KEPT_WHY="could not find the original video recheck batch"; return 1; }
  fi
  for _ in 1 2 3; do
    video_publish_head=
    if [ -n "$video_recheck" ] && ! prepare_video_recheck; then
      KEPT_WHY="the video recheck checkout had changes before recovery"
      return 1
    fi
    main=$(git rev-parse origin/main 2>/dev/null || true) run=$(git rev-parse HEAD) swept=
    if [ -n "$rejected_commit" ]; then
      if [ "$run" != "$rejected_commit" ]; then
        KEPT_WHY="the checkout moved after a rejected video recheck push"
        return 1
      fi
      # Reapply main's holds and the sweep to the original batch on each attempt.
      if ! git reset -q --hard "$batch"; then
        KEPT_WHY="could not return to the original video recheck batch"
        return 1
      fi
    fi
    if [ -n "$video_recheck" ]; then
      run=$batch
      if ! refreshed=$(video_recheck_fetch_main) || ! outgoing=$(video_recheck_outgoing_commits "$batch"); then
        KEPT_WHY="could not check whether the video recheck reached main"
        return 1
      fi
      if video_recheck_push_reached_main "$outgoing" "$refreshed"; then return 0
      elif [ "$?" != 1 ]; then KEPT_WHY="could not check whether the video recheck reached main"; return 1; fi
      if ! video_recheck_rebase "$refreshed" "$batch"; then
        KEPT_WHY="could not rebase the video recheck onto main"
        return 1
      fi
      main=$(git merge-base "$run" "$refreshed") || { KEPT_WHY="could not find the video recheck's base"; return 1; }
      pulled=$VIDEO_RECHECK_REBASED
      video_publish_head=$pulled
      if ! video_recheck_rules_current; then
        KEPT_WHY="video recheck rules changed during this run"
        return 1
      fi
      if ! calendar=$(video_recheck_batch_calendar "$batch" "$refreshed" "$pulled"); then
        KEPT_WHY="could not reconcile the video recheck batch with main"
        return 1
      fi
      if ! reconcile_video_recheck recovery "$batch" "$refreshed" "$pulled" "$calendar" "$main" "$checked_tree" "$check"; then
        KEPT_WHY="could not reconcile the video recheck in its private checkout"
        return 1
      fi
      swept=1
    else
      clash=
      if ! net git pull -q --rebase origin main; then
        clash=$(git diff --name-only --diff-filter=U | tr '\n' ' ')
        git rebase --abort 2>/dev/null || true
        net git pull -q --rebase -X theirs origin main || { git rebase --abort 2>/dev/null || true; KEPT_WHY="a clash with main"; return 1; }
        check=1
      fi
      refreshed=$(git rev-parse origin/main 2>/dev/null || true)
      replan_merged "$clash"
      # Main's pages put back is a tree the checks haven't seen: on a try after a lost push, back over what the sweep made of
      # them (Grok's read of 19652e876, 14 Nov). main_pages commits only when it changed something, and so do main's holds
      # (main_holds), after it: a page it put back whole is main's already.
      head=$(git rev-parse HEAD)
      if [ -n "$BRANCH" ] && ! main_pages "$BRANCH" "$refreshed"; then
        KEPT_WHY="could not restore main's pages"
        return 1
      fi
      main_holds "$run" "$refreshed" || { [ "$?" = 1 ] || { KEPT_WHY="its holds couldn't be compared with main's"; return 1; }; }
      [ "$(git rev-parse HEAD)" = "$head" ] || check=1
      # A clean pull that brought main's commits in is swept, as swept_pull says why. Before the work has passed on a newer
      # main, it's checked in full; once it has, its lost push goes again as a run's own push does (push(), swept_pull):
      # checked again only if the sweep changed more than the pages' dates or its reports, the calendar changed on both
      # sides, or the migration failed (swept_clean), whatever main's commits changed, code too. On 15 Nov the held photos run of the night before passed its checks and lost its
      # push three times, a full re-test of 30 to 50 minutes each on a hot Mac, while main took leads' merges, most with
      # code (the Site lead and the chief of staff, 15 Nov).
      # That sweep is the one the check sees, if it runs: a second would clear a failed migration's flag, and the tests
      # would pass a tree whose photo records weren't migrated, which push() never publishes (Grok's read).
      if [ "$refreshed" != "$main" ] && [ -z "$check" ]; then
        head=$(git rev-parse HEAD)
        AQ_PHOTO_PRE_REBASE="$run" sweep_merged || { KEPT_WHY=$SWEEP_UNFINISHED; return 1; }
        swept=1
        swept_clean "$head" "$main" "$refreshed" || check=1
      fi
    fi
    # Recovered video work can reuse a pass only for the exact tree it checked.
    if [ -n "$video_recheck" ] && { [ "$(git rev-parse "$video_publish_head^{tree}")" != "$checked_tree" ] || [ -n "$MIGRATE_FAILED" ]; }; then
      check=1
    fi
    if [ -n "$check" ] && [ -z "$swept" ]; then
      AQ_PHOTO_PRE_REBASE="$run" sweep_merged || { KEPT_WHY=$SWEEP_UNFINISHED; return 1; }
    fi
    if [ -z "$video_recheck" ]; then
      main_holds "$run" "$refreshed" recovery || { [ "$?" = 1 ] || {
        KEPT_WHY="its holds couldn't be compared with main's"
        return 1
      }; check=1; }
      if [ -n "$swept" ] && [ -z "$check" ]; then
        log "main moved and the sweep changed nothing the checks read: pushing again, not checked again, as a run's own push does"
      fi
    fi
    if [ -n "$check" ]; then
      if [ -n "$video_recheck" ]; then
        checked_tree=$(video_recheck_tree) || { KEPT_WHY="the video recheck checkout differed from its commit before verification"; return 1; }
      fi
      verification_failed=0
      verify_cycle "$video_publish_head" || verification_failed=$?
      if [ -n "$video_recheck" ] && { ! video_recheck_unchanged "$checked_tree" || [ "$verification_failed" = 2 ]; }; then
        KEPT_WHY="the video recheck checkout changed during verification"
        return 1
      fi
      if [ "$verification_failed" != 0 ]; then
        if [ -n "$TIMED_OUT" ]; then KEPT_WHY="tests out of time again"
        elif [ -n "${MIGRATE_FAILED:-}" ]; then KEPT_WHY="its photo records couldn't be migrated"
        else KEPT_FAILED=1; fi
        return 1
      fi
      check=
      [ -z "$BRANCH" ] || [ -n "$PASS_UNRECORDED" ] || ended_row
    fi
    publish=HEAD:main
    if [ -n "$video_recheck" ]; then
      commit=$video_publish_head
      if [ "$(video_recheck_tree)" != "$checked_tree" ]; then
        KEPT_WHY="the video recheck checkout differed from the verified tree before publishing"
        return 1
      fi
      if ! record_video_recheck_outgoing "$batch" "$commit"; then
        KEPT_WHY="could not record the outgoing video recheck commit"
        return 1
      fi
      publish="$commit:refs/heads/main"
    fi
    if engine_cloud && [ -n "$BRANCH" ]; then
      net git push -q --atomic origin "$publish" ":refs/heads/$BRANCH" && return 0
    else
      net git push -q origin "$publish" && return 0
    fi
    if [ -n "$video_recheck" ]; then rejected_commit=$commit; fi
    sleep "${PUSH_PAUSE:-30}"
  done
  KEPT_WHY="the push didn't land"
  return 1
}
# Which checks, the whole suite or the content's (the chief of staff, 16 Nov): four content runs every three hours each
# proved main's code again, an hour and a half through one queue, and at 06:40 that day the pages, sf and photos runs had
# been up 4.5 to 6.5 hours waiting on a test turn. A content run changes content, not code, and GitHub's unit tests run on
# every code commit to main (ci.yml). So when the code this run is about to publish on is exactly a main commit's code,
# and that commit's unit-test job finished green on GitHub, the run checks what it changed: the content, with the loader
# (check-content) and every test file that reads it, without the site's fixture builds, which read none (CONTENT_STEP,
# each package's test:content; the files left out are in scripts/content-tests.json, and ci.yml fails if one of them
# reads the content). Anything that can't be shown takes the whole suite, as before: code
# in this run's own commits, a commit GitHub hasn't finished (waited on up to UNIT_WAIT_SECONDS), one it cancelled or
# failed, GitHub not answering, an origin that isn't GitHub (the cycle tests' repositories), the cloud's runner (its
# token can't read checks). On the Mac the whole suite still runs once a day at a quiet hour (full_due), for the Mac
# itself drifting: an update, a tool's version. Each run's log says which path it took and why.
FULL_STEP='pnpm test'
CONTENT_STEP='pnpm engine check-content && pnpm test:content'
# What a content run writes and main's CI doesn't test (ci.yml's paths-ignore): the content, docs/review counted as it.
CONTENT_PATHS=(content engine-state sources docs/review)
UNIT_JOB='Unit tests, typecheck and browser checks'
UNIT_WAIT_SECONDS=${UNIT_WAIT_SECONDS:-1200}
FULL_STAMP="${FULL_STAMP:-$HOME/.cache/aquatome/full-suite-passed}"
DAILY_WHY="the whole suite: its daily run on this Mac"
# The newest commit on HEAD's line that changed anything but the content: HEAD's code is that commit's.
code_commit() { git log -1 --format=%H HEAD -- . "${CONTENT_PATHS[@]/#/:(exclude)}"; }
# GitHub's word on the unit-test job of commit $1: success, failure, cancelled…, pending while it runs, or nothing. A
# stand-in (AQ_UNIT_JOB, a command given the commit) for the tests; otherwise only for a GitHub origin, under net's limit.
# Only one of GitHub's own words: an error's body, or net's line when it gives up (log writes to stdout), is no answer.
unit_job() {
  local word
  if [ -n "${AQ_UNIT_JOB:-}" ]; then word=$("$AQ_UNIT_JOB" "$1"); else
    case "$(git remote get-url origin 2>/dev/null)" in *github.com[:/]deathemperor/aquatome.com*) ;; *) return 0 ;; esac
    word=$(GIT_NET_SECONDS=60 net gh api "repos/deathemperor/aquatome.com/commits/$1/check-runs?per_page=100" \
      --jq "[.check_runs[] | select(.name == \"$UNIT_JOB\") | if .status == \"completed\" then .conclusion else \"pending\" end] | if any(. == \"success\") then \"success\" elif any(. == \"pending\") then \"pending\" else (.[0] // \"\") end" 2>/dev/null)
  fi
  case "$word" in success | failure | cancelled | skipped | timed_out | action_required | neutral | stale | startup_failure | pending) echo "$word" ;; esac
}
# The whole suite's daily run on the Mac: none passed in 20 hours and it's a quiet hour (1 to 6), or the last pass is
# 30 hours old and it's outside the owner's working day (8 to 21). Never in that day: on 16 Nov the first run after #1484
# merged (photos, 11:10) found no pass stamped, counted that as past 30 hours and took the whole suite at 11:13 (the chief
# of staff); and a night's daily run that fails would have had every run of the next morning take it again, once its
# last pass was 30 hours old (a reader of #1516). A Mac with no pass stamped waits for the quiet hours. Only the
# daily run's own pass is stamped ($FULL_STAMP): a whole suite taken for another reason at 13:00 would put the next
# quiet window inside the 20 hours, and the run then went at a busy hour of the next day (a reader of #1484, 16 Nov).
# Unless another run took it in the last 12 hours ($FULL_STAMP.taken) and may still be at it: a pass is stamped only at
# its end, after a wait for the queue that has run past 4 hours, and the runs reach their checks an hour apart. A daily
# run whose checks fail gives it back for the next run to take.
full_due() {
  engine_clone || return 1
  [ -n "$(find "$FULL_STAMP" -mmin -1200 2>/dev/null)" ] && return 1
  [ -n "$(find "$FULL_STAMP.taken" -mmin -720 2>/dev/null)" ] && return 1
  local hour; hour=${AQ_HOUR:-$(date +%H)}; hour=${hour#0}
  [ "$hour" -ge 1 ] && [ "$hour" -le 6 ] && return 0
  [ "$hour" -lt 8 ] || [ "$hour" -ge 22 ] || return 1
  [ -e "$FULL_STAMP" ] && [ -z "$(find "$FULL_STAMP" -mmin -1800 2>/dev/null)" ]
}
# CHECKS_STEP, the step this commit takes, and CHECKS_WHY, why.
checks_for() {
  local code word waited=0 asked=$SECONDS said_waiting=
  CHECKS_STEP=$FULL_STEP
  if engine_cloud; then CHECKS_WHY="the whole suite: the cloud's runner doesn't read GitHub's checks"; return; fi
  if full_due; then
    mkdir -p "$(dirname "$FULL_STAMP")" && touch "$FULL_STAMP.taken"
    CHECKS_WHY=$DAILY_WHY; return
  fi
  code=$(code_commit)
  if [ -z "$code" ] || ! git merge-base --is-ancestor "$code" origin/main 2>/dev/null; then
    CHECKS_WHY="the whole suite: this run's own commits change code"; return
  fi
  for (( ; ; )); do
    word=$(unit_job "$code")
    # By the clock, GitHub's answers' own time too.
    waited=$((SECONDS - asked))
    [ "$word" = pending ] && [ "$waited" -lt "$UNIT_WAIT_SECONDS" ] || break
    [ -n "${said_waiting:-}" ] || log "GitHub's unit tests on ${code:0:9}, the code this run publishes on, are still running: waiting up to $((UNIT_WAIT_SECONDS / 60)) min"
    said_waiting=1
    sleep "${UNIT_POLL_SECONDS:-60}"
  done
  if [ "$word" = success ]; then
    CHECKS_STEP=$CONTENT_STEP
    CHECKS_WHY="the content's checks: its code is main's ${code:0:9}, whose unit tests passed on GitHub"
  else
    case "$word" in
      pending) word="still running after $((waited / 60)) min" ;;
      '') word="gave no answer" ;;
      *) word="ended $word" ;;
    esac
    CHECKS_WHY="the whole suite: GitHub's unit tests on ${code:0:9}, the code this run publishes on, $word"
  fi
}
# verify, as a content run's commit needs it: the checks checks_for picks, which build the site, if at all, from the
# tests' own fixture content. The real site (about 7,600 pages) isn't built here: that build was about 14 of the checks' 16 minutes on a GitHub runner and 1 to 3
# hours on this Mac at a load of 300 to 600 (2026-11-07), holding the lock while other jobs waited; no test reads it;
# and in the history read on 2026-11-07 it never failed where the tests passed. deploy.yml builds the real site before
# anything goes live and fails before the upload, so readers keep the live site and a "Deploy failed" issue opens.
verify_cycle() {
  local commit=${1:-} checkout=$PWD snapshot result=0 video_verify_tree=
  local CHECKS_SH=$CHECKS_SH
  TIMED_OUT=
  if [ -z "$commit" ] || [ -n "${MIGRATE_FAILED:-}" ]; then
    verify_cycle_checks
    return
  fi

  # The queue can wait after the outer checkout was checked. Read only the candidate's files and check scripts.
  if ! snapshot=$(video_recheck_open_worktree verify "$commit") ||
    ! git -C "$snapshot" read-tree --reset -u "$commit" || ! cd "$snapshot"; then
    log "could not prepare a private checkout for video verification"
    return 2
  fi
  local video_publish_head=$commit
  CHECKS_SH="$snapshot/scripts/checks.sh"
  if pnpm install --offline --frozen-lockfile --silent && video_verify_tree=$(video_recheck_tree "$commit"); then
    verify_cycle_checks || result=$?
  else
    log "could not install dependencies or confirm the inputs for video verification"
    result=2
  fi
  if [ "$result" = 2 ] && ! archive_video_recheck_checkout; then
    log "could not archive the video verification checkout at $snapshot"
    cd "$checkout" || return 2
    return 2
  fi
  cd "$checkout" && git worktree remove --force "$snapshot" || return 2
  return "$result"
}

verify_cycle_checks() {
  local daily= result=0
  checks_for
  log "tests: $CHECKS_WHY"
  [ "$CHECKS_WHY" != "$DAILY_WHY" ] || daily=1
  verify "$CHECKS_STEP" || result=$?
  if [ "$result" != 0 ]; then
    [ -z "$daily" ] || rm -f "$FULL_STAMP.taken"
    return "$result"
  fi
  [ -z "$daily" ] || touch "$FULL_STAMP"
  return 0
}

# Before the checks: the cycle's commit on top of main as it is now. A cycle runs for hours from the main it started on,
# and a test that main failed then and has fixed since would hold back all of the cycle's pages: the pages part of
# 2026-11-06 started from a main whose page-vectors test failed, fixed 11 minutes later, and lost 229 files at its check.
# A clash with what landed meanwhile is left to push(), which settles it and checks again.
# Main's changes and this run's meet only at a merge: a card from main and a summary from this run can then disagree, which
# the sweep fixes and the tests fail on (the sf and pages runs of 2026-11-07 didn't publish over 30 such pages). So it runs
# again before those tests.
# Photo records in the format before 13 Nov 2026, which kept lettering read off a photo, fail the privacy test
# (photo-privacy.ts). A run on older code writes them, and they come in at a merge: on 13 Nov two engine pushes made on
# older code turned main red. So they're rewritten here first, with no model and no decision changed, before the sweep and
# the tests see them. A migration that fails publishes nothing, and the work is kept for the next run, which migrates and
# tests it again, never held for it (MIGRATE_FAILED; the Image Lead and the chief of staff, 13 Nov).
# A sweep that stops halfway publishes nothing either, whoever calls it: it may have taken a photo off one page and not yet
# put a cleared one back on another. Its callers keep the run's commit from before the sweep. One after a rebase is told
# that commit too (AQ_PHOTO_PRE_REBASE, last-photo.ts), to tell a photo this run put back from one main took off since.
sweep_merged() {
  if [ -n "${1:-}" ] && ! prepare_video_recheck; then return 1; fi
  MIGRATE_FAILED=
  pnpm engine photo-privacy --write || { MIGRATE_FAILED=1; log "photo records: the migration failed, so nothing is published"; }
  if ! pnpm engine sweep; then
    log "sweep: failed, so nothing is published"
    [ -z "${1:-}" ] || archive_video_recheck_inputs || log "could not save all files the sweep created"
    return 1
  fi
  git add content sources engine-state docs/review || return 1
  git diff --cached --quiet || commit_reconciled_changes "content: sweep on main as it is now"
}
# A clean pull at a push brings main's changes in as well: a photo put on the never-again list, a head picked. A page file
# merges item by item (merge-entity.mjs keeps an item one side changed), so a photo removed on main could come back on a
# page this run also changed, and stay for a cycle, until the next sweep (the chief of staff, 2026-11-12). So after a pull
# that brought main's commits in, the sweep runs on the merge, as after a clash. `swept_pull <main before the pull>` is
# true when the calendar changed on one side at most and the sweep had nothing to do, or changed only the pages' dates or
# its reports on content that loads (swept_clean), so the push goes ahead, and false otherwise, so the tests run again.
swept_pull() {
  [ "$(git rev-parse '@{u}' 2>/dev/null)" = "$1" ] && return 0
  local head status=0
  head=$(git rev-parse HEAD) || return 2
  AQ_PHOTO_PRE_REBASE="${2:-}" sweep_merged || return 2
  if [ -n "${2:-}" ]; then
    main_holds "$2" "$head" sweep || status=$?
    [ "$status" = 0 ] || return "$status"
  fi
  swept_clean "$head" "$1" "$(git rev-parse '@{u}')"
}
# The sweep after a pull dates the pages main's commits changed (content/page-dates.json, the sitemap's dates), so it
# changes that file at nearly every pull while main takes content, and each change was a full re-test: on 15 Nov the
# photos run, its checks passed, lost its push at 09:07 and was tested in full again for two pages' dates. Of the 85
# sweeps that reached main from 10 to 15 Nov, 58 changed that file alone, and 17 more only it and two of the sweep's own
# reports, or a report alone (SWEPT_REPORTS: the photo-subjects review note and the list of heads with no animal). The one
# test that reads those is the privacy test, which runs the photo records' guard over the real note and every engine-state
# file; the migration in sweep_merged rewrites the note and runs that guard on the merge (MIGRATE_FAILED if it fails), and
# of the two reports the sweep after it writes only the list, whose link and day the guard passes over (a reader's catch,
# 15 Nov). The daily report reads the list on main. No test reads a real page's date: the site's tests build from
# their fixture content, and the tests that load the real content only parse that file (load.ts). But the dates move
# because main brought pages, and that re-test was then the only check of main's new pages merged with this run's (a
# reader's catch, 15 Nov). So a sweep that changed only those files is checked by loading the content with the site's
# loader, everything in it, every language, the dates in their format (check-content, content-check.ts): 25 s to 3
# minutes on this Mac by its load, at low priority and under net's limit, with no turn in the checks queue. A load that
# fails or runs out of time, or anything else the sweep changed, is checked in full (the chief of staff, 15 Nov). The load
# doesn't stand for the other rules those tests hold the real content to, nor for files the loader doesn't open. One of
# those is checked in full whenever both sides changed it, sweep or none: the calendar (content/curation.json), which
# merges line by line and which this run and a lead's PR both write, so their merge is a calendar neither tested (no page
# twice in four weeks, every fish day's photo, the hand lists' guides; the photos part of 8 Nov; readers' catch and the
# Site lead, 15 Nov). When main didn't move in the pull, main's side changed nothing, and the test reads false.
# The same for the picture files merge-main-whole.mjs merges (.gitattributes) when both sides changed the same lines: those
# clashed and were checked in full until the driver merged them by record (a reader's catch, 16 Nov); the driver notes
# them against the commit the pull replayed onto.
# `swept_clean <HEAD before the sweep> <main before the pull> <main after it>` is true when the migration didn't fail, the
# calendar changed on one side at most, no picture file's lines clashed, and the sweep committed nothing, or only those
# files, on content that loads.
SWEPT_REPORTS='content/page-dates\.json|docs/review/photo-subjects\.md|engine-state/_photo-no-animal-heads\.json'
swept_clean() {
  [ -z "${MIGRATE_FAILED:-}" ] || return 1
  if ! git diff --quiet "$2" "$3" -- content/curation.json && ! git diff --quiet "$3" "$1" -- content/curation.json; then
    log "the calendar changed on main and in this run: checked again"
    return 1
  fi
  local clashed; clashed=$(grep -s "^$3 " "$(git rev-parse --git-path main-whole-clashes)" | cut -d' ' -f2- | tr '\n' ' ')
  if [ -n "$clashed" ]; then log "picture files with lines changed on both sides, merged by record: checked again ($clashed)"; return 1; fi
  [ "$(git rev-parse HEAD)" != "$1" ] || return 0
  local files; files=$(git diff --no-renames --name-only "$1" HEAD) || return 1
  [ -z "$(grep -vxE "$SWEPT_REPORTS" <<<"$files" || true)" ] || return 1
  net nice -n 10 pnpm engine check-content || { log "the content didn't load, or took too long: checked again"; return 1; }
  log "the sweep changed only the pages' dates or its reports, and the content loads as the site's loader loads it: not checked again"
}
# Work whose checks passed but whose push lost to main three times (each try pulled, swept and pushed while main moved
# on: five merges in forty minutes on 14 Nov, when the sf run lost three) is kept as work out of time is, and the next run
# publishes it first, after its own tests (publish_kept). Until then it stayed in the clone, whose next run starts from
# main and drops it. A branch of that name already there is never written over. `keep_lost_push <job> [<why> [<commit>]]`:
# why it wasn't pushed, by default the three lost tries; a comparison of main's holds that failed (main_holds) keeps the
# run's own commit before its pull, named, whatever HEAD is then.
keep_lost_push() {
  engine_clone || engine_cloud || return 0
  local branch saved why=${2:-push failed three times}; branch="kept/$1/$(date -u +%Y%m%dT%H%M%S)"
  if [ "$1" = video-recheck ]; then
    saved=$(git rev-parse --verify "${3:-HEAD}^{commit}") || return 1
    branch=$(keep_video_recheck_ref "$branch" "$saved" "$saved") || return 1
    log "$why: this run's work is kept on $branch for the next run"
    return
  fi
  if git show-ref -q --verify "refs/heads/$branch"; then log "$why, and $branch is already there: this run's work isn't kept"; return 1; fi
  keep_branch "$branch" "${3:-HEAD}" && log "$why: this run's work is kept on $branch for the next run"
}
# The calendar (content/curation.json) is one plan, not lines to blend. After a clash with a change on main, push()'s
# line-by-line merge kept some of each plan's days, and named one guide on two days running (the photos part of
# 2026-11-08, against an editor's re-plan): its tests failed and the part's photos waited a cycle. So when the calendar
# is among the clashing files ($1), it is main's, planned again on this cycle's photos, as the curate step plans.
replan_merged() {
  [[ " $1 " == *" content/curation.json "* ]] || return 0
  git checkout '@{u}' -- content/curation.json || return 1
  curate_merged_calendar
}
curate_merged_calendar() {
  if ! pnpm engine curate; then
    log "curate: failed"
    [ -z "${1:-}" ] || return 1
  fi
  git add content/curation.json || return 1
  git diff --cached --quiet || commit_reconciled_changes "content: the calendar planned again on main's"
}
# A clean pull here brings main's holds as push() does (main_holds): a species or plant page merges by field and never
# clashes, so a release on main before this pull would otherwise stay under the run's hold, and push(), whose base is then
# this main, wouldn't see it (a reader of #1505, 16 Nov 2026). The sweep and the checks come after it (engine-cycle.sh).
# False when main's holds couldn't be compared: the caller keeps the run's commit it started from and publishes nothing.
# Going on, a pull it failed to undo would leave push() nothing to compare (a reader of #1703).
# PRE_SWEEP_HEAD: the commit that pull rebased, for the sweep after it; empty when the clash left the work where it was.
catch_up() {
  local run; run=$(git rev-parse HEAD)
  PRE_SWEEP_HEAD=$run
  if net git pull -q --rebase; then main_holds "$run" || [ $? = 1 ] || return 1; return 0; fi
  PRE_SWEEP_HEAD=
  git rebase --abort 2>/dev/null || true
  log "main changed this cycle's files meanwhile: checking as it started, push() settles the clash"
}
# Start from GitHub's main, this very script too. git writes main's version as a new file, and bash keeps reading the one it
# started with, so a run went on with its old script against main's code: on 2026-11-08 a video run tested before it
# committed, as its old script did, though main's now commits first, and its failed tests left its work uncommitted. The
# run starts again from the top of main's script, once for each commit it resets to (AQ_SCRIPT_HEAD). Call it as
# The gate (gate.ts), last of the steps that write pages, timed for the Mac's load report (150 Opus reads at 3 jobs is real
# time on a big rewrite day). A crash stops the run before it publishes, and the run's work goes on a branch of its own,
# committed and never pushed, to gate and publish by hand: the next run's reset (from_main) would drop it uncommitted,
# and a commit left on main would go out ungated with a later push. `gate_or_keep "<commit message>" <paths it commits>`.
gate_or_keep() {
  local msg=$1 start=$SECONDS rc=0 branch
  shift
  pnpm engine gate || rc=$?
  log "gate: took $((SECONDS - start)) s"
  [ "$rc" -eq 0 ] && return 0
  if [ -n "$(git status --porcelain -- "$@")" ]; then
    branch="gate-crashed/$(date -u +%Y%m%dT%H%M%S)"
    if git checkout -q -b "$branch" && git add -- "$@" && git commit -q -m "$msg, gate crashed, not published $(date -u +%F)"; then
      log "gate: crashed, not publishing: this run's work is committed on $branch, not pushed"
    else
      log "gate: crashed, not publishing, and keeping this run's work on $branch failed"
    fi
  else
    log "gate: crashed, not publishing"
  fi
  return 1
}

# `from_main "$@"`. A fetch that fails ends the run, its last line saying why: until 13 Nov 2026 the run went on from the
# clone's old checkout, its old code included (an && list that fails doesn't stop a script under set -e).
from_main() {
  net git fetch -q origin && git checkout -q main && git reset -q --hard origin/main || exit
  [ "${AQ_SCRIPT_HEAD:-}" != "$(git rev-parse HEAD)" ] || return 0
  AQ_SCRIPT_HEAD="$(git rev-parse HEAD)"; export AQ_SCRIPT_HEAD
  exec bash "$0" "$@"
}
