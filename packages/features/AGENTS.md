# Features

One folder per feature, and everything about it is inside:

```
features/logging/
  feature.ts    its name, its switch, the features it needs, and all that others may use of it
  entries.ts    what it writes to the journal
  tables.ts     the tables it fills from the journal
  rules.ts      its sums
  actions.ts    what a person can do
  views.ts      what a screen shows, ready to draw
  plugs.ts      what it adds to lists that others show
  messages/     its wording, one file per language
  tests/        they see only its own tables and those it lists
```

- Leave out a file that the feature does not need.
- **A view hands over numbers and message names,** never a sentence, a colour or a formatted amount.
- **A feature can be switched off.** Every balance, and everything still to come, then stays as it was.
- A sum that two features need belongs to the core. A fee, a refund or an exclusion is never worked out in two places.
- The screens for it live in `apps/phone` and `apps/web`, and one issue may change both the feature and its screen.
