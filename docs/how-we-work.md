# How we work

Everything that is planned, in progress or done stands on GitHub, in issues and pull requests. Nothing is tracked anywhere else, so any person or agent can pick up where the last one stopped.

## Who does what

| Job                                                       | Who                                 | Effort                                  |
| --------------------------------------------------------- | ----------------------------------- | --------------------------------------- |
| Plans, hands out issues, keeps GitHub up to date          | Claude Opus 5.6, the orchestrator   | high, and xhigh for a decision record   |
| Builds most issues                                        | Claude Opus 5.6                     | medium, or high where the issue says so |
| Builds the hard, closed ones, such as syncing and locking | GPT-6.3 Astra, in Codex             | high                                    |
| Reviews what Claude built                                 | GPT-6.3 Astra, in Codex             | medium, and high in guarded folders     |
| Reviews what Astra built                                  | Claude Opus 5.6, in a new session   | high                                    |
| Makes up data, wording files, tables of tests, guides     | DeepSeek Flash, in DeepSeek Harness | high                                    |
| Reviews what DeepSeek built                               | Claude Opus 5.6                     | medium                                  |
| Approves guarded changes and decisions, and tries the app | The owner                           |                                         |

- **The writer and the reviewer never come from the same company,** because models of one family are likely to share their blind spots.
- **DeepSeek never works in a guarded folder.**
- **If OpenAI’s safety check stops Astra in a review,** DeepSeek Flash reviews instead, high, also in a guarded folder, because a reviewer changes nothing. If that is refused as well, a new session of Claude Opus 5.6 does it, high, even if Claude built the change. One after the other, never at the same time. Nobody rewords a request to get past such a check. The sign-off counts like Astra’s, and the orchestrator says on the pull request who reviewed and why.
- Each issue names its builder, the effort and its reviewer. The orchestrator may change them, and says so in the issue.

## From issue to merge

1. **Ready.** An issue is ready when nothing blocks it any more. The orchestrator takes one from the current milestone and labels it `in-progress`.
2. **Build.** One worker gets one issue, in a worktree of its own. It reads the issue and the rules, writes the test, then the code, and runs `pnpm check`. Before the review, it lists under “Proof” what each part it changed accepts, refuses and promises, with the test for each line. For a guide, it follows the steps once as they are written. Steps that only the owner may do, such as changing a setting, it does not run. It tries what comes closest, such as a preview that changes nothing, and says which steps nobody tried.
3. **Pull request.** The worker opens it and fills in the template. When it is opened, it gets the owner as assignee, the milestone of its issue, the labels of its issue that name the area, and `guarded` if its issue has it or the change touches a guarded folder. The labels for the state stay on the issue. The issue is now `in-review`. For a fork, the owner first allows the checks to run under “Review deployments” → `fork`, on the run. A guarded change still needs its own approval in step 6.
4. **Review.** A second model reads the change in a new session, without having seen how it came about. It writes what it found, or signs off.
5. **Fix.** The builder settles every finding, with a change or with a reason. After two rounds without a sign-off, one more is allowed if everything found earlier is settled and what is left is small. The orchestrator tells the owner. If that round ends without a sign-off as well, the orchestrator gives the change to the other model, one effort higher. Where no third round is allowed, the orchestrator stops after two. It splits the issue, or gives it to the other model one effort higher.
6. **Approve.** Only for a guarded folder: the issue is now `needs-owner`. GitHub waits until the owner approves this very version, under “Review deployments”. That is on the run, not on the page of the pull request. A new commit asks again. Correcting the text of a guarded pull request starts the checks again and takes a waiting approval away.
7. **Merge.** `gh pr merge NUMBER --squash --auto` lets GitHub merge it by itself, once the checks have passed, the second model has signed off and the owner has approved.
8. **After.** The issue closes by itself, and the worktree goes. The checks run once more on `main`, because two changes that are fine alone can break together. **A red `main` comes before everything else.**

## Reviewing

Read the issue first, then the change, then the code around it. Look for what the checks cannot see:

- It does something other than the issue asked, or more.
- A test that would also pass without the change, or a check that was weakened.
- A sum on a screen, a sentence in the code, a fee or refund worked out inside a feature, the name of an outside company.
- What happens offline, on a second device, after closing the app halfway, with an old entry, with a wrong clock.
- Anything that looks like a real person's data, or like a secret.

**Look at everything in the first round,** and check the builder’s list against the change. Hold a change up only for:

- something wrong that ordinary use, an ordinary mistake or an attacker could cause
- a test that would miss it
- a breach of a rule in `AGENTS.md`, `docs/architecture.md` or `docs/sync-rules.md`, or anything in the list above, even if the result is right
- a point of the issue that is missing, or a change that goes beyond it
- a sentence that is not true, or that would leave somebody stuck

Everything else goes into the report. A later round first checks every finding that was open, and whether its change or its reason settles it. Then it looks at what changed since, and at what that touches. If you still come across something wrong elsewhere, say so: nobody signs off what they think is wrong.

A finding says where it is, what goes wrong for a person, and how to see it happen. Matters of taste stay out. Try to break the change yourself before you believe its tests.

A sign-off belongs to one commit. A new commit takes it away again:

```sh
gh api "repos/{owner}/{repo}/statuses/$(gh pr view NUMBER --json headRefOid --jq .headRefOid)" \
  -f state=success -f context=second-model -f description="MODEL, EFFORT: nothing open"
```

Whoever wrote a change never signs it off. GitHub cannot check that, because all agents use one account, so the sign-off names its model and effort, and the orchestrator compares them with the issue.

## Where an issue stands

| State       | How it shows                                                                           |
| ----------- | -------------------------------------------------------------------------------------- |
| Backlog     | Open, and something still blocks it                                                    |
| Ready       | Open, nothing blocks it, and none of the three labels below                            |
| In progress | `in-progress`: a worker has it                                                         |
| In review   | `in-review`: a pull request is open                                                    |
| Needs owner | `needs-owner`: it waits for an approval, an answer, or something only the owner can do |
| Done        | Closed: merged, or with a reason                                                       |

Labels carry the state, so one command shows it, and no board has to be kept in step.

- **A milestone is a phase.** Its description says when the phase is done.
- **A parent issue** groups the issues of one area, and shows how far it is.
- **“Blocked by”** says what has to come first. It is set as a link between issues, not only in words.
- **Labels** name the area. `guarded` means that the owner approves, `owner` that he has to do something in it himself, `decision` that a decision record comes first, and `clunky` that something works but feels wrong.
- An issue that somebody else opens waits until the owner gives it a milestone. Until then, no agent works on it.

## Decisions

Something in `docs/architecture.md` or `docs/sync-rules.md` changes only through a decision record in `docs/decisions/`. The same goes for the form of an entry and for a new outside service.

1. Copy `docs/decisions/0000-template.md` and give it the next number.
2. Say what changes, why, what it costs, and what else was looked at. One page is enough.
3. Open a pull request with only that file and the changed lines of the document.
4. The second model reviews it, and the owner approves it. The code comes after that, in an issue of its own.

Layout, wording, colours and the order of steps need no record.

## Updates

Renovate opens one pull request a week with new versions that are at least 14 days old. A second model reads what changed in them and signs off, like for any other change. New versions of the packages for encryption, sign-in, roles and storage come in a pull request of their own, and the owner merges that one himself.

## Trying things out

The owner uses the app and says what feels wrong, with the form “Something feels clunky”. The orchestrator turns that into issues. A finding from daily use goes before new features.
