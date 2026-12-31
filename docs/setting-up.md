# Setting up a computer

For the owner, once per computer. Everything runs with his own GitHub login, and the agents use it too.

## 1. The repository

You need Node 26, pnpm 12 and GitHub's command line, `gh`, signed in as yourself. `gh auth status` shows whether it is.

```sh
gh repo clone cerinoligutom/itabi
cd itabi
pnpm install
pnpm check
```

Git writes your address into every commit, for everybody to read. To keep it out, set `git config user.email` to the no-reply address that GitHub shows under Settings → Emails.

## 2. GitHub's rules, once

```sh
node scripts/github/apply.ts         # shows every step, changes nothing
node scripts/github/apply.ts --go    # does it
```

This protects `main`, and makes a change in a guarded folder wait for your approval. It changes settings, so run it yourself, and leave it to no agent.

- **If a rule itself is broken** and nothing can be merged, switch it off for that one change under Settings → Rules, then run the script again.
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
