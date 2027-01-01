# Itabi

_Itabi_ is Filipino for “set it aside”. It is a money tracker for the iPhone and the web that knows what is really free to spend: what is in your accounts, less what is already spoken for.

> **Experimental.** Nothing here is ready to use yet, and no outside review has looked at its security.

## What it will do

- Log every expense in a few seconds, in any currency, also without a connection
- Follow credit cards the way banks bill them, with statements, installments and split payments
- Show what is free to spend today, and what will be left after each payday to come
- Keep every device in step, and never overwrite what was logged
- Encrypt everything on your device, so that the server cannot read it
- Run on a server of your own

## Where to look

|                                         |                                       |
| --------------------------------------- | ------------------------------------- |
| [What the app does](docs/product.md)    | in words                              |
| [How it is built](docs/architecture.md) | parts, rules, tools                   |
| [How syncing works](docs/sync-rules.md) | and what goes wrong without each rule |
| [How we work](docs/how-we-work.md)      | from issue to merge                   |
| [Rules for changes](AGENTS.md)          | for people and for coding agents      |

## Trying it

You need Node 26 and pnpm 12.

```sh
pnpm install
pnpm check
```

## License

[AGPL-3.0](LICENSE). Contributions need the [contributor agreement](AGREEMENT.md), which is still a draft.

This line is a trial for #60. It is not meant to be merged.
