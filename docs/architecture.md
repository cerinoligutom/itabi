# Architecture and tooling

Itabi is one journal of entries, small modules that each own one feature, and thin apps on top: one for the iPhone, one for the web, and a connector for AI assistants. This page settles how it is built, so that a change during testing stays small. AI assistants and chat have [a page of their own](assistants.md), and so has [telemetry](telemetry.md). Where all of this was looked up stands under [Sources](sources.md).

## How it fits together

Each feature is one folder that can be changed, hidden or removed without touching the others. Money never belongs to a feature: the core holds what has moved and what is still to come.

```mermaid
flowchart TB
  subgraph apps ["Apps: draw the screens and choose which parts to plug in"]
    phone["iPhone app<br/>React Native, works offline"]
    web["Web app<br/>Vue, needs a connection"]
    connector["Connector for AI<br/>tools instead of screens"]
  end
  subgraph features ["Features: one folder each"]
    gather["The six that gather<br/>Free to spend, Upcoming, Reports, Reminders, Search, Chat"]
    own["The others<br/>Logging, Accounts, Categories, Cards, Repeating items, Installments, Budgets, Preorders"]
    gather -- "ask for their part" --> own
  end
  subgraph parts ["Swappable parts"]
    swap["Storage, Sync, Encryption, Wording, Telemetry, AI model"]
  end
  subgraph core ["Core: the one part that is costly to change"]
    journal["Journal<br/>the form of every entry, who signed it, how entries merge, the tables to read from"]
    money["Money<br/>what has moved, one list of what is still to come, budget periods, currencies"]
  end
  server["Server<br/>each book's locked entries in one list, sign-in, exchange rates, telemetry.<br/>It cannot read the entries"]
  apps --> features
  apps --> parts
  features --> core
  parts --> core
  parts -- "entries arrive locked" --> server
```

An arrow means “uses”, and nothing points back up. Setup, settings and history are features too, left out here.

A feature’s folder holds everything about it:

```
features/installments/
  feature.ts    its name, its switch, the features it needs,
                and all that others may use of it
  entries.ts    what it writes to the journal
  tables.ts     the tables it fills from the journal
  rules.ts      its sums
  actions.ts    what a person can do
  views.ts      what a screen shows, ready to draw
  plugs.ts      what it adds to lists that others show
  messages/     its wording, one file per language
  tests/        they see only its own tables and those it lists
```

- **Screens** ask a view what to show and call an action when something is tapped. They hold no sums, so a flow can change without touching any.
- **What is still to come** is one list in the core: account, schedule, end, category, the day from which it is set aside, and an amount that is fixed or estimated from earlier bills. Installments, loans, repeating items, income and preorders only add a label and screens of their own. For anything on a card, Cards says on which day the money leaves, because the dates of statements live there.
- **The six that gather** read that list, and ask every feature that is switched on for what it adds. They know none of them by name, so a new kind of commitment appears in all six at once.
- **What an entry spent has one answer,** also in the core. Refunds, transfers and exclusions change it there, so budgets, reports and search agree. Budgets come last and see the whole list, so a bill inside a budget is not set aside twice.
- **A feature lists the few others it needs.** Using one that is not on its list, or more of it than its feature.ts offers, fails the build.
- **Home and the tab bar are lists of parts,** in one file for each app. The part of a feature that is gone drops out by itself.
- **Each swappable part,** such as storage or the keychain, has a version for the phone, one for the web and a simple one for tests. All of them pass the same tests. The connector for AI assistants uses the web’s. The model behind a chat is such a part too, and so is each outside service that the server uses.
- **The repository** has three apps (iPhone, web and the connector) and the shared packages: core, features, roles, tools, parts, server, and design, which holds the colours, sizes, icons and charts. Roles says who may do what. Tools is the list of what an AI may do, used by the connector and by the chat inside the apps.

### Where later ideas go

| Idea                                         | Where it goes                                                                                                         |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Logging from Apple Pay or bank notifications | A feature that adds entries as pending, which Logging already knows how to confirm                                    |
| Android                                      | The same Expo app, with its own versions of a few screens and parts                                                   |
| Shared books                                 | A second member who gets the book’s key. Entries stay as they are, and already say who wrote them                     |
| One receipt split over several categories    | Several entries that name the same receipt. The core, budgets and reports stay as they are                            |
| Savings goals                                | A feature that sets something aside each payday. Tried in the small version below: one new file, nothing else touched |
| Loyalty points, miles or a new currency      | One more line in the book’s own list of currencies. Points without a rate stay out of totals                          |
| Paid extras                                  | Their own folder, under a second license                                                                              |
| AI assistants while the server reads nothing | The connector’s tools in a program on one’s own computer. A trial ran the same tools both ways                        |
| Siri and Shortcuts                           | App Intents on the iPhone, built on the same views and actions as an assistant’s tools                                |
| An assistant inside the browser              | WebMCP in the web app, once more browsers than Chrome support it                                                      |
| Another language                             | New wording files                                                                                                     |

## What a change costs

Most changes stay inside one folder. Only the last row is expensive, and the rules [fixed from day one](#fixed-from-day-one) exist to avoid it.

| Change                                                     | What gets touched                                                                                                                                                                                                                                      | What stays as it is                                                                                                |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Move, restyle or rename something                          | One screen in each app, or the wording file                                                                                                                                                                                                            | Features, data and sync                                                                                            |
| Fix a clunky flow, such as too many taps to log            | That screen, and sometimes one action of its feature                                                                                                                                                                                                   | Everything already logged                                                                                          |
| Work out free to spend differently                         | One rules file and its tests                                                                                                                                                                                                                           | The screens. Both apps show the new number                                                                         |
| Add a field to an expense                                  | A new optional part in the entry, and one form in each app                                                                                                                                                                                             | Old entries, which need no conversion. If the part changes a total, older apps say that they are missing something |
| Add a new kind of commitment                               | A new feature folder                                                                                                                                                                                                                                   | Free to spend, Upcoming, Reports, Reminders, Search and Chat, which read the core’s list                           |
| Drop a feature                                             | Its switch, and later its folder                                                                                                                                                                                                                       | Every balance, every other feature, and its old entries, which are kept                                            |
| Swap an outside service, such as the one for usage reports | A setting on the server, or one new file if Itabi has none for that service yet                                                                                                                                                                        | Everything else                                                                                                    |
| Let an AI assistant do one more thing                      | One tool, which calls a view or an action. The connector and the chat both get it                                                                                                                                                                      | Every feature and every screen                                                                                     |
| Offer another AI model                                     | Nothing, if it speaks OpenAI’s format. Otherwise one file that talks to it                                                                                                                                                                             | The tools, the chat and every feature                                                                              |
| Change what someone may do                                 | The list of roles and its tests. If it is about writing, that role gets a new version                                                                                                                                                                  | Every screen and feature, and all entries written before                                                           |
| Change how entries are stored or locked                    | The core and both apps. After a new lock, one device locks every entry again, and the new list takes the old one’s place in one step, as after a lost phone. What is inside stays as it was written and signed, so the app goes on reading older forms | The features and the screens                                                                                       |

Changes stay cheap because every total, list and report is worked out from the journal. When a rule changes, the app rebuilds them and converts nothing.

- **Trying a new rule:** it can run beside the old one on the same entries, so both numbers can be compared before one is chosen.
- **A paid statement stays closed.** Its dates, its total and what was in it are written down, and a new rule applies from the next one on. Past budget periods still follow what is logged late, corrected or excluded.
- **No number moves without a word.** When an update takes a feature away or works a number out differently, the app says so once, with the old number and the new one.
- **Speed:** on a cloud machine, a history of 20,000 transactions was unlocked and rebuilt in about one second.

### Dropping a feature

Every feature in this table can go without converting anything. No balance moves either, with one exception: money that is on its way between currencies. What has moved is an ordinary entry, and what is still to come is on the core’s list, so neither leaves with the feature.

| If this goes                                                                           | What stays                                                        | What changes                                                                                                                                                                                            |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Installments, loans, repeating items, income, preorders                                | Every payment still to come, on its own dates                     | Nothing. Free to spend stays the same, now and on every later day                                                                                                                                       |
| Budgets                                                                                | What was spent, by category                                       | Free to spend rises by all that the budgets kept back                                                                                                                                                   |
| Categories                                                                             | Each entry’s category, kept but not used                          | Budgets go with them, because each one belongs to a category                                                                                                                                            |
| Exclusions                                                                             | Each switch, kept but not used                                    | What was excluded counts again                                                                                                                                                                          |
| Tags, places                                                                           | Each entry’s labels, kept but not used                            | Nothing                                                                                                                                                                                                 |
| Card statements and split payments                                                     | The card, as an account below zero, and its payments as transfers | What was logged still counts in full, but not what only a typed total says is owed. A charge that is still to come counts on its own day instead of the statement’s due date, so free to spend can move |
| Estimates and final amounts                                                            | Each entry with its latest amount                                 | Money on its way between currencies arrives at its estimate, and the balance is off until someone corrects it                                                                                           |
| Free to spend, Upcoming, Reports, Reminders, Search, what-ifs, catching up, the widget | Nothing. They only read                                           | Nothing else                                                                                                                                                                                            |
| Logging with one line, the chat, the connector                                         | What was logged through them, with the name of who wrote it       | Nothing else                                                                                                                                                                                            |
| Telemetry, Face ID                                                                     | Nothing                                                           | Nothing else                                                                                                                                                                                            |

- **Leaving takes one entry in the book.** It names the feature and those that need it, such as budgets when categories go. It switches them off on every device, one with an older version included, so all show the same number. What an offline device still adds to a budget or an exclusion does not count. Money still to come does, such as an installment added on a plane.
- **It can be taken back** like any other entry, and then everything is as it was. If the feature returns later as something new, its old records stay off and new ones count.
- **Hidden is not gone.** A section switched off in Settings leaves the screens, and what it holds still counts.
- **What cannot go:** accounts, logging, transfers, refunds, counting a balance, minimums, what is still to come, budget periods, currencies, the journal, syncing and the keys. They can change, but everything else stands on them.

**Tried out:** a small version has a core of about 300 lines, and about as many for 14 features. It passes 138 checks.

- Free to spend was opened with all 8,192 combinations of the other 13. It moved only where this table says so, and never without a warning.
- Installments, loans, repeating items, income and preorders were each deleted for good. Every payment and every day of the next 15 months stayed the same.
- To show that the trial can fail, 48 faults were put in on purpose, one at a time. It noticed all of them.

### Replacing a tool

The core and the features are plain TypeScript that runs without Expo, Node or a browser, and a test in the build proves it. Most tools are reached only through a swappable part, so replacing one costs no more than what is drawn or stored with it. Three are used inside every feature, each in one place: Zod, SQLite and the wording format.

| Tool                       | What it holds up                                                                       | What replacing it touches                                                                                                                                                                                         |
| -------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Expo and React Native      | The iPhone’s screens, storage, keys, reminders and Face ID                             | Every iPhone screen is drawn again, and the phone’s version of each swappable part is written again. The core and the features move along                                                                         |
| Nuxt, Reka UI and Tailwind | The web’s screens                                                                      | Every web screen is drawn again. The API is its own package and stays                                                                                                                                             |
| Postgres and Drizzle       | The list of locked entries, people and sessions                                        | One package on the server. With another database, the rule of one writer at a time has to be proven again                                                                                                         |
| Better Auth                | Signing in, for people and for assistants                                              | One package on the server. Everyone signs in again, assistants included. The way old sign-in keys are checked moves along, so no password changes and nothing has to be converted. Roles are Itabi’s own and stay |
| libsodium                  | Every lock and signature                                                               | The core. One device locks every entry again, and the server changes to the new list in one step. Old signatures are checked the old way                                                                          |
| MCP                        | The connector                                                                          | One app without screens. Its tools stay, because the chat uses them too                                                                                                                                           |
| AI SDK                     | The chat’s way to the models                                                           | One file                                                                                                                                                                                                          |
| PostHog, Frankfurter       | Usage reports, exchange rates                                                          | A setting on the server, without an app update. Mixpanel and Open Exchange Rates were tried in their place                                                                                                        |
| The host                   | Two containers                                                                         | Nothing in the code. The latest backup is put back somewhere else                                                                                                                                                 |
| Zod, SQLite, i18next       | How entries are described, the tables that totals are read from, and the wording files | One file or folder in every feature. The tables are filled again from the journal, and no entry has to be converted                                                                                               |
| Iconify and Phosphor       | The icons                                                                              | One list. Entries hold Itabi’s own icon names, never those of the set                                                                                                                                             |
| Apache ECharts             | The charts in reports                                                                  | One package that draws them. Features hand over numbers and labels, never chart settings                                                                                                                          |
| CASL                       | Who may do what                                                                        | One package. Signed records hold a role’s name and version, and nothing of CASL’s                                                                                                                                 |

### What is hard to turn back

These few are close to one-way, so each one is settled early or put off until it is needed.

| Decision                           | Why it sticks                                                                                                       | What keeps it open                                                                                                                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A server that cannot read          | What a server has once read cannot be unread                                                                        | Starting locked is the open side. Letting it read for one purpose can come later, person by person, as the connector shows. New keys close that door again                                                                                              |
| The form of an entry               | Every device and every old entry has it                                                                             | Each form has a version, and an entry names the parts that a reader must know. The app keeps reading every form it has ever used, because a signed entry is never written again                                                                         |
| The book an entry is in            | Its signature names the book, so it cannot move to another                                                          | A second book, for example one to share, starts with opening balances                                                                                                                                                                                   |
| The license                        | What was published under AGPL stays so                                                                              | The contributor agreement allows a second license. Whatever may cost money one day starts in the folder for it, before its first public commit                                                                                                          |
| Name, app ID and domain            | Stores, sign-ins and links point to them                                                                            | The hosted server is itabi.zeferinix.com, and the app ID com.zeferinix.itabi. The name on the screen can always change. The app ID can change until phase 2d, when other people install it. The App Store and trademarks are to be searched before that |
| An app made for the iPad           | [An update may not drop a kind of device](https://developer.apple.com/forums/thread/780688)                         | It waits until after phase 6. Until then, the iPhone app and the web app serve the iPad                                                                                                                                                                 |
| The connector’s tools, once listed | Other people’s assistants call them by name                                                                         | A new version is added beside the old one, which goes once nobody calls it                                                                                                                                                                              |
| Other people’s servers             | They may run last year’s version                                                                                    | The app works with servers up to a year old, and settings keep their names                                                                                                                                                                              |
| What telemetry promised            | People said yes to a list                                                                                           | A longer list asks again, and so does another company                                                                                                                                                                                                   |
| Selling anything                   | OpenAI lets paid apps use a ChatGPT plan only as [selected partners](https://developers.openai.com/siwc/quickstart) | That way into the chat is switched off first, unless OpenAI agrees in writing. The other ways stay                                                                                                                                                      |

## Fixed from day one

These end up inside every entry for good, so they are settled before the first one is written. [Decision 0001](decisions/0001-entry-form-and-lock.md) says how each of them is written down, part by part.

- **Money** is a whole number of a currency’s smallest unit, and names a line in the book’s own list of currencies. That line holds the code, the symbol and the number of decimals, and is never looked up again. Two phones that add the same currency offline make two lines, so neither changes what the other wrote. Money without a rate stays out of totals, and the app says so. Exchange rates are decimal text, each with its day and its source, and floating-point numbers never hold money.
- **Dates** are calendar dates without a time zone, so a purchase on 3 March stays on 3 March while travelling. The moment of writing is kept separately, with its time zone, and twice: as the device’s clock had it, and as a place in the order of entries, always later than anything its writer had already seen.
- **An entry says what the person did,** not what it added up to. Totals are worked out, except on a paid statement.
- **An edit** carries only the part that changed, such as the note or the amount with its currency, and names the version it was made for.
- **A removal** names what it removed, so something added again afterwards still counts.
- **Money still to come** is a record of its own: account, schedule, end, category, the day from which it is set aside, and an amount that is fixed or estimated from earlier bills. A change to it says from which payment on it holds, for which day that one is meant, and whether it is for that one only.
- **A payment lists what it settles:** the item, its number in the row, its own part if there are several, and an amount or “the rest”. The same part entered twice counts once, different parts add up, and one payment can settle several bills.
- **Budget periods** are records too. Each names the payday that started it, and goes when that payday is taken back. Which income starts the next one is one setting for the whole book. By the calendar, each month starts one by itself.
- **What is closed is written down.** A paid statement keeps its dates, its total and what was in it. A total typed from the bank is kept as typed.
- **Every entry is signed by its writer,** over its contents, its ID, its book, and the number of the account’s key that had signed its role. Each device and each connected assistant has a signing key of its own. The record of a device is the one exception: a key of the account signs it, so it needs no role before it. An entry without a good signature never counts, not even when the server has the book’s key.
- **IDs** of books, devices and entries are random and made on the device, so a book can move to another server.
- **The label outside the lock** holds the entry’s ID, its book, the device that wrote it, a running number and the series it belongs to, and the number of the key that locked it. The form of the lock stands beside it. The label is tied to the lock, so an entry with a changed one does not open. Inside the lock, each device numbers what it writes once more. A phone that was put back from an old copy uses a number twice, and from then on its order proves nothing about that stretch.
- **What its sender had seen** stands beside every entry: its place in the server’s list, and a fingerprint of the list up to there. The sending device signs this and the entry’s ID anew each time it sends, an assistant only for its own entries. The device that makes a new list signs it for every entry on that list. Readers compare, and a missing signature counts as a difference, so a server that shows two devices different lists gets noticed.
- **Every device has a role,** in a numbered record signed with a key of the account: a person’s device, an assistant that may only read, or one that may also make changes. The record holds only the role’s name and version. What it allows ships with the app, so no server can widen it. The newest record before an entry decides about it, and whatever goes beyond the role does not count unless the person says so on Home. Ending an assistant’s permission writes a last record. A lock-out replaces the key and normally signs the current roles anew, with `none` for the lost phone. If it cannot read every form, finds conflicting device keys or lacks a list since a lock-out the person reports, it writes only its own record. Each other device that stays without a record writes its own when it gets the new keys, before writing anything else.
- **An assistant’s entry** also carries the number of its request and the number of the role it was written under.
- **An entry names the parts that a reader must know.** An app that does not know one keeps the entry, leaves it out of its sums, and says beside its numbers that something is missing. What is stored, and locked again after new keys, is always the text as it was written.
- **An entry that cannot be right,** with an absurd amount or an account that does not exist, is kept but never counts. One in a category that does not exist counts, without a category. Every device decides that alike. The app says beside each balance that the entry touches that it is not counted, and Settings names it.
- **Keys:** each book has its own key, a random user key locks the books’ keys, and the password and the recovery key each lock the user key. Key numbers only go up, and a new key comes with the older ones locked inside. It is in use only once every entry is locked again and the whole list is swapped, in one step. Every app keeps copies turned away for their signature or ID, in order. Only on a replacement does the server take a row per place instead of per ID. An entry that arrives under an older key than the one in use never counts.
- **After a lock-out,** a lost phone cannot add anything, because it gets none of the new keys. A device takes a new key only from what the new password opens. If the server goes back to an older list, that one is only opened to compare it, and everything moves to a new list. When rebuilding from two lists, every copy the device had not read under the newest key waits on Home. Even without a rebuild, unfamiliar entries by a locked-out or unknown device or an assistant whose permission has ended wait. Home asks about them together. Until then they have no effect. That device writes down which ones wait, so they do on every other, and a record of a device that is signed with the old key waits as well.
- **Password settings have a floor in the app:** 64 MiB and 3 passes of Argon2id. A server that hands out weaker ones, which would make guessing easy, is refused.
- **Padding:** an entry is padded to a multiple of 512 bytes before it is locked, so its length says little about what is inside.

## Syncing

Every entry is saved on the phone first and sent later, so logging never waits for a connection. The server keeps one list of locked entries per book, and each device remembers its place in it.

What happens when a phone comes back online with entries waiting:

| Step                     | Where  | What                                                                                                         |
| ------------------------ | ------ | ------------------------------------------------------------------------------------------------------------ |
| 1                        | Phone  | Says where it stopped: its place in the list, and a fingerprint of every entry up to there                   |
| 2                        | Server | Checks that both lists agree: the same fingerprint at the same place? It also tells its own time             |
| 3                        | Phone  | Checks its clock, and asks if the two are over 10 minutes apart                                              |
| Only if the lists differ | Both   | They compare their lists, as after a restore. The phone gets what it lacks, then sends what the server lacks |
| 4                        | Phone  | Sends what is waiting, in batches, each entry locked with the book’s current key                             |
| 5                        | Server | Adds them to its list. One device at a time, and an entry that it already has is not added again             |
| 6                        | Phone  | Reads on from where it stopped, its own entries included. Each has to open and be signed                     |
| 7                        | Phone  | Saves it all in one step: the entries, its new place and the totals. Only now do its entries stop waiting    |

Cut off at any step? It starts again at step 1. Nothing is lost and nothing counts twice.

A simulation of these rules ran 22,000 made-up histories with 2.8 million entries. They included 911,000 lost requests and answers, 178,000 closes in the middle of a sync, and 64,000 phones and servers put back from old copies, along with wrong clocks, flights, lost phones, assistants and mistaken taps. Every device ended with the same entries and the right balances. The final version of the rules ran another 11,000 histories, with the same result. Budgets and free to spend are not in it yet. It tests the rules; the app’s own code has to pass it too, from phase 0.

### Several devices

One account works on any number of phones, tablets and browsers, and none of them is the main one. Each phone and tablet holds everything and works offline. A browser holds everything while it is open.

| When                                                                                           | What happens                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A device is added                                                                              | It signs in with the master password and fetches everything. The server tells the others, and Home shows it until someone says “It was me” on a device that was there before, or locks the new one out                       |
| Two devices edit different parts of an entry                                                   | Both edits count                                                                                                                                                                                                             |
| Two devices edit the same part                                                                 | The later edit stands, and the history shows both                                                                                                                                                                            |
| One device edits what another has removed                                                      | It stays removed. The app points it out and offers to put it back                                                                                                                                                            |
| The same purchase is typed on two devices                                                      | Home asks whether it was one or two                                                                                                                                                                                          |
| Together, two devices break a rule that each form keeps, such as more money back than was paid | The checks of the forms run again after every sync, and on one device after every change, and Home asks about what fails                                                                                                     |
| Two are open side by side                                                                      | The server tells the other one that something is new, but not what, and it shows within seconds. Where a connection cannot stay open, the app asks once a minute while it is on screen                                       |
| A question comes up, such as which came first                                                  | Any device may ask it. The answer clears it on the others                                                                                                                                                                    |
| A device was away for a day or more                                                            | It says how old its numbers are. Catching up waits until it has connected, because the other devices may know more                                                                                                           |
| A reminder is due                                                                              | It rings on one device, and all of them know which. A phone that signs in asks whether they should ring there. If the one that rings is signed out, locked out or silent for seven days, the next one takes over and says so |
| One device has an older version                                                                | It keeps what it does not understand, and says beside its numbers that something is missing until it is updated                                                                                                              |
| Two tabs of one browser are open                                                               | They count as one device and take turns writing                                                                                                                                                                              |

Accounts, categories, budgets, plans, exclusions, the main currency and which device rings are shared. Face ID, light or dark, language, hidden amounts, AI keys and the chat’s model belong to each device.

### The rules, and a server that lies

47 rules keep every device on the same entries. [Sync rules](sync-rules.md) lists them, and what breaks without each one. It also says what a dishonest server could do, and who would notice.

### In daily use

- **When it syncs:** on opening, right after each save, when the connection returns, and when the server says that another device has added something. The server says so from memory, so its database can sleep. That works with one server process, and several would pass it on through Postgres. iOS allows some syncing in the background too, but none once the app is swiped away.
- **What shows:** a new entry appears at once. Settings shows the last sync and how many entries are waiting, and signing out with some waiting asks first.
- **Signed out from elsewhere,** for example by a new password: the phone keeps its waiting entries and sends them after the next sign-in.
- **Logged for a day on which a balance was adjusted:** such a purchase may already be in the amount counted. The form asks whether it was before or after, and picks neither by itself. What was typed when the account was added is its first such amount. When an entry from another device raises the question, Home asks it.
- **A wrong clock:** when the phone and the server differ by more than 10 minutes, the app asks which one is right. It then corrects what it has not sent yet, dates left on “today” included. A clock changed by hand shows as well, because the app also counts the time since the phone started. Expo’s own counter stops while the phone sleeps, so this takes a few lines of Swift.
- **A server put back from a backup:** every device signs in again and is told how old the copy is. Phones and browsers send what it lacks. If the copy is older than the current keys, new ones are made first. The app asks whether a phone was locked out since the backup. If the person says so and this device has no list from after the lock-out, the whole restored list waits for review. Every assistant’s permission ends, and Home asks about what one of them had added since that copy.
- **Reminders** are planned on the phone, so they work offline. iOS holds 64 per app, so Itabi plans the next 64 and renews them after each sync. A bill paid on the web can still ring on a phone that has not synced since.

### What can still be lost

- Entries on a phone that is lost or broken before it gets online again.
- An entry typed on the web, if the server has to go back to a backup made before it. A browser therefore keeps a locked copy of what it sent until a backup has it. The entry is lost only if no phone had synced it and that browser is never opened again. Itabi says so and asks for a check of the balances.
- An entry from a phone that is gone, or was put back from an old copy, if the server then also goes back to a backup made before it and no other device had synced it.
- An entry that an assistant added, if the server goes back to a backup made before it and no device had fetched it.

In the simulation, servers went back to a backup far more often than real ones do. That lost 0.4% of the entries shown as saved, because no device and no backup still had them. The app announced every one.

### Why not a ready-made library

Entries are only ever added, and they are locked before they leave the device. That leaves the server little to do: keep a list and read it out. The one-writer rule was tried on a real Postgres with eight writers. Without it, a reader missed 297 to 454 of 3,200 entries; with it, none, at about 2,000 entries a second.

| Library   | First release | Version now | Why not                                                                                                                                 |
| --------- | ------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Evolu     | 2023          | 8.30        | The closest match, with encryption built in. Access goes by a key that cannot be revoked yet, so a stolen phone could not be locked out |
| PowerSync | 2023          | 2.4         | One more service for every self-hoster to run                                                                                           |
| LiveStore | 2023          | 0.5         | In beta, and does not support encryption yet                                                                                            |
| Jazz      | 2024          | 2.0 beta    | The new version is a beta with an entirely new way of writing code for it                                                               |

## Who may do what

One package answers that for the server, the connector, every device and every screen. It is built with [CASL](https://casl.js.org/v7/en/). Better Auth only says who is signed in, and its own parts for roles, organizations and admins stay off.

| Role                             | Read the book                | Change it | Devices, keys and export | The server’s settings |
| -------------------------------- | ---------------------------- | --------- | ------------------------ | --------------------- |
| Owner                            | Yes                          | Yes       | Yes                      | No                    |
| Assistant that may only read     | Yes, without a card’s digits | No        | No                       | No                    |
| Assistant that may also change   | Yes, without a card’s digits | Yes       | No                       | No                    |
| Editor, once books can be shared | Yes                          | Yes       | No                       | No                    |
| Viewer, once books can be shared | Yes                          | No        | No                       | No                    |
| Whoever runs the server          | No                           | No        | No                       | Yes                   |

- **A role is a list of small blocks**, such as “reads the book” or “changes it”. A new role is a new list. If something is sold one day, it is one more block.
- **What a role allows ships with the app.** Only its name and version travel, in the signed record, so a server cannot hand out more than the app knows.
- **When a role may write something else, it gets a new version.** Every device judges an entry by the version its writer had. An app that does not know a version yet leaves those entries out of its sums and asks to be updated.
- **On the server,** the same rules become part of each database query, so it only finds rows of books that the person may read.
- **On screen,** nobody sees a button that would be refused.
- **An assistant** signs in through Better Auth, which notes what it asked for. What it may do is the role that the person picked in Itabi.

Tried out: the six roles, a free and a paid plan, and a small Postgres passed 167 checks. The trial found one fault. For someone without any book, the query came out broken, so now there is no rule at all without a book.

## Old records and long lists

Every entry is on the device, so looking back ten years needs no server. All totals come straight from the entries, and none are stored ahead of time.

| Time needed                       | 20,000 entries, 10 years | 100,000 entries, 40 years |
| --------------------------------- | ------------------------ | ------------------------- |
| The next 50 entries               | 0.06 ms                  | 0.06 ms                   |
| A jump to any month               | 0.05 ms                  | 0.06 ms                   |
| The first 50 results of a search  | 4 ms                     | 22 ms                     |
| The totals of every year          | 5 ms                     | 32 ms                     |
| A report over all years, by place | 9 ms                     | 53 ms                     |

This was measured on a cloud machine, with the same kind of database as on the phone. Phase 0 repeats it on the iPhone.

- **Pages of 50:** every list that can grow without end has them. These are all entries, one account, a category, tag or place, search results, what is behind a report, the history of changes, and what an assistant changed. Home, Upcoming, budgets, accounts and categories are short and come whole.
- **A page starts where the last one ended,** never at “number 501”. In a test, 40 entries came in from another device while a list was read, and every entry showed once. Counted from the top, 59 of 3,000 showed twice.
- **On the phone,** the next 50 load while scrolling, and a picker jumps to any month. The list is [FlashList](https://www.npmjs.com/package/@shopify/flash-list), which draws only the rows in view.
- **On the web,** a table shows its pages, their size and which column it is sorted by. All that stands in the address after a #, so Back and bookmarks work. Browsers never send that part to the server.
- **A report is a short description:** which period, split by what, which entries, compared with what. The Reports feature turns it into numbers once. The chart, the table and the shared file all draw from those, so they cannot disagree.
- **Keeping a report** keeps the description, never the numbers. It is an entry like any other, so it syncs, and it always shows what the book says now.
- **PDF and CSV files** are made on the device. The server sees neither.

## Tools

TypeScript runs everywhere, in one repository. Every tool below is either well established or kept behind one file, so that replacing it stays cheap. Versions are as of 31 December 2026.

### Apps and server

| Part             | Choice                                                                                                                                                                                                                                       | First release    | Version now     | Why, and what to watch                                                                                                                                                                                                                                                                              |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository       | [Turborepo](https://www.npmjs.com/package/turbo) and [pnpm](https://www.npmjs.com/package/pnpm)                                                                                                                                              | 2021, 2016       | 2.11, 12.31     | Builds and tests only what a change touches                                                                                                                                                                                                                                                         |
| Language         | [TypeScript](https://www.npmjs.com/package/typescript) 6.0                                                                                                                                                                                   | 2012             | 7.1             | Stay on 6.0: Vue’s type checker failed on 7.1 in a test, and Expo’s template still uses 6.0                                                                                                                                                                                                         |
| iPhone app       | [Expo](https://www.npmjs.com/package/expo) SDK 59                                                                                                                                                                                            | 2016             | 58.1            | 59 is in testing and due in early January; 58 works until then                                                                                                                                                                                                                                      |
| iPhone screens   | [Expo Router](https://www.npmjs.com/package/expo-router) and [Expo UI](https://www.npmjs.com/package/@expo/ui)                                                                                                                               | 2022, 2025       | 58.1, 58.2      | Apple’s own controls. Styling is React Native’s own, fed by the shared colours and sizes                                                                                                                                                                                                            |
| Phone storage    | [expo-sqlite](https://www.npmjs.com/package/expo-sqlite) with SQLCipher                                                                                                                                                                      | 2019             | 58.0            | A build without SQLCipher would [store data unencrypted](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/) without an error, so the app checks and refuses to start                                                                                                                               |
| Web app and API  | [Nuxt](https://www.npmjs.com/package/nuxt) 4                                                                                                                                                                                                 | 2016             | 4.7             | Pages render in the browser, where the data is unlocked. The API is its own package and could run without Nuxt                                                                                                                                                                                      |
| Web screens      | [Reka UI](https://www.npmjs.com/package/reka-ui) and [Tailwind](https://www.npmjs.com/package/tailwindcss) 4                                                                                                                                 | 2023, 2017       | 2.13, 4.3       | Reka UI was Radix Vue until 2024                                                                                                                                                                                                                                                                    |
| Web storage      | [SQLite](https://www.npmjs.com/package/@sqlite.org/sqlite-wasm) in the browser’s memory                                                                                                                                                      | 2023             | 3.55            | The same tables as on the phone, gone when the tab closes                                                                                                                                                                                                                                           |
| Data on screen   | [TanStack Query](https://www.npmjs.com/package/@tanstack/react-query)                                                                                                                                                                        | 2019             | 5.109           | One library for React and Vue. After a save, every open view asks again, so none can be forgotten                                                                                                                                                                                                   |
| Server database  | Postgres 18 and [Drizzle](https://www.npmjs.com/package/drizzle-orm)                                                                                                                                                                         | 1996, 2021       | 18.7, 0.45      | Move to Drizzle 1.0 when it is final; it is a release candidate now                                                                                                                                                                                                                                 |
| Sign-in          | [Better Auth](https://www.npmjs.com/package/better-auth)                                                                                                                                                                                     | 2024             | 1.7             | The youngest large piece. It sees the sign-in key, never the master password, and has no say in what anyone may do                                                                                                                                                                                  |
| Who may do what  | [CASL](https://www.npmjs.com/package/@casl/ability)                                                                                                                                                                                          | 2018             | 7.1             | Roles are put together in one package of our own. 7 KB on each device                                                                                                                                                                                                                               |
| Encryption       | libsodium, for the [phone](https://www.npmjs.com/package/react-native-libsodium) and the [web](https://www.npmjs.com/package/libsodium-wrappers-sumo)                                                                                        | 2017, 2016       | 1.7, 0.9        | Argon2id for the password, XChaCha20-Poly1305 for entries and keys, Ed25519 for signatures                                                                                                                                                                                                          |
| Checking data    | [Zod](https://www.npmjs.com/package/zod)                                                                                                                                                                                                     | 2020             | 4.6             | One description of each entry and request, shared by the apps and the server                                                                                                                                                                                                                        |
| Languages        | [i18next](https://www.npmjs.com/package/i18next)                                                                                                                                                                                             | 2012             | 27.2            | Works in React, Vue and on the server                                                                                                                                                                                                                                                               |
| AI assistants    | MCP, its TypeScript kit, and Better Auth’s plugin for it                                                                                                                                                                                     | 2024             | 2026-07-28, 2.6 | The standard that Claude and ChatGPT both use. The kit also serves assistants still on the version before                                                                                                                                                                                           |
| Chat in the apps | [AI SDK](https://www.npmjs.com/package/ai), and [Callstack’s package](https://www.npmjs.com/package/@react-native-ai/apple) for Apple’s models                                                                                               | 2023, 2025       | 7.1, 0.13       | One way to talk to every model, in React and in Vue, with no server in between. A model given by its bare name would go through Vercel’s gateway, so it is always given with its service                                                                                                            |
| Icons            | [Iconify](https://www.npmjs.com/package/@iconify/vue), with the [Phosphor](https://www.npmjs.com/package/@iconify-json/ph) set                                                                                                               | 2020, 2021       | 5.0, 1.2        | Only the icons in use are packed into the apps, about 75 KB for 200. Left alone, Iconify would fetch each one from its own server. It has nothing for React Native, so the phone draws them with a few lines of our own. Entries hold Itabi’s own icon names, because sets rename theirs            |
| Charts           | [Apache ECharts](https://www.npmjs.com/package/echarts), through [vue-echarts](https://www.npmjs.com/package/vue-echarts) on the web and [a wrapper for React Native](https://www.npmjs.com/package/@wuba/react-native-echarts) on the phone | 2015, 2016, 2023 | 6.1, 8.4, 3.1   | One description draws the same chart on both apps. It adds 202 KB, loaded when a report opens. The wrapper has a single maintainer, so phase 0 tries it on a real iPhone. If it fails, ECharts writes the chart as a drawing that the phone can show without it. Small bars, as on Home, stay plain |
| Exchange rates   | [Frankfurter](https://frankfurter.dev/)                                                                                                                                                                                                      | 2012             | 2.7             | 219 currencies from 134 central banks and other official sources, free and without a key. It promises no uptime, so the last rate is kept and shown with its day. The source is a setting on the server                                                                                             |

### Quality

| Part                      | Choice                                                                                                                                                                                                                       | First release    | Version now      | Why, and what to watch                                                                                                                                                                                                                                  |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tests                     | [Vitest](https://www.npmjs.com/package/vitest) and [fast-check](https://www.npmjs.com/package/fast-check)                                                                                                                    | 2021, 2017       | 5.1, 5.0         | fast-check makes up hundreds of cases and shrinks a failure to the smallest one                                                                                                                                                                         |
| Screen tests              | [Playwright](https://www.npmjs.com/package/@playwright/test) for the web, [Maestro](https://github.com/mobile-dev-inc/maestro) for the iPhone                                                                                | 2020, 2022       | 1.66, 2.14       | The same journeys on both                                                                                                                                                                                                                               |
| Code checks               | [Oxlint](https://www.npmjs.com/package/oxlint) and [ESLint](https://www.npmjs.com/package/eslint)                                                                                                                            | 2023, 2013       | 1.100, 10.17     | Oxlint checks everything, types included, except the template part of a Vue file, which it [cannot read yet](https://oxc.rs/compatibility). ESLint checks only that part, and goes once Oxlint can                                                      |
| Formatting                | [Oxfmt](https://www.npmjs.com/package/oxfmt)                                                                                                                                                                                 | 2025             | 0.85             | In [beta since February](https://oxc.rs/blog/2026-02-24-oxfmt-beta), before its first 1.0. In a try it handled TypeScript, React, Vue and the order of Tailwind classes. A new version comes as a change of its own, because it can reformat every file |
| Module boundaries         | [dependency-cruiser](https://www.npmjs.com/package/dependency-cruiser)                                                                                                                                                       | 2016             | 18.9             | Features meet only through feature.ts, and outside services have one door. Turborepo’s own check is [still experimental](https://github.com/vercel/turborepo/blob/main/apps/docs/content/docs/reference/boundaries.mdx)                                 |
| Copied code               | [jscpd](https://www.npmjs.com/package/jscpd)                                                                                                                                                                                 | 2013             | 5.5              | A change that adds a copy of about five lines or more fails, in TypeScript and in Vue. Copies that were there before do not block it                                                                                                                    |
| Commits and release notes | Conventional Commits, checked by [commitlint](https://www.npmjs.com/package/@commitlint/cli) through [Lefthook](https://www.npmjs.com/package/lefthook), then [release-please](https://www.npmjs.com/package/release-please) | 2017, 2018, 2019 | 21.3, 2.3, 17.13 | Such as “feat(budgets): add a yearly budget”. The word in brackets is a folder. Version numbers and release notes come from these lines                                                                                                                 |
| Advice for coding agents  | [Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance)                                                                                                                                                 | 2026             | 1.0              | Google’s guides for web pages, so for the web app only. It is switched on in the repository, with its reports to Google off                                                                                                                             |
| Automatic checks          | GitHub Actions                                                                                                                                                                                                               | 2019             | a service        | Runs every check on each change. Free for public repositories, Mac machines included                                                                                                                                                                    |
| Usage and errors          | [PostHog](https://posthog.com/pricing), online in the EU                                                                                                                                                                     | 2020             | a service        | The apps carry none of its code, only a small sender of our own. It also covers the calls of AI assistants, so Mixpanel is not needed beside it. Self-hosters set their own service, or none                                                            |
| Updates                   | [Renovate](https://www.npmjs.com/package/renovate)                                                                                                                                                                           | 2017             | 45.60            | Weekly and grouped, once a release is 14 days old. Merged once every check has passed and a second model has signed off, except encryption, sign-in, roles and storage, which a person merges                                                           |

The files that switch all of this on are in this repository, and `scripts/rules` breaks each rule on purpose to see that it holds. A new package has to be two weeks old, so the versions in use can be a little behind this table.

### Outside services

The server asks for what it needs in Itabi’s own words, through one door. Behind that door, each service has one file, and nothing else can tell which company answers. A switch is a setting and a restart, with no app update.

| Service                 | First choice                                                                        | Tried in its place           | What a switch leaves alone                                                                        |
| ----------------------- | ----------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------- |
| Usage and crash reports | PostHog                                                                             | Mixpanel, or none            | The public list of what is sent. The app asks for a new yes, because people agreed to one company |
| Exchange rates          | Frankfurter                                                                         | Open Exchange Rates, or none | Every amount so far. An entry keeps its rate, with the day and the source                         |
| Models for the chat     | Apple’s, ChatGPT, Claude, or any address that speaks OpenAI’s format                | Each other                   | The chat and its tools. Each person picks a model in the app                                      |
| Nightly copies          | A folder on one’s own server. On the hosted one, a store that speaks S3, as most do | Nothing yet                  | The copies themselves, which are locked files                                                     |
| Where the server runs   | Any machine that runs containers, with any Postgres                                 | Nothing yet                  | Everything. It is two containers and the address of a Postgres                                    |

- **The same checks run for every file of a kind.** Each report arrives once, even after a break. Nothing leaves that is not on the public list. An unknown currency is asked for, never guessed, and a rate names its own day.
- **A wrong setting shows at once.** A server set to a service that Itabi has no file for, or without a key that the service needs, does not start. It names the setting.
- **No mail is sent yet.** If that changes, it goes out over SMTP, which every mail service speaks. If something is sold one day, the payment service gets a file here too, and what someone has paid for stays Itabi’s own record.

| Server setting | required                          | Default                  | What it does                                                             |
| -------------- | --------------------------------- | ------------------------ | ------------------------------------------------------------------------ |
| RATES_PROVIDER | false                             | frankfurter              | frankfurter, openexchangerates or none. With none, people type each rate |
| RATES_KEY      | true, for a source that needs one | none                     | Open Exchange Rates needs a key, Frankfurter does not                    |
| RATES_HOST     | false                             | the source’s own address | For a Frankfurter that the server’s owner runs                           |

Tried out: two services and “none” for both reports and rates, against stand-ins that answer as the real ones do. All of about 19,000 checks passed, and each of 27 faults put in on purpose was noticed. With any one file deleted, the others went on working. The real services are still to be tried.

### Trade-offs accepted

- **Screens are built twice**, in React Native and in Vue. The features decide what a screen shows, so the two only differ in drawing it.
- **The phone’s encryption library is small.** It has one maintainer and last shipped in February 2026. Phase 0 tests it, with react-native-quick-crypto as the fallback.
- **The server is simple and the apps are busier.** It hands over locked entries and exchange rates, so there are no email summaries or server-side reports.

## Supported versions

Itabi supports recent versions only. The bar moves up once a year, in October, after Apple’s new iOS is out.

- **iPhone:** this year’s iOS and last year’s, so 27 and 26 today. Together they ran on 93% of iPhones and iPads at the [end of November](https://telemetrydeck.com/survey/apple/iOS/majorSystemVersions/). Every iPhone from the [iPhone 11](https://support.apple.com/guide/iphone/iphone-models-compatible-with-ios-27-iphe3fa5df43/ios) on can run iOS 27.
- **Screen sizes:** every screen fits any width from the first build, because an app built for iOS 27 [fills most of the iPhone Duo’s inner display](https://developer.apple.com/iphone-duo/prepare/). On a wide screen, everything stays in one readable column.
- **iPad:** the iPhone app runs there from the first build, in Apple’s compatibility view. From phase 4 on, the web app’s wide layout opens there as well. An iPad app of its own comes after phase 6, if it is still wanted.
- **Browsers:** Chrome and Edge 141, Firefox 145 and Safari 26.2, or later. That is every browser updated since the end of 2025. The usual “last two versions” has become too tight, because Chrome now comes out every two weeks.
- **One setting checks it:** the build is set to `baseline 2025`, flags any browser feature newer than that, and adds no workarounds for older ones. AGENTS.md names the same target, because Modern Web Guidance would otherwise aim lower.
- **Anything older** gets a page that says what to update, not a half-working app.
- **An old copy of the app** keeps working offline and keeps its entries. The server names the oldest version it accepts, and the app asks to be updated before it syncs.
- **An older server:** someone else’s server may lag behind the app. The app works with server versions up to a year old. Past that it says the server needs an update, and its entries wait on the phone.
- **Server:** Node 26, the current long-term release, and Postgres 18.
- **Libraries:** updated every week by Renovate, and a new Expo release within a month.

## Languages

No screen contains a sentence, a currency position or a date format. English comes first, and another language is a new file for each feature.

- **Wording:** i18next, with the same files for React and Vue. In a test, English, Polish with its four plural forms, and a made-up language came out identical in both.
- **Features hand over a message’s name and its values**, such as “due in 3 days”, and the screen turns them into words. The server answers with codes.
- **Numbers, money and dates** go through one module. The iPhone’s JavaScript engine has no plural rules and [cannot split an amount into its parts](https://github.com/facebook/hermes/blob/main/doc/IntlAPIs.md), so the module brings both and is tested on the phone.
- **Language and region are separate**, so English wording can go with Philippine, German or Indian formats.
- **Choosing a language:** the iPhone’s own [setting for each app](https://docs.expo.dev/guides/localization/), and a menu on the web.
- **Ready-made categories** follow the language until someone renames them.
- **Search ignores accents**, so “Piña” is found by typing “pina”.
- **Room to grow:** screens fit text that is 40% longer and use start and end instead of left and right. Only the four names in the tab bar have a limit, of ten letters in any language. The made-up language, longer and full of accents, runs through every screen test, so a sentence left in the code shows up.
- **Translators** can work in [Weblate](https://weblate.org/en/hosting/), which hosts public open-source projects for free on request. It is added with the second language.

## Testing and releases

A clunky screen should take minutes to try differently, and a mistake in the sums should never reach the phone.

- **Trying things out:** a development build on the iPhone shows a change from the Mac within seconds. This is where clunky flows get fixed.
- **Daily use:** TestFlight, with [builds made on the Mac](https://docs.expo.dev/build-reference/local-builds/), so no build quota applies. A build [stops opening after 90 days](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/), so a new one goes out at least every 60.
- **Hidden until ready:** every feature has a switch in one file, so half-finished work can go in without showing.
- **Over-the-air updates stay off.** The code on the phone changes only through a build.
- **Sums and rules:** each feature’s own rules are checked one at a time, against made-up cases that a tool generates, and by the owner against his own figures, which stay outside this repository.
- **Dropping features:** the tests of all others run with each feature switched off in turn. Every balance, every payment still to come, and free to spend on each day of the next 15 months have to stay as [the table above](#dropping-a-feature) says.
- **Syncing:** the simulation runs on every change to the core, with the app’s own code and a real Postgres. It compares balances, bills, dates, categories, and from phase 2b budgets and free to spend, with what the simulated person really did. Before a run counts, each rule is broken once on purpose, and the check has to notice.
- **AI assistants:** each tool has to give the app’s own numbers on the same made-up data. After each run, the server’s disk and log are searched for keys and readable entries.
- **Chat:** ten fixed questions and five changes run against one model of each company, before a release and after a new iOS. Each answer has to carry the app’s own number for what was asked, and the server may receive nothing but locked entries.
- **Screens:** the main journeys run by themselves on both apps: set up, log, correct, pay a card bill, go offline and come back. Each one also runs on the smallest supported iPhone with text at 200%, where every key and main button has to stay in view.

## Keeping to it

The rules on this page are checks in the build, not good intentions. A change cannot be merged when:

- a feature uses one that is not on its list, or more of it than its feature.ts offers. Imports of types count too
- the core knows a feature by name, or a feature that gathers can tell who gave it which part
- the core or a feature needs Expo, Node or a browser to run
- a feature’s tests need tables other than the core’s, its own, and those of the features on its list
- money is a bare number. Everywhere, it is an object with its currency
- a screen or an assistant’s tool reads storage or contains a sentence
- a telemetry event is not on the public list
- anything but the sync, server, telemetry and chat modules uses the network
- anything on the server except the connector can reach the code that unlocks entries
- a chat uses a model without naming its service, or keeps anything after it is closed
- a server setting is missing from the one settings file, where each is marked required: true or required: false
- the name of an outside service, such as PostHog, appears outside its own file and the settings
- who may do what is decided outside the roles package, or Better Auth’s parts for roles are used
- a list that can grow without end does not come in pages
- the code is not formatted, breaks a rule of Oxlint or ESLint, or adds a copy of code that is already there
- a commit, or the title of a pull request, is not in the agreed form
- a new version of an encryption, sign-in, roles or storage package was not approved by a person

A machine cannot see every shortcut. In a trial, the checks on features caught 8 of 12 that were put in on purpose. The rest, such as a sum on a screen or a feature that keeps a fee to itself, need someone to read the change.

To change something on this page, a short decision record says what, why and what it costs, and the project’s owner approves it before any code. Layout, wording, colours and the order of steps are free to change at any time.
