// How GitHub is set for this repository. scripts/github/apply.ts puts it there
export const SETTINGS = {
  description:
    'A money tracker for the iPhone and the web, offline first and encrypted on the device. Experimental',
  allow_squash_merge: true,
  allow_merge_commit: false,
  allow_rebase_merge: false,
  squash_merge_commit_title: 'PR_TITLE',
  squash_merge_commit_message: 'BLANK',
  allow_auto_merge: true,
  delete_branch_on_merge: true,
  has_wiki: false,
}

// The number of GitHub Actions. With it, nobody can report these checks by hand
const ACTIONS = 15368

export const RULES = {
  name: 'main',
  target: 'branch',
  enforcement: 'active',
  conditions: { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } },
  bypass_actors: [],
  rules: [
    { type: 'deletion' },
    { type: 'non_fast_forward' },
    { type: 'required_linear_history' },
    {
      type: 'pull_request',
      parameters: {
        required_approving_review_count: 0,
        require_code_owner_review: false,
        dismiss_stale_reviews_on_push: true,
        require_last_push_approval: false,
        required_review_thread_resolution: true,
        allowed_merge_methods: ['squash'],
      },
    },
    {
      type: 'required_status_checks',
      parameters: {
        strict_required_status_checks_policy: false,
        required_status_checks: [
          { context: 'checks', integration_id: ACTIONS },
          { context: 'agreement', integration_id: ACTIONS },
          { context: 'owner', integration_id: ACTIONS },
          { context: 'second-model' },
        ],
      },
    },
  ],
}

export type Step = { what: string; method: 'PUT' | 'PATCH' | 'POST'; path: string; body?: unknown }

/** Every step, in order. `ruleset` is the number of the rules that are there already, if there are any */
export const steps = (owner: number, ruleset: number | undefined): Step[] => [
  {
    what: 'Changes come in as one commit, named after the pull request, and their branch is tidied up',
    method: 'PATCH',
    path: '',
    body: SETTINGS,
  },
  {
    what: 'People can report security problems in private',
    method: 'PUT',
    path: '/private-vulnerability-reporting',
  },
  {
    what: 'You are told about packages with known holes',
    method: 'PUT',
    path: '/vulnerability-alerts',
  },
  {
    what: 'GitHub’s own machines may only read the repository',
    method: 'PUT',
    path: '/actions/permissions/workflow',
    body: { default_workflow_permissions: 'read', can_approve_pull_request_reviews: false },
  },
  {
    what: 'Nothing from an outsider’s pull request runs before you allow it',
    method: 'PUT',
    path: '/actions/permissions/fork-pr-contributor-approval',
    body: { approval_policy: 'all_external_contributors' },
  },
  {
    what: 'A change in a guarded folder waits for your approval',
    method: 'PUT',
    path: '/environments/guarded',
    body: { prevent_self_review: false, reviewers: [{ type: 'User', id: owner }] },
  },
  {
    what: 'main takes only pull requests, with their checks, a second model’s sign-off and your approval where it is guarded',
    method: ruleset === undefined ? 'POST' : 'PUT',
    path: ruleset === undefined ? '/rulesets' : `/rulesets/${ruleset}`,
    body: RULES,
  },
]
