# Setting up a computer

For the owner, once per computer. Everything runs with his own GitHub login, and the agents use it too.

## 1. The repository

You need Node 26, pnpm 12, `jq` and GitHub's command line, `gh`, signed in as yourself. `gh auth status` shows whether it is.

```sh
gh repo clone cerinoligutom/itabi
cd itabi
pnpm install
pnpm check
```

Git writes your address into every commit, for everybody to read. To keep it out, set `git config user.email` to the no-reply address that GitHub shows under Settings → Emails.

## 2. GitHub's rules, once

Only the owner runs these commands. First close the trial pull requests without merging them. Once `from-main.yml` is on `main`, pause merges. “Checks from main” may show in red until the policy is active. Find waiting runs with `gh run list --status waiting`, cancel each old one with `gh run cancel ID`, then run both commands from the latest `main`.

```sh
node scripts/github/apply.ts         # shows every step, changes nothing
node scripts/github/apply.ts --go    # does it
```

Check that “Workflows come from main” is active under Settings → Actions → Policies and that Settings → Rules requires `main / checks`, `main / agreement`, `main / owner` and `second-model`. Give every open pull request a new commit before merging again. Old results survive the switch. Wait for fresh checks, sign-off and any approval.

The old rules need `checks.yml` until the switch. The new policy blocks its runs, which may show in red. Remove it in the next pull request once the new checks have worked on GitHub.

- **If the script stops halfway,** the policy can already block the checks the old rules still require. No new commit can merge then. Fix the refused step and run the script again.
- **To go back** while `checks.yml` is still there, keep merges paused. Under Settings → Rules, require `checks`, `agreement` and `owner` from GitHub Actions, plus `second-model`, as before. Remove “Workflows come from main” under Settings → Actions → Policies. Check a fresh commit before resuming.
- **If `from-main.yml` itself breaks,** its repair is judged by the broken copy on `main`. Only the owner can suspend the affected rule under Settings → Rules for that one reviewed repair. Run the script again straight away and check a fresh commit.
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

Orca asks once before it runs the set-up in `orca.yaml`. Say yes: it installs the packages and picks ports.

If `env | grep ANTHROPIC` prints an address or a key, Claude Code uses that instead of your plan. Take it out of the shell that Orca starts.

## 4. The first session

Start a new Claude session in this folder, with Opus 5.6 and effort high, and say:

> You are the orchestrator of this repository. Read AGENTS.md, docs/how-we-work.md and docs/orchestrator.md, and run `orca skills get orchestration`. I name the models here, so pass them on to every worker: claude-sonnet-5-6, claude-opus-5-6, gpt-6.3-astra and deepseek-flash, with the effort that each issue gives. Work with one builder at a time. Before you hand out the first issue, tell me in at most five lines what you will do, who does it, and what you need from me. Then wait for my yes.
