# Trials

Small versions that were built before the first commit, to find out whether the plan holds. They are here to read and to compare with, and none of this is the app. The checks skip this folder.

Everything in them is made up.

| Folder | What it shows | To run it |
| --- | --- | --- |
| `sync` | A model of syncing with every rule of `docs/sync-rules.md`, run through made-up histories in which things go wrong on purpose. `sim.mjs` holds the model, and each rule in it has a switch | `node run.mjs 1000` for 1,000 histories, `node run.mjs 200 without` with each rule switched off in turn, `node judge.mjs 150` with faults put in on purpose, and `attack.mjs`, `forge.mjs`, `ghost.mjs` and `gone.mjs` for a server that lies |
| `features` | A core and 14 features that can each be dropped without moving a balance | `node trial.mjs`, `node faults.mjs`, and `node bare.mjs` for an engine that has nothing but the language |
| `roles` | Six roles made with CASL, turned into database queries | `node permissions.test.mjs`, which needs `@casl/ability`, `@ucast/sql`, `drizzle-orm` and `@electric-sql/pglite` |
| `services` | One door to outside services, with several behind it | `node services.test.mjs`, `node faults.mjs` |
| `one-writer` | Why only one writer at a time may add to a book | `node order.mjs`, which needs `pg` and a Postgres |

The judge in `sync` notices 25 of its 29 faults within 150 histories. Three more need about 2,000, and the last one shows only in histories that are aimed at it, with `AIM=double node run.mjs 500`.

An issue that takes something over from here says so. Once the app's own version passes the same cases, its folder goes.
