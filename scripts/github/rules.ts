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

// An app ID identifies Actions, not the workflow. Only allow the event that
// reads the workflow from main, across all paths, including newly added ones.
export const POLICY = {
  name: 'Workflows come from main',
  enforcement: 'active',
  conditions: { workflow_path: { include: ['~ALL'], exclude: [] } },
  rules: [
    { type: 'restrict_action_events', parameters: { allowed_events: ['pull_request_target'] } },
  ],
}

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
        required_reviewers: [],
        require_code_owner_review: false,
        dismiss_stale_reviews_on_push: true,
        require_last_push_approval: false,
        required_review_thread_resolution: true,
        // One more approval when Copilot opens a pull request for nobody. Without effect while
        // zero are required. The owner keeps it, as the stricter choice if that ever changes
        require_extra_approval_for_unattributed_changes: true,
        allowed_merge_methods: ['squash'],
      },
    },
    {
      type: 'required_status_checks',
      parameters: {
        strict_required_status_checks_policy: false,
        do_not_enforce_on_create: false,
        required_status_checks: [
          { context: 'main / checks', integration_id: ACTIONS },
          { context: 'main / agreement', integration_id: ACTIONS },
          { context: 'main / owner', integration_id: ACTIONS },
          { context: 'second-model' },
        ],
      },
    },
  ],
}

export type Step = { what: string; method: 'PUT' | 'PATCH' | 'POST'; path: string; body?: unknown }

/** Every step, in order. `ruleset` is the number of the rules that are there already, if there are any */
export const steps = (owner: number, ruleset: number | undefined, policy?: number): Step[] => [
  {
    what: 'Only workflows from main may run, even on a branch in this repository',
    method: policy === undefined ? 'POST' : 'PUT',
    path: policy === undefined ? '/actions/policies' : `/actions/policies/${policy}`,
    body: POLICY,
  },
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
    what: 'Workflows start with read access only',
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
    what: 'Before running code from a fork, ask you separately for permission to run it',
    method: 'PUT',
    path: '/environments/fork',
    body: { prevent_self_review: false, reviewers: [{ type: 'User', id: owner }] },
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
