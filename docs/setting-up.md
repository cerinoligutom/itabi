# Setting up a computer

For the owner, once per computer. Everything runs under his own GitHub account, and the agents get a token that can do less than he can.

## 1. The repository

You need Node 26, pnpm 12 and GitHub's command line, `gh`.

```sh
gh auth login          # as yourself, with HTTPS
gh auth setup-git      # git now uses gh's login, or a token where one is set
git clone https://github.com/cerinoligutom/itabi.git
cd itabi
pnpm install
pnpm check
```

- **HTTPS, not SSH:** with an SSH key, git would skip the token of step 3, and the agents could reach all your repositories.
- **Your address:** git writes it into every commit, for everybody to read. To keep it out, set `git config user.email` to the no-reply address that GitHub shows under Settings → Emails.

## 2. GitHub's rules, once

```sh
node scripts/github/apply.ts         # shows every step, changes nothing
node scripts/github/apply.ts --go    # does it
```

This protects `main`, and makes a change in a guarded folder wait for your approval. Run it in a terminal outside Orca, because the agents' token may not do it.

- **If a rule itself is broken** and nothing can be merged, switch it off for that one change under Settings → Rules, then run the script again.
- **[Renovate](https://github.com/apps/renovate)** brings new versions of packages. Install it for this repository only. It can wait until the app has some.

## 3. A token for the agents

[This link](https://github.com/settings/personal-access-tokens/new?name=Itabi%20agents&description=Coding%20agents%2C%20for%20the%20repository%20itabi%20only&target_name=cerinoligutom&expires_in=90&contents=write&issues=write&pull_requests=write&statuses=write&actions=read) fills in GitHub's form for a fine-grained token that lasts 90 days. Two steps are left:

1. Under “Repository access”, choose “Only select repositories”, then this one. **Never “All repositories”.**
2. See that the form shows these permissions, then press “Generate token”.

| Permission      | Access         | What for                       |
| --------------- | -------------- | ------------------------------ |
| Contents        | Read and write | Pushing branches, and merging  |
| Issues          | Read and write | Keeping track                  |
| Pull requests   | Read and write | Opening and reviewing them     |
| Commit statuses | Read and write | The sign-off by a second model |
| Actions         | Read           | Seeing why a check failed      |

Give it nothing else. Without **Workflows**, **Administration** and **Deployments**, no agent can change the checks, change the rules, or approve in your name. It cannot reach your other repositories either, which your own login could.

This stops mistakes, not an agent that goes looking for your own login on the same computer. `AGENTS.md` forbids that, but only a second user on the Mac would rule it out.

In Orca, add this folder as a project, and put the token under Project Settings → Secrets & environment:

| Name       | required | Kind   |
| ---------- | -------- | ------ |
| `GH_TOKEN` | true     | Secret |

Every terminal inside the project then uses it, yours too.

## 4. Orca

| Setting                                     | Set it to                 | Why                                                                                                         |
| ------------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Agents → Permissions                        | Approve for me            | The default is full access: an agent can then do anything on the computer. A worktree does not hold it back |
| Agents without Approve for me               | Each agent's own settings | For DeepSeek Harness                                                                                        |
| Worker nesting limit                        | 1                         | Workers would otherwise start helpers of their own                                                          |
| Let coordinators approve worker permissions | Off                       | A permission stays your answer                                                                              |
| Keep computer awake                         | Agent                     | It stays on while something runs                                                                            |

Orca asks once before it runs the set-up in `orca.yaml`. Say yes: it installs the packages and picks ports.

If `env | grep ANTHROPIC` prints an address or a key, Claude Code uses that instead of your plan. Take it out of the shell that Orca starts.

## 5. The first session

Start a new Claude session in this folder, with Opus 5.6 and effort high, and say:

> You are the orchestrator of this repository. Read AGENTS.md, docs/how-we-work.md and docs/orchestrator.md, and run `orca skills get orchestration`. I name the models here, so pass them on to every worker: claude-sonnet-5-6, claude-opus-5-6, gpt-6.3-astra and deepseek-flash, with the effort that each issue gives. Work with one builder at a time. Before you hand out the first issue, tell me in at most five lines what you will do, who does it, and what you need from me. Then wait for my yes.
