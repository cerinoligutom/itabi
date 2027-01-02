# Setting up a computer

For the owner, once per computer. Everything runs with his own GitHub login, and the agents use it too.

## 1. The repository

You need Node 26, pnpm 12, Docker, `jq` and GitHub's command line, `gh`, signed in as yourself. `gh auth status` shows whether it is.

```sh
gh repo clone cerinoligutom/itabi
cd itabi
pnpm install
pnpm check
```

Git writes your address into every commit, for everybody to read. To keep it out, set `git config user.email` to the no-reply address that GitHub shows under Settings → Emails.

## 2. GitHub's rules, once

Only the owner runs these commands, from the latest `main`.

```sh
node scripts/github/apply.ts         # shows every step, changes nothing
node scripts/github/apply.ts --go    # does it
node scripts/github/compare.ts       # names what differs between the rules on GitHub and the script, changes nothing
```

Both scripts are only for `cerinoligutom/itabi`. They say so, or refuse before they ask GitHub anything. `GH_HOST` comes first: if it is set, it has to be `github.com`. Then comes `GH_REPO`, which wins over the folder: if it names this repository, the scripts work on it from any folder, also from a clone of another one. Without `GH_REPO`, the remote of the folder decides: `upstream`, then `github`, then `origin`.

The last one looks at the rules for `main` and at “Workflows come from main”, not at the other settings. GitHub sometimes adds a setting of its own. Give it a value in `scripts/github/rules.ts`, in a pull request, and run the script again once that is merged.

Check that “Workflows come from main” is active under Settings → Actions → Policies and that Settings → Rules requires `main / checks`, `main / agreement`, `main / owner` and `second-model`.

Nothing merges while a rule is missing or weaker, except the one reviewed pull request that the way back or the repair needs. Before you take a rule away, turn auto-merge off where it waits (`gh pr merge NUMBER --disable-auto`) and cancel the waiting runs of other pull requests (`gh run list --status waiting`, `gh run cancel ID`). Once the rules are whole, also after the first run of the script, every pull request that was open under weaker ones needs a new commit, and fresh checks, sign-off and any approval, before it merges. Old results stay on a commit and would still count.

- **If the script stops halfway,** fix the refused step and run it again.
- **To go back** to checks that a pull request brings along, go to Settings → Rules and require `checks`, `agreement` and `owner` from GitHub Actions instead of the three `main / …`. Keep `second-model`. Remove “Workflows come from main” under Settings → Actions → Policies. Then open the one pull request of the way back. It brings back `.github/workflows/checks.yml` with `git checkout COMMIT^ -- .github/workflows/checks.yml`, where `git log --diff-filter=D -- .github/workflows/checks.yml` names the `COMMIT`. In `scripts/rules/workflow.test.ts`, it adds that file to the expected list of workflows, between the two there, and changes no other test. Run `pnpm format` before you commit. Merge it once it has passed its own checks, is signed off and you have approved it.
- **To go forth again,** run the script. Then take `checks.yml` and its line in that list out in the next pull request, or its refused runs show in red. Until the script has run, any pull request can bring checks that pass by themselves. If `from-main.yml` is what broke, repair it before that pull request.
- **If `from-main.yml` itself breaks,** its repair is judged by the broken copy on `main`. Only the owner can suspend the affected rule under Settings → Rules for that one reviewed repair. Merge it, and run the script again straight away.
- **[Renovate](https://github.com/apps/renovate)** brings new versions of packages. Install it for this repository only. It can wait until the app has some.

## 3. Orca

Add this folder as a project, then set these five:

| Setting                                     | Set it to                 | Why                                                                                                         |
| ------------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Agents → Permissions                        | Approve for me            | The default is full access: an agent can then do anything on the computer. A worktree does not hold it back |
| Agents without Approve for me               | Each agent's own settings | For DeepSeek Harness                                                                                        |
| Worker nesting limit                        | 1                         | Workers would otherwise start helpers of their own                                                          |
| Let coordinators approve worker permissions | Off                       | A permission stays your answer                                                                              |
| Keep computer awake                         | Agent                     | It stays on while something runs                                                                            |

Orca asks once before it runs the set-up in `orca.yaml`. Say yes: it installs the packages, picks ports and makes a small database in Docker. Without Docker, the set-up still finishes. The tests that need Docker fail, including two set-up tests, so `pnpm check` fails too.

If `env | grep ANTHROPIC` prints an address or a key, Claude Code uses that instead of your plan. Take it out of the shell that Orca starts.

## 4. The first session

Start a new Claude session in this folder, with Opus 5.6 and effort high, and say:

> You are the orchestrator of this repository. Read AGENTS.md, docs/how-we-work.md and docs/orchestrator.md, and run `orca skills get orchestration`. I name the models here, so pass them on to every worker: claude-opus-5-6, gpt-6.3-astra and deepseek-flash, with the effort that each issue gives. Work with one builder at a time. Before you hand out the first issue, tell me in at most five lines what you will do, who does it, and what you need from me. Then wait for my yes.
