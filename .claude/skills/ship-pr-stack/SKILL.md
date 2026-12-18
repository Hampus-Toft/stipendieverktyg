---
name: ship-pr-stack
description: Deliver a feature or rollout that needs several PRs as a GitHub stack of pull requests, each built on the one below, from a separate worktree. Use after plan-adr-rollout, or whenever the steps of one main issue are built before the earlier steps are merged.
---

# Ship a feature as a stack of pull requests

A stack is a chain of PRs where each one is based on the branch of the one
below it, and the bottom one is based on `main`. GitHub's native stacks merge
them bottom up and rebase the PRs above by themselves, both after a merge and
after a fix to a lower PR.

Each PR in the stack is still an ordinary PR: **use the `open-pull-request`
skill for every one of them** (issue first, one topic, branch name, commit
message, PR template, labels). `CONTRIBUTING.md` wins over this skill. This
skill adds only what is different for a stack.

## 1. Plan first

There is a main issue with a numbered PR plan and one sub-issue per PR
(`plan-adr-rollout` skill), and the owner has agreed to the plan. If users
would see unfinished work, step 1 adds a feature toggle that is off by default
(CONTRIBUTING.md, section 4).

## 2. Work in your own worktree

The owner reviews in the main checkout, so never switch branches there. Make a
worktree for the feature, starting from the newest `main`:

```bash
git fetch origin main
git worktree add ../stipendieverktyg-<issue> -b <type>/<sub-issue>-<short-description> origin/main
cd ../stipendieverktyg-<issue>
```

Several features at once means several worktrees. Before you push, and again
before a merge, rebase cleanly onto `origin/main` (step 6).

## 3. Build every step, one branch each

For step *k*, branch from step *k-1*:

```bash
git switch -c <type>/<sub-issue>-<short-description>   # while on step k-1's branch
```

- **One commit per branch when you open the PR.** The PR is squash-merged and
  its commit message becomes the commit on `main`. Later review fixes are new
  commits (step 6). The message follows `open-pull-request`,
  step 4: Conventional title, a real body that says what and why,
  `Closes #<sub-issue>`. Never just `Refs #N`, and **no trailers**
  (`Co-authored-by:`, `Claude-Session:` or tool signatures).
- Run the checks in CLAUDE.md, "Before you finish", on every branch, not only
  the top one: each PR must leave `main` releasable on its own.
- An ADR in the stack is written with status **Accepted** already: merging its
  PR is the acceptance.

## 4. Open the PRs

Open them bottom up with `open-pull-request`, step 6. For a stack:

- **Base:** step 1 targets `main`; step *k* targets step *k-1*'s branch.
- **Self-contained:** everything a reviewer needs is in the PR or in issues
  linked from it. No proposal IDs or files that exist only on someone's
  computer, no links outside the repository, no chat or session links, no
  "Generated with ..." line.
- **Notes for the reviewer:** say it is step *k* of *n* in the stack of
  #<main issue>, and which PR it builds on.
- **Assign** the owner. A review request to the owner usually fails with
  422, because PRs made with the owner's token have the owner as author;
  assigning is enough then.

```bash
gh api repos/{owner}/{repo}/issues/<pr>/assignees -f "assignees[]=<login>"
gh api repos/{owner}/{repo}/pulls/<pr>/requested_reviewers -f "reviewers[]=<login>"   # may 422; fine
```

## 5. Put every PR in the stack

A PR outside the stack is not rebased for you: when GitHub stopped at #162 in
the form designer rollout, it was because the stack held only the PRs below
it. Check membership with the `stack` field of `GET pulls/<n>` or by listing
the stacks:

```bash
gh api repos/{owner}/{repo}/stacks --jq '.[] | {number, open, prs: [.pull_requests[].number]}'
```

Add every PR that is missing, bottom first:

```bash
echo '{"pull_requests":[162,163,164]}' | gh api -X POST repos/{owner}/{repo}/stacks/<stack-number>/add --input -
```

If there is no stack yet, create it with the first PRs
(`POST repos/{owner}/{repo}/stacks` with the same body, bottom first), or ask
the owner to create it from the PR page. Then list the stacks again and check
that every PR of the plan is in it, in plan order.

## 6. Watch every PR and fix review comments

- **Watch all PRs in the stack** for review comments and CI results, not just
  the bottom one (in Claude Code: subscribe to the activity of each PR). Fix a
  comment on the branch it is about.
- **Let GitHub do the rebasing.** After a merge, GitHub retargets the next
  PR to `main` and rebases it. After a fix to a lower PR, GitHub also rebases
  the PRs above it, as long as the fix is made the right way:
  - commit the fix **on the branch of the PR it belongs to**, as a new commit
    on top of that branch, and push it normally (no force-push);
  - do not rebase, merge or cherry-pick the branches above by hand.

  The squash merge folds the fix into the PR's one commit on `main`. The
  repository builds the squash message from all the PR's commit messages, so
  give the fix commit a real message too (what changed and why, no trailers,
  no "fix review comment"); it is added to the squash message. Only if GitHub reports that it cannot rebase
  the stack (a conflict), tell the owner which PRs are affected; they can use
  "Rebase stack" on the stack page or ask you to resolve the conflict.
- Before the owner merges, check that the bottom PR is green and based on the
  newest `main`.

## 7. Afterwards

When the last PR is merged, close the main issue with a one-line summary of
what was delivered, and remove the worktree (`git worktree remove`).
