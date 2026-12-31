# Sync

Every entry is saved on the device first and sent later. `docs/sync-rules.md` lists what can go wrong, and what the sync does about it.

- **Show that it breaks first.** Switch the rule off, watch the simulation fail, then write the rule.
- **The simulation decides.** It runs the app's own code against a real Postgres, loses requests and answers, closes the app halfway, puts devices back from old copies and sets clocks wrong. The same seed gives the same run, so a failure can be repeated.
- A failure is never “just the simulation”. Either the rule is wrong, or the simulation is, and the pull request says which.
- Network, clock and randomness come in from outside. Nothing here reads them by itself.
- The server is not trusted: it cannot read an entry, but it can hide one, repeat one or go back in time.
