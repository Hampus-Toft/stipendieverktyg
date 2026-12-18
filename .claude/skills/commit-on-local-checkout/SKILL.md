---
name: commit-on-local-checkout
description: Commit to the owner's own checkout of this repository on their Windows PC from a remote or sandboxed session (Claude's device folder tools), without disturbing the branch they are reviewing. Use when a change must land in the local clone rather than be pushed from a cloud clone.
---

# Commit in the owner's local checkout

Usually a change is pushed from a fresh clone and opened as a PR
(`open-pull-request` skill). Use this skill only when the commit has to be
made in the owner's own checkout on their PC, for example for a file that only
exists there. The owner reviews in that checkout, so **never switch its
branch, reset it, or stash in it**.

## 1. Know the traps

- **Line endings.** A Windows checkout can show nearly every file as modified.
  Usually that is CRLF only (`git diff --ignore-cr-at-eol --stat` is empty).
  It is not a real change: commit only your own paths, never `git add -A`.
- **No git identity** in the sandbox. Take the owner's name and e-mail from
  the existing history (`git log -1 --format='%an <%ae>' main`) and pass them
  per command; never write them into a file in the repository.
- **Lock files.** Git deletes its own `index.lock` and `HEAD.lock`. Where the
  sandbox may not delete files in the folder, every commit leaves a lock
  behind and the next git command fails with "File exists". Ask once for
  permission to delete files in the repository folder before the first git
  write (Claude: `device_request_delete_permission`).
- **`.github/` is write-protected** for remote file tools. Ask the owner
  before changing anything there another way.
- **No network to GitHub or npm** from the sandbox. Push and run tests from a
  cloud clone instead (step 4).

## 2. Commit without touching the checked-out branch

Use a temporary index, so neither the working tree, the real index nor
`HEAD` changes:

```bash
cd <repository>
export GIT_INDEX_FILE=.git/claude-tmp/index
mkdir -p .git/claude-tmp
git read-tree <base-branch>                    # start from the branch you build on
git add -- <your paths>                        # only your files
tree=$(git write-tree)
commit=$(GIT_AUTHOR_NAME="<name>" GIT_AUTHOR_EMAIL="<email>" \
         GIT_COMMITTER_NAME="<name>" GIT_COMMITTER_EMAIL="<email>" \
         git commit-tree "$tree" -p <base-branch> -F /tmp/message.txt)
git update-ref refs/heads/<type>/<issue>-<short-description> "$commit"
unset GIT_INDEX_FILE
```

If the owner asked for a normal commit on the current branch instead:

```bash
git -c user.name="<name>" -c user.email="<email>" commit -F /tmp/message.txt -- <your paths>
```

The message follows `open-pull-request`, step 4: Conventional title, a real
body, `Closes #NN`, and **no trailers**.

## 3. Check

```bash
git log -1 --stat <branch>            # only your paths
git status --short | head             # the working tree is as it was
ls .git/*.lock 2>/dev/null            # nothing left behind
```

Files must be UTF-8 with LF line endings (ADR 0007), even when Windows tools
wrote them: `file <path>` must not say "CRLF" or "BOM".

## 4. Get it to GitHub

The sandbox cannot push. Bundle the branch, move the bundle to a session that
can reach GitHub, and push from there:

```bash
git bundle create .git/claude-tmp/<branch-name>.bundle main..<branch>   # in the owner's checkout
git fetch <path to bundle> <branch>:<branch>                            # in the cloud clone
git push -u origin <branch>
```

Run the tests in the cloud clone too (`git archive <branch>` from the owner's
checkout if the branch is not pushed yet). Then open the PR with
`open-pull-request`, and delete `.git/claude-tmp/` when done.
