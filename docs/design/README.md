# Design

Pictures of the finished screens, all with made-up data. Phase 0 builds only what an issue asks for, so a screen may have less on it than its picture.

| Picture                          | Shows                                                              | In phase 0                                                                                                               |
| -------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| [home.png](home.png)             | Home before free to spend exists                                   | Balances and the latest entries. What cards owe comes in phase 1                                                         |
| [accounts.png](accounts.png)     | Accounts by type, one account, and adding one                      | On-hand and debit accounts, with their balance. Income, the minimum and the look come later                              |
| [logging.png](logging.png)       | Logging an expense, from Home and back                             | Amount, name, category, account, day and note. Places that fill in the rest, tags, months and typing one line come later |
| [changing.png](changing.png)     | Correcting an entry, its history, and putting a removed one back   | All of it                                                                                                                |
| [categories.png](categories.png) | Categories up to five levels deep                                  | All but the picker for colours and the search that forgives typos                                                        |
| [transfers.png](transfers.png)   | Moving money, and how a transfer looks afterwards                  | Between accounts in one currency, so without an estimate                                                                 |
| [adjusting.png](adjusting.png)   | Typing what is really there, and what the gap was                  | All of it                                                                                                                |
| [starting.png](starting.png)     | Creating an account, signing in, and getting the data              | Email, password, server address and main currency. The recovery key comes in phase 1                                     |
| [syncing.png](syncing.png)       | What the app says when it is offline, waiting, too old or restored | All of it                                                                                                                |
| [devices.png](devices.png)       | Several devices, and locking one out                               | What two devices changed. The rest comes in phase 1                                                                      |

[colours.json](colours.json) holds every colour, light and dark. The other sizes to start from, in points:

- **Text:** the system's own font. 32 bold for the title of a page, 20 bold for a heading, 17 for a row, and 14 or 15 for what stands below it. The amount is 76 while typing.
- **Corners:** 26 for a card, 44 for a page that slides up. Buttons are round at both ends.
- **Buttons:** 56 high for the main one, 48 for the others, and at least 44 for anything that can be tapped.
