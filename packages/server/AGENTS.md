# The server

It keeps one list of locked entries per book and hands them out. It cannot read them, and it has to stay that way.

- **One writer per book at a time.** Without that, a reader misses entries that were numbered earlier but written later.
- The API is a package of its own and runs without Nuxt.
- Never log a request's body, a password, a key or an internet address.
- `services/` is the one door to outside services. Each has one file behind it, and a setting picks it.
- All settings stand in one file, each with `required: true` or `required: false`. The server does not start with a wrong one, and says which it is.
- It runs as two containers on someone's own machine just as it does on ours. Nothing may depend on one host.
