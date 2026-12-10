#!/usr/bin/env bash
# move-to-own-repo.sh: make a new LOCAL repository whose root is the content of tattletale/, with its history.
#
#   bash move-to-own-repo.sh <fresh clone of SamuelJWebber.github.io> <new folder> [--branch main]
#
# What it does, in order:
#   1. Checks the source: a full (not shallow) clone, nothing uncommitted or untracked, the branch equal to its
#      origin copy, not the live working folder, and the output folder new or empty and outside both.
#   2. Copies the source with `git clone --no-local --single-branch --no-tags` into the new folder. The source is
#      only read. The copy's `origin` (the source's path on this machine) is removed by git-filter-repo at the end
#      of its run, and again here if it is still there. Nothing is fetched or pushed, no remote is added.
#   3. Rewrites the copy with git-filter-repo: the app's files become the root. TattleTale was called Curb Report
#      until the commit that created tattletale/ (b16634b, 2026-11-23); before it the same files lived in
#      curb-report/. Those earlier commits are kept, with curb-report/ mapped to the root. At the renaming commit
#      the root becomes exactly tattletale/. After it, curb-report/ (now a forwarding page that stays in the
#      Pages repository) is dropped. Every other folder of the Pages repository is dropped from every commit.
#   4. Checks its own work and stops with an error if any check fails: every kept commit's tree equals the
#      folder at that commit in the source, every commit that changed the folder is kept, the new head's tree
#      equals tattletale/ at the source head, no object is left that no commit reaches, no remote is left.
#   5. Prints a summary a person can check (also saved as .git/tt-move/summary.txt in the new repository).
#
# Running it again on the same fresh clone gives the same commits and the same tree hashes (git-filter-repo keeps
# authors, committers and dates, so the result is deterministic). The output folder must not exist or be empty.
# Needs bash, git 2.36 or later, and git-filter-repo (see README.md in this folder). Git Bash on Windows or Linux.
set -euo pipefail

APP_DIR=tattletale          # the app's folder in the Pages repository; becomes the new root
OLD_DIR=curb-report         # where the same files lived before the renaming commit
NEW_BRANCH=main             # the branch name in the new repository
LIVE_DIR=${TT_LIVE_DIR:-$HOME/code/SamuelJWebber.github.io}   # the live working folder: never used as the source

die() { printf 'move-to-own-repo: %s\n' "$*" >&2; exit 1; }
usage() { sed -n '2,4p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }

SRC= OUT= BRANCH=
while [ $# -gt 0 ]; do
  case "$1" in
    --branch) [ $# -ge 2 ] || usage; BRANCH=$2; shift 2 ;;
    -h|--help) usage ;;
    -*) die "unknown option $1" ;;
    *) if [ -z "$SRC" ]; then SRC=$1; elif [ -z "$OUT" ]; then OUT=$1; else usage; fi; shift ;;
  esac
done
[ -n "$SRC" ] && [ -n "$OUT" ] || usage

# ---------- tools ----------
FR=()
if git filter-repo --version >/dev/null 2>&1; then FR=(git filter-repo)
elif command -v git-filter-repo >/dev/null 2>&1 && git-filter-repo --version >/dev/null 2>&1; then FR=(git-filter-repo)
else
  for py in python3 python py; do
    if command -v "$py" >/dev/null 2>&1 && "$py" -m git_filter_repo --version >/dev/null 2>&1; then FR=("$py" -m git_filter_repo); break; fi
  done
fi
[ ${#FR[@]} -gt 0 ] || die "git-filter-repo not found. Install it with: python -m pip install --user git-filter-repo"
FR_VERSION=$("${FR[@]}" --version 2>/dev/null || true)

# ---------- the source ----------
[ -d "$SRC" ] || die "no such folder: $SRC"
SRC=$(cd "$SRC" && pwd -P)
lc() { printf '%s' "$1" | tr '[:upper:]' '[:lower:]'; }
inside() { case "$(lc "$1")/" in "$(lc "$2")"/*) return 0 ;; *) return 1 ;; esac; }   # $1 is $2 or below it
TOP=$(git -C "$SRC" rev-parse --show-toplevel 2>/dev/null) || die "$SRC is not a git working folder"
TOP=$(cd "$TOP" && pwd -P)
[ "$(lc "$TOP")" = "$(lc "$SRC")" ] || die "give the top folder of the clone ($TOP), not a folder inside it"
if [ -d "$LIVE_DIR" ]; then
  LIVE=$(cd "$LIVE_DIR" && pwd -P)
  inside "$SRC" "$LIVE" && die "$SRC is the live working folder (or inside it). Make a fresh clone elsewhere and give that."
fi
[ "$(git -C "$SRC" rev-parse --is-shallow-repository)" = false ] || die "the source is a shallow clone: its history is incomplete"
[ -z "$(git -C "$SRC" status --porcelain --untracked-files=normal)" ] || die "the source has uncommitted or untracked changes: use a fresh clone"
[ -n "$BRANCH" ] || BRANCH=$(git -C "$SRC" symbolic-ref --quiet --short HEAD) || die "the source is on no branch: give --branch"
SRC_HEAD=$(git -C "$SRC" rev-parse --verify --quiet "refs/heads/$BRANCH^{commit}") || die "no branch $BRANCH in the source"
if UP=$(git -C "$SRC" rev-parse --verify --quiet "refs/remotes/origin/$BRANCH^{commit}"); then
  [ "$UP" = "$SRC_HEAD" ] || die "$BRANCH ($SRC_HEAD) differs from origin/$BRANCH ($UP) in the source: use a fresh clone"
  UP_NOTE="equal to origin/$BRANCH as last fetched"
else
  UP_NOTE="no origin/$BRANCH in the source to compare with"
fi
APP_TREE=$(git -C "$SRC" rev-parse --verify --quiet "$SRC_HEAD:$APP_DIR") || die "no $APP_DIR/ at the head of $BRANCH"
SRC_STATE_BEFORE=$(git -C "$SRC" for-each-ref --format='%(objectname) %(refname)'; git -C "$SRC" status --porcelain)

# ---------- the output ----------
if [ -e "$OUT" ]; then
  [ -d "$OUT" ] && [ -z "$(ls -A "$OUT")" ] || die "$OUT already exists and is not empty. Give a new folder (or remove the old result yourself)."
fi
OUT=${OUT%/}
[ -d "$(dirname "$OUT")" ] || die "no such folder: $(dirname "$OUT")"
OUT=$(cd "$(dirname "$OUT")" && pwd -P)/$(basename "$OUT")     # resolved before anything is created
inside "$OUT" "$SRC" && die "the output folder is inside the source clone"
[ -n "${LIVE:-}" ] && inside "$OUT" "$LIVE" && die "the output folder is inside the live working folder"
git -C "$(dirname "$OUT")" rev-parse --show-toplevel >/dev/null 2>&1 && die "the output folder is inside another git repository; put it somewhere else"
mkdir -p "$OUT"

# ---------- where the app's files have been ----------
# R: the commit that created tattletale/ (the oldest commit on the branch that changed it).
R=$(git -C "$SRC" rev-list --topo-order "$SRC_HEAD" -- "$APP_DIR/" | tail -n 1)
[ -n "$R" ] || die "no commit on $BRANCH ever changed $APP_DIR/"
R_PARENT=$(git -C "$SRC" rev-parse --verify --quiet "$R^1" || true)
LEGACY=no
if [ -n "$R_PARENT" ]; then
  git -C "$SRC" cat-file -e "$R_PARENT:$APP_DIR" 2>/dev/null && die "$APP_DIR/ exists before $R: cannot tell where the app began"
  git -C "$SRC" cat-file -e "$R_PARENT:$OLD_DIR" 2>/dev/null && LEGACY=yes
fi
RENAMED=0
[ "$LEGACY" = yes ] && RENAMED=$(git -C "$SRC" diff -M --name-status "$R_PARENT" "$R" -- "$OLD_DIR/" "$APP_DIR/" | grep -c '^R' || true)
# Did anything else ever move into tattletale/? (Renames whose source is outside the two folders.)
FOREIGN=$(git -C "$SRC" log -M --diff-filter=R --name-status --format= "$SRC_HEAD" -- | awk -F'\t' -v a="$APP_DIR/" -v o="$OLD_DIR/" 'index($3, a) == 1 && index($2, a) != 1 && index($2, o) != 1' | wc -l | tr -d ' ')
[ "$FOREIGN" = 0 ] || die "$FOREIGN file(s) were renamed into $APP_DIR/ from other folders: decide about them before moving"

# ---------- copy the source; nothing is read from or written to any server ----------
git clone --quiet --no-local --single-branch --branch "$BRANCH" --no-tags -c core.autocrlf=false -c core.eol=lf "$SRC" "$OUT"
cd "$OUT"
META=.git/tt-move
mkdir -p "$META"

# Commits from R on (descendants of R on the branch, and R) keep tattletale/; the ones before keep curb-report/.
{ echo "$R"; git rev-list --ancestry-path "$R..$SRC_HEAD"; } > "$META/post-era"
# A post-era commit whose first parent is pre-era (R itself) gets its whole tree spelled out: the root becomes
# exactly tattletale/ there, whatever curb-report/ held.
{ git rev-list --parents -n 1 "$R"; git rev-list --parents --ancestry-path "$R..$SRC_HEAD"; } \
  | awk 'NR == FNR { post[$1] = 1; next } !($2 in post) { print $1 }' "$META/post-era" - > "$META/transition"
while read -r c; do git ls-tree -r -z "$c" "$APP_DIR/" > "$META/tree-$c"; done < "$META/transition"

# The commit callback (Python, run by git-filter-repo with `commit` in scope). Paths are bytes.
printf '%s\n' \
'g = globals()' \
'if "tt_state" not in g:' \
'    with open(".git/tt-move/post-era", "rb") as f: post = set(f.read().split())' \
'    with open(".git/tt-move/transition", "rb") as f: trans = set(f.read().split())' \
'    g["tt_state"] = (post, trans)' \
'post, trans = g["tt_state"]' \
"APP, OLD = b\"$APP_DIR/\", b\"$OLD_DIR/\"" \
'oid = commit.original_id' \
'kept = []' \
'if oid in trans:' \
'    with open(b".git/tt-move/tree-" + oid, "rb") as f: entries = [e for e in f.read().split(b"\0") if e]' \
'    kept.append(FileChange(b"DELETEALL"))' \
'    for e in entries:' \
'        meta, path = e.split(b"\t", 1)' \
'        mode, kind, sha = meta.split(b" ")' \
'        if kind != b"blob" or not path.startswith(APP): raise SystemExit("unexpected entry at the rename: %r" % (path,))' \
'        kept.append(FileChange(b"M", path[len(APP):], sha, mode))' \
'elif oid in post:' \
'    for c in commit.file_changes:' \
'        if c.filename.startswith(APP):' \
'            c.filename = c.filename[len(APP):]' \
'            kept.append(c)' \
'else:' \
'    for c in commit.file_changes:' \
'        if c.filename.startswith(APP): raise SystemExit("app folder changed before the rename: %s" % oid.decode())' \
'        if c.filename.startswith(OLD):' \
'            c.filename = c.filename[len(OLD):]' \
'            kept.append(c)' \
'commit.file_changes = kept' > "$META/callback.py"

PATHS=(--path "$APP_DIR/")
[ "$LEGACY" = yes ] && PATHS+=(--path "$OLD_DIR/")
if ! "${FR[@]}" "${PATHS[@]}" --commit-callback "$META/callback.py" > "$META/filter-repo.log" 2>&1; then
  tail -n 20 "$META/filter-repo.log" >&2
  die "git-filter-repo failed (log: $OUT/$META/filter-repo.log). Remove $OUT before trying again."
fi
for r in $(git remote); do git remote remove "$r"; done          # filter-repo removes origin; make sure
[ -z "$(git remote)" ] || die "a remote is still configured"
[ "$BRANCH" = "$NEW_BRANCH" ] || git branch -M "$BRANCH" "$NEW_BRANCH"
git reflog expire --expire=now --all
git gc --quiet --prune=now
git reset --quiet --hard "$NEW_BRANCH"

# ---------- checks ----------
ZERO=0000000000000000000000000000000000000000
MAP=.git/filter-repo/commit-map
[ -f "$MAP" ] || die "no commit map from git-filter-repo"
# 1. Every kept commit's tree equals the folder at that commit in the source (tattletale/ from R on, curb-report/ before).
awk -v z="$ZERO" 'NR > 1 && $2 != z' "$MAP" > "$META/kept"
awk 'NR == FNR { post[$1] = 1; next } { print $1 ":" (($1 in post) ? a : o) }' a="$APP_DIR" o="$OLD_DIR" "$META/post-era" "$META/kept" \
  | git -C "$SRC" cat-file --batch-check='%(objectname)' > "$META/want-trees"
awk '{ print $2 "^{tree}" }' "$META/kept" | git cat-file --batch-check='%(objectname)' > "$META/have-trees"
KEPT=$(wc -l < "$META/kept" | tr -d ' ')
SAME=$(paste -d' ' "$META/want-trees" "$META/have-trees" | awk '$1 == $2 && $1 ~ /^[0-9a-f]+$/' | wc -l | tr -d ' ')
[ "$SAME" = "$KEPT" ] || die "only $SAME of $KEPT kept commits have the folder's exact tree (see $META/want-trees and have-trees)"
# 2. Every commit that changed the folder is kept (merges aside: they are kept when both sides survive).
{ git -C "$SRC" rev-list --no-merges "$SRC_HEAD" -- "$APP_DIR/"
  if [ "$LEGACY" = yes ]; then git -C "$SRC" rev-list --no-merges "$R_PARENT" -- "$OLD_DIR/"; fi; } | sort -u > "$META/touched"
TOUCHED=$(wc -l < "$META/touched" | tr -d ' ')
LOST=$(awk 'NR == FNR { k[$1] = 1; next } !($1 in k)' "$META/kept" "$META/touched" | wc -l | tr -d ' ')
[ "$LOST" = 0 ] || die "$LOST commit(s) that changed the folder were dropped (see $META/touched)"
# 3. The new head is the app folder at the source head, byte for byte.
NEW_HEAD=$(git rev-parse HEAD)
NEW_TREE=$(git rev-parse "HEAD^{tree}")
[ "$NEW_TREE" = "$APP_TREE" ] || die "the new head's tree $NEW_TREE is not $APP_DIR/ at the source head ($APP_TREE)"
[ -z "$(git status --porcelain --untracked-files=all)" ] || die "the new working folder differs from its head"
# 4. Only one branch, no tags, no object that no commit reaches (so nothing of the other folders is left in .git).
REFS=$(git for-each-ref --format='%(refname)')
[ "$REFS" = "refs/heads/$NEW_BRANCH" ] || die "unexpected refs: $REFS"
ALL_OBJ=$(git cat-file --batch-all-objects --batch-check='%(objectname)' | wc -l | tr -d ' ')
REACH=$(git rev-list --objects --all | wc -l | tr -d ' ')
[ "$ALL_OBJ" = "$REACH" ] || die "$ALL_OBJ objects in .git but only $REACH reachable"
# 5. The source was only read.
SRC_STATE_AFTER=$(git -C "$SRC" for-each-ref --format='%(objectname) %(refname)'; git -C "$SRC" status --porcelain)
[ "$SRC_STATE_BEFORE" = "$SRC_STATE_AFTER" ] || die "the source clone changed during the run"

# ---------- summary ----------
COMMITS=$(git rev-list --count HEAD)
MERGES=$(git rev-list --count --merges HEAD)
FIRST=$(git log --format='%ad  %h  %s' --date=short HEAD | tail -n 1)
LAST=$(git log -1 --format='%ad  %h  %s' --date=short HEAD)
PATHS_EVER=$(git rev-list HEAD | while read -r c; do git ls-tree -r --name-only "$c"; done | sort -u | wc -l | tr -d ' ')
FILES_NOW=$(git ls-files | wc -l | tr -d ' ')
GIT_KB=$(du -sk .git | cut -f1)
LEGACY_N=0
[ "$LEGACY" = yes ] && LEGACY_N=$(git -C "$SRC" rev-list --count --no-merges "$R_PARENT" -- "$OLD_DIR/")
{
  echo "TattleTale: its own repository (local only, nothing pushed)"
  echo "  source clone       $SRC"
  echo "  source branch      $BRANCH at $SRC_HEAD ($UP_NOTE)"
  echo "  source $APP_DIR/    tree $APP_TREE"
  echo "  created at         $R ($(git -C "$SRC" log -1 --format='%ad, %s' --date=short "$R"))"
  if [ "$LEGACY" = yes ]; then
    echo "  earlier name       $OLD_DIR/: $LEGACY_N earlier commit(s) kept with $OLD_DIR/ as the root; $RENAMED of the files were renamed into $APP_DIR/ at $(git rev-parse --short "$R")"
  else
    echo "  earlier name       none found before $R"
  fi
  echo "  new repository     $OUT (branch $NEW_BRANCH, no remote)"
  echo "  new head           $NEW_HEAD"
  echo "  new head tree      $NEW_TREE  (equals the source's $APP_DIR/ tree: yes)"
  echo "  commits            $COMMITS ($MERGES merges); every one's tree equals the folder at that commit: $SAME of $KEPT"
  echo "  first              $FIRST"
  echo "  last               $LAST"
  echo "  commits that changed the folder, all kept: $TOUCHED"
  echo "  files now          $FILES_NOW; paths ever in history: $PATHS_EVER"
  echo "  objects in .git    $ALL_OBJ, all reachable; .git is ${GIT_KB} KB"
  echo "  git-filter-repo    $FR_VERSION (${FR[*]})"
  echo "  authors and committers (count, name, address):"
  git log --format='%an <%ae>%n%cn <%ce>' HEAD | sort | uniq -c | sort -rn | sed 's/^/    /'
  echo "Next: read README.md in tools/move/ ('On the day'). Nothing has been pushed; add a remote only when Sam has made the private repository."
} | tee "$META/summary.txt"
