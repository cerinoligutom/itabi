# What Itabi does

Itabi logs every expense in any currency, follows credit cards the way banks bill them, and shows what is free to spend today and on any future date. It is open source, can run on a server of one’s own, and encrypts its data so that the server cannot read it. The iPhone comes first and the web second, with the same features on both.

This page describes the finished app. **Build only what an issue asks for,** and see under [Phases](#phases) what comes when. How it is built stands under [Architecture](architecture.md), and what assistants can do under [AI assistants and chat](assistants.md).

## Accounts

An account’s type decides what the app asks for. Income and the minimum to keep belong to each account, so there is no single payday for the whole app.

| Type        | Holds                                    | Asks for                                                                               |
| ----------- | ---------------------------------------- | -------------------------------------------------------------------------------------- |
| On hand     | Cash in a wallet or at home              | Currency, balance and minimum to keep                                                  |
| Debit card  | Money in a bank or an e-wallet           | Currency, balance, minimum to keep, card network and colour                            |
| Credit card | The bank’s money, paid back by statement | Currency, limit, closing and due days, what is owed on it now, card network and colour |

- **Income:** an on-hand or debit account can have any number, each with its own schedule and a fixed or varying amount.
- **Budget period:** one setting says which income starts new budgets, so they run from payday to payday. Calendar months work too, and periods that have begun stay as they are.
- **Minimum to keep:** a bank’s maintaining balance, or money to leave alone. The account shows its lowest point before the next payday and warns when that falls below the minimum.
- **Closing an account:** it leaves the lists, and what it held and any planned items move to another account. Its history stays in search and reports, and it can be opened again.
- **Card look:** network (Visa, Mastercard, JCB, Amex, UnionPay or Others) and one of 12 colours.
- **Last four digits:** optional, to tell similar cards apart. [Card-industry rules](https://www.pcisecuritystandards.org/faqs/1091/) allow them to be kept, and they are encrypted like everything else. They are never required, because some support desks have [accepted them as proof of identity](https://www.schneier.com/blog/archives/2014/01/another_credit-.html). The app never asks for the full number, the expiry date or the security code.

## Currencies

Nothing in the app assumes pesos or dollars. Each account has its own currency, and one main currency, picked in setup, is used for totals, budgets and free to spend.

- **Account currency:** chosen when the account is added, and fixed from then on.
- **What is kept:** each entry keeps the amount that really moved, the amount charged if that was in another currency, and the day’s exchange rate. Past reports use that rate, so they do not shift when rates do.
- **Totals that mix currencies:** they use today’s rate and say “about”. When a rate change alone makes a balance worth more or less, reports show that on its own line, never as income or spending.
- **Changing the main currency:** this changes how totals are shown and nothing else. A budget keeps the currency it was set in.
- **Number formats:** they follow the phone’s region, such as 1.020,09 € in Germany, ¥67,912 in Japan and ₹1,20,000.00 in India.

### Moving money between currencies

Banks rarely convert at the market rate, so the app estimates the amount first and asks for the real one later.

| Stage      | The user                                                  | The app                                                                                      |
| ---------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Sending    | Types what leaves, such as US$200.00                      | Estimates what arrives at today’s market rate, about ₱11,600.00                              |
| On its way | Does nothing                                              | Keeps the estimate in totals and lists the transfer on Home as not final                     |
| Arrived    | Types what the other account received, such as ₱11,452.60 | Shows the real rate and the gap to the market rate, and learns from it for the next estimate |

- **Exact amount already known:** it can be typed when sending, which skips the wait.
- **Fees:** an optional amount, saved inside the transfer. It is shown and counted as an expense, with a category of its own.
- **Other entries:** purchases, income, repeating items and card payments in another currency go through the same estimate and final amount.
- **Rates:** [Frankfurter](https://www.frankfurter.dev/docs/) comes first. It is free, can be self-hosted and covers 219 currencies. One setting on the server switches to another source, and past entries keep the rate they were saved with. The server sends every device the same daily table, so it never learns which currencies someone uses. Without a connection the last known rate is used, and a rate can always be typed. A rate that jumps by more than 10% in a day waits for a yes, and estimates learn only from final amounts within 15% of the market rate.

## Credit cards

A card purchase counts as spending on the day it happens, but the money leaves the bank when the statement is paid.

| Need                      | How the app handles it                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Statement cycle           | Each card has a closing day and a due day. A purchase lands on the right statement, and can be moved to the next one if the bank posts it late                                                                                                                                                                                                                                                                                                |
| Bank moves a date         | The new date applies to one statement, or from one statement on. A payment planned for a later day moves along, and the app says so. Paid statements keep their dates, their total and what was in them, so past months do not change                                                                                                                                                                                                         |
| What is owed              | Billed, unbilled and remaining installments shown separately, with the available limit                                                                                                                                                                                                                                                                                                                                                        |
| Paying the card           | Chosen on each bill, not when the card is added. One bill can have any number of payments, each from its own account and on its own day, already paid or planned. A payment is a transfer, never a second expense. Money moved to a card pays its oldest open bill, however it is entered. It takes the place of the payment planned for that bill that fits best, by account and amount. Anything beyond the bill counts toward the next one |
| Paying part of it         | What is left can move to the next statement. Until then, the bill shows how much has no payment yet                                                                                                                                                                                                                                                                                                                                           |
| The bank’s total          | When a statement arrives, its total can be typed in, and stays as typed. What the entries do not explain comes out of the budgets first, like the gap in a counted balance. It is worked out again when a missing purchase turns up, and can be named later                                                                                                                                                                                   |
| A late bill               | An unpaid statement stays owed after its due date, until it is marked paid                                                                                                                                                                                                                                                                                                                                                                    |
| Free to spend             | The whole bill is set aside as purchases are made, so splitting it changes nothing. An account’s own forecast includes only the payments planned from it, and points out a bill that has none                                                                                                                                                                                                                                                 |
| Automatic collection      | One switch per card, for banks that take the payment themselves. What is left on each statement then comes out of a chosen account on the due date                                                                                                                                                                                                                                                                                            |
| Installments              | Any number of payments, with or without interest, each on its own statement. One that is already running can be added with the payments made so far. For each one, the user chooses to set aside all that is left now, or each payment when it is due                                                                                                                                                                                         |
| Repeating items on a card | Any subscription or bill can charge a card on a schedule. The charge lands on a statement, so the bank forecast drops when that statement is paid                                                                                                                                                                                                                                                                                             |
| Foreign currency          | Stays pending at an estimate until the final amount in the card’s own currency is entered. The card’s real rate then improves the next estimate                                                                                                                                                                                                                                                                                               |
| Refunds, cashback, fees   | A refund is tied to its purchase and takes the same category, so the card, the budget and the reports all get it back. Cashback and fees are ordinary entries on the card                                                                                                                                                                                                                                                                     |

## Future dates

A future transaction is a real record that can be edited, synced and counted.

- **Four states:** planned, pending, posted or skipped. Pending means it happened but the final amount is not in yet, as with a foreign charge or a transfer between currencies.
- **Two balances:** today’s balance counts posted items only. The balance on any later date adds everything planned until then.
- **Fixed or varying:** every repeating item says which it is. Varying ones, such as water and electricity, are planned with an estimate: the average of the last 3 bills, the highest of the last 6, or the same month last year.
- **Nothing posts silently:** on its date, a fixed item takes one tap and a varying one asks for the real amount. Amount, date and account can still be changed.
- **A bill typed by hand still counts once, and so does the pay.** When a new entry fits something due or planned, by its name or account, its amount and its date, Itabi asks “Is this the Internet bill?” before it saves. The form, the typed line, the chat and connected assistants all do this.
- **Repeating items:** change one, or that one and all later ones. Earlier ones keep their amounts, and nothing already paid falls due again when the rhythm changes.
- **Schedules:** every week or every other week, twice a month, monthly, every few months, yearly, or chosen months that can each have their own amount. One can end after a number of payments, and one that ends can be marked as a loan. A loan starts with each payment set aside when it is due, so a long one does not push free to spend below zero for years.
- **One list of everything that repeats:** it shows the monthly average and each item’s next date, and it is where an item is changed or stopped.
- **Paid early or late:** post it with the real date, and it leaves the forecast.

## Free to spend

Free to spend is the money in the accounts, minus the minimums, what is owed, the bills and what is left in the budgets. It has to stay true when someone logs late or forgets, so nothing drops out of it by itself.

- **It looks three months ahead.** The number is the lowest of today and every payday in the next three months. Money that a leaner month will need is kept back now, and shown as such.
- **Late things stay.** A bill or statement whose date has passed stays set aside until someone says what happened. Income counts once it is confirmed, and the new budgets start with it.
- **A bill inside a budget** is part of that budget, so it is not set aside twice.
- **A gap comes out of the budgets first.** When a counted balance is lower than the app’s, the missing money was most likely everyday spending. It can be named later, or counted as something else.
- **Catching up:** after days without logging, one page lists what should have happened and then checks each balance.
- **It explains itself:** one page shows what the number is made of, and what changed it. When an update works it out differently, Itabi says so once, with the old number and the new one.

## Excluding from totals and reports

Accounts, entries and planned items can be excluded without being hidden or deleted. Every switch starts off, so everything counts until someone excludes it.

| What                        | Exclude from totals                                                                         | Exclude from reports                                           |
| --------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Account                     | Its balance shows only on the account itself, not in free to spend                          | What is spent or earned there stays out of reports and budgets |
| Entry that already happened | Not offered. The money moved, so excluding it would make the balance disagree with the bank | It stays out of reports, and its budget gets the amount back   |
| Planned item                | No money is set aside for it                                                                | Each entry it creates is excluded too                          |

- **Transfers:** money from an excluded account joins free to spend once it arrives.
- **Cards:** what an excluded card owes is not set aside, so paying it lowers free to spend.
- **Past months:** a switch applies to them too, because it says what to show and not what happened. It can be turned back at any time, and the history keeps each change.

## Nothing is overwritten

Every change is a new entry in a journal, and nothing already stored is edited or deleted. Balances, statements and reports are worked out from those entries.

| What happens                                           | What the journal gains                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------- |
| A bill planned at ₱640.00 is paid at ₱681.50           | A payment entry; the plan entry stays                                     |
| A US$9.99 charge estimated at ₱602.60 posts at ₱611.32 | A final-amount entry on top of the estimate                               |
| A category, note or amount is corrected                | An entry with the new value; the old one stays in the history             |
| A transaction is removed                               | A removal entry. Removed entries stay in a list, and each can be put back |
| An account or an entry is excluded from reports        | An entry with the new setting, which can be turned back                   |
| The bank moves a due date                              | A new date that starts at a chosen statement                              |

- **Past months stay put.** Card dates, minimums, budgets and income amounts each carry the date they start, so a change affects only what comes after it.
- **Corrections are visible.** A past month changes only when something in it is corrected, and the history shows what changed and when.
- **The history is read-only.** The app writes it, and no line can be edited or removed. A mistake is corrected on the entry itself, in the form it was logged with, and the old value stays in its history.
- **It opens quickly.** Each device also keeps the current state, so it does not replay the journal every time. It can rebuild that state whenever needed.
- **It is kept for good.** Only deleting the whole account erases the journal.

## Categories, tags and search

Categories nest up to five levels, and tags cut across them. Both can be made in the middle of logging an expense.

- **Categories:** each has a name, a parent, a colour, and an icon or an emoji. One inside another takes its parent’s colour until it gets its own. The icons come from Phosphor, an open-source set of 1,512. Removing a category moves its entries to the one above it.
- **Budgets:** a budget can sit at any level and covers everything inside it. A budget inside another is part of it, so nothing is set aside twice.
- **Tags:** any number per transaction, such as a trip, a person or a platform.
- **Repeat purchases:** the app remembers each place with its usual category, account and amounts. A few letters bring it back. The amount already typed is kept, and one far from the usual is questioned.
- **Finding a category:** every category list has its own search, including the one shown while logging. It covers all five levels, forgives typos and knows everyday words, so “petrol” finds Fuel.
- **Search:** covers places, notes, tags, categories, amounts and who wrote an entry. It forgives typos and reads phrases such as “food over 500” or “december coffee”. A category that matches comes first, with its total since payday. Results go back to the first entry, 50 at a time, and a year narrows them, as in “coffee 2025”.

## Reports, reminders and the account

Reports cover any time from one month to all years, and look a year ahead. Reports and reminders are worked out on the device, because the server cannot read the data.

- **By month:** what was spent since payday, next to the same day a month earlier. It is split by category and into needs, wants and what is left, and each category opens to its entries.
- **By year:** the same page for a whole year, next to the year before. Each month opens to its entries.
- **Every entry:** one list, newest first, with each month’s total above it. It loads 50 at a time, and “Jump to” goes straight to any month. The darker a month, the more was spent.
- **Detailed report:** four choices make it. They are when, split by what, which entries, and what to compare with. It can split by category, place, tag, account, or needs and wants. The chart and the table follow at once, each line opens its entries, and a long table comes in pages.
- **Kept reports:** a report can be kept under a name. Only its settings are kept, so it always shows what the book says now. It can also leave as a PDF or a spreadsheet file, which is made on the device and never on the server.
- **Year ahead:** free to spend after each payday, what changes it, and a way to try a purchase in any month.
- **Reminders:** bills the day before, card payments a few days before, and yearly renewals a week before, while there is time to cancel. Also amounts still to enter, an account about to go below its minimum, and preorders about to arrive. Amounts stay off a locked phone unless the user turns them on. Reminders ring on one device, and if that one is gone, the next takes over and says so.
- **Account:** change the password, get a new recovery key, and name or sign out any device. A lost phone can be locked out: one action signs it out, makes new keys and asks for a new password.
- **An unlocked phone is not enough.** A new password, a new recovery key, and signing out or locking out another device each ask for the current master password or recovery key, and the server checks it too. There is one exception, for someone who has lost both. On a phone that is signed in they can ask for a new key, and get it after seven days. Every device shows the request until then, and any of them can stop it.
- **Deleting the account** works inside the app, [which Apple requires](https://developer.apple.com/news/?id=12m75xbj). It asks for the password and offers an export first. It clears the phone at once and the server after 14 days, in case it was not the owner. The hosted server’s backups follow 30 days later.
- **Hiding amounts:** an eye on Home covers every amount on that device, in charts too. The web app locks itself after 15 minutes without use.

## Data model

One transaction record covers logged, planned, transferred and adjusted money. Every record is what its journal entries add up to.

| Record        | Holds                                                                                                                                                                                                                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Account       | Type, currency, minimum to keep, network, colour, optional last four digits, and what it is excluded from; for credit cards, the limit and dated closing and due days                                                                                                                      |
| Transaction   | Date, name, amount in the account’s currency, amount charged if in another one, the day’s rate, account, place, category, tags, note, state, source, the purchase it refunds, the bills it settles, whether it is excluded from reports, and type: expense, income, transfer or adjustment |
| Statement     | One billing period of a card: its purchases, total, due date, payments, and any part moved to the next one; its dates, total and contents are written down once it is paid                                                                                                                 |
| Plan item     | The rule behind income, bills, installments, loans, subscriptions and preorders: account, schedule, when it ends, a fixed or varying amount in any currency, from which day it is set aside, and what it is excluded from; it creates the planned transactions                             |
| Budget        | An amount and currency per budget period for a category, and the account that usually pays it, so card spending is forecast on the due date                                                                                                                                                |
| Budget period | The day it started, and the payday that started it. Which income starts the next one is one setting for the whole book                                                                                                                                                                     |
| Category      | Name, parent, icon, colour, and need or want                                                                                                                                                                                                                                               |
| Place         | A label that remembers a name’s usual category, account and amounts. The name itself stays in each entry                                                                                                                                                                                   |
| Scenario      | What-if changes layered over the plan                                                                                                                                                                                                                                                      |
| Kept report   | A name, and what the report covers: which period, split by what, which entries, and compared with what; never the numbers                                                                                                                                                                  |
| Rate          | Two currencies, the rate between them, source, date                                                                                                                                                                                                                                        |
| Journal entry | Which record changed, what changed in it, when, in which time zone, who wrote it, with their signature, and which parts of it a reader must know                                                                                                                                           |
| Book          | A set of accounts and everything logged in them, with its own key and its own list of currencies                                                                                                                                                                                           |

Each journal entry is encrypted before it leaves the device. Beside it, the server keeps only an ID, its book, its place in the book’s list, the sending device and its running number, which key locked it, what its sender had seen, and the time it arrived. That is enough to sync. It also knows each device’s name and last use, and which assistants are connected.

## Several devices

One account works on any number of phones, tablets and browsers at once. What is logged or edited on one shows up on the others, even after weeks without a connection.

- **Edits:** when two devices change different parts of an entry, both changes count. When they change the same part, the later one stands, and the history keeps both.
- **Removed on one, changed on another:** it stays removed, and the app offers to put it back.
- **Typed on both:** Home asks whether it was one purchase or two.
- **Side by side:** what is logged on one shows on the other within seconds.
- **Away for a while:** a device that has not synced for a day says how old its numbers are, and connects before anyone catches up on it.
- **A new device** signs in with the master password and fetches everything. Home on the others shows it until someone there says “It was me” or locks it out. A new assistant shows up the same way. A request for a new recovery key stays on Home until it is stopped or the seven days are over, also after someone says “It was me”.
- **Reminders** ring on one device, and all of them know which. If that one is gone or silent for a week, the next one takes over and says so.
- **Shared or not:** accounts, categories, budgets and plans are the same everywhere. Face ID, light or dark, language, hidden amounts and AI keys belong to each device.
- **Tablets:** an iPad runs the iPhone app from the start, and the web app’s wide layout from phase 4.

## Same features on phone and web

Both apps get every feature. Offline use is the exception: it stays on the phone, and the web app needs a connection.

- **Kept in step:** one feature list in the repository covers both apps and the connector for AI assistants. From phase 4 on, a feature is finished only when it works in all three.
- **Fitted to the device:** Face ID, the home screen widget and Apple’s AI models belong to the phone. Bulk edit is multi-select on the phone and a table on the web. Long lists load more while scrolling on the phone, and have numbered pages on the web. Web reminders show only while the app is open.

## Encryption

The server stores scrambled journal entries and never receives the key, with one exception for people who connect an AI assistant. This follows [Bitwarden’s design](https://bitwarden.com/help/bitwarden-security-white-paper.md), known as zero-knowledge encryption.

1. The device turns the master password into a key, using Argon2id.
2. That key produces two more. One signs in to the server, and the other never leaves the device.
3. The second one unlocks the person’s user key, a random key that the server holds only in locked form.
4. Entries belong to a book, a set of accounts with a random key of its own. The user key locks the book’s key. Everyone starts with one book.
5. The book’s key encrypts every journal entry. Each entry is tied to its ID, book, device and running number, so a swapped one does not open. It carries its writer’s signature, so nobody can write in someone else’s name, not even a server that has caught the key. Beside it, the sending device signs which entries it had seen, so a missing one gets noticed.

**What follows from this**

- **The server still sees** the email address, IP addresses, when an app is open, change times, the number and rough size of entries, the names of devices, and which assistants are connected and how much each one wrote. It cannot see amounts, names or categories, or which entries belong to the same transaction.
- **A lost password cannot be reset, but the recovery key gets back in.** Sign-up gives one to print. It signs in by itself, opens the data and sets a new password. Losing both means losing the data, unless a phone is still signed in.
- **A new password only puts a new lock on the user key.** Entries stay as they are, and the recovery key still works. Locking out a lost phone goes further: it makes new keys, encrypts everything again and gives a new recovery key.
- **Sharing can come later without converting anything.** Each person then gets a pair of keys, and the book’s key is locked once more for the other person. In a test that took 80 bytes and changed no entry. The server would then know who shares with whom, and the two people compare a short code first so that it cannot slip in a key of its own.
- **Forecasts, search and reminders run on the phone or in the browser**, because the server cannot do them.
- An AI assistant is the exception, and only for people who connect one. The connector on the server gets the book’s key with each request and forgets it afterwards. It never gets the password. A chat inside Itabi does not involve the server at all.
- **The web app is the weaker side.** A tampered server could send a tampered page, a limit [Bitwarden’s web vault shares](https://bitwarden.com/help/bitwarden-security-white-paper.md). A browser used for the first time also cannot tell that a server has gone back to old keys. The iPhone app does not load its code from the server, and it remembers the newest keys it has met.
- **Speed looks fine.** In a test on a cloud machine, 20,000 made-up transactions with two entries each came to 8.4 MB and took under 0.3 seconds to encrypt or decrypt. Phase 0 repeats this on the iPhone and in a browser, signatures included.

## Open source and self-hosting

The same code runs on a hosted server and on anyone’s own machine. Self-hosting should take under 15 minutes from the guide, with [Bitwarden lite](https://bitwarden.com/help/install-and-deploy-lite/) as the benchmark.

| Self-hosting      | Plan                                                                                                                                                                                                                                                                                   |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Install           | One command starts two containers, the app and Postgres, on Intel, AMD or ARM machines                                                                                                                                                                                                 |
| Required settings | The server’s address, and whether new sign-ups are allowed; the rest is generated                                                                                                                                                                                                      |
| HTTPS             | The iPhone app requires it. The guide covers an existing reverse proxy, Tailscale, and a bundled Caddy option                                                                                                                                                                          |
| iPhone app        | A server address field on the sign-in screen                                                                                                                                                                                                                                           |
| Updates           | Pull the new image; it backs up the database before changing it                                                                                                                                                                                                                        |
| Backups           | A nightly copy that is already encrypted, plus an export from the app. Making new keys deletes the copies from before them. Restoring a copy ends every sign-in, and the app says what may be missing. A book’s locked copy can be put into any other Itabi server, so people can move |
| Telemetry         | Off, and the app does not ask, until the server’s owner adds a key of their own, for PostHog or another service                                                                                                                                                                        |
| Exchange rates    | From Frankfurter. One setting names another source, or a Frankfurter server of one’s own                                                                                                                                                                                               |
| AI assistants     | Off until the server’s owner switches the connector on. Claude then has to reach the server over the internet, and the guide shows how to let in only Anthropic’s addresses. Chat inside the apps needs nothing from the server                                                        |

**Making it auditable**

- The code is public from the start, marked experimental until phase 6, and holds made-up data only.
- The encryption format is written down with test cases, so others can check it.
- Server images are built in public and signed. Over-the-air updates stay off, so the iPhone app’s code changes only through a new build.
- App Store builds are harder to match to the source, so the guide also covers building the iPhone app from it.
- The project does not call itself audited until an outside review has happened.

**License and contributor agreement**

- The license is AGPL-3.0, [as used for Bitwarden’s server](https://github.com/bitwarden/server).
- The repository starts with a contributor agreement and a check on every pull request. The agreement lets the project offer contributions under a second license as well, and ship them through the App Store, whose terms [can conflict with GPL-type licenses](https://lxr.kde.org/source/network/kdeconnect-ios/License.md).
- The text needs a lawyer’s look before the first outside contribution is merged.

## What is configurable

Anything personal is data; only the arithmetic is code. No setup may need code of its own.

**Each user sets**

- **Accounts:** any number, each with its own type, currency, income, minimum and look, plus each credit card’s dates, limit and fees
- **Main currency:** any one, used for totals, budgets and free to spend
- **Exclusions:** which accounts, entries and planned items stay out of totals or reports
- **Schedules:** every week or every other week, twice a month (15th and 30th pay), monthly, every few months, yearly, or chosen months, with or without an end
- **Budget period:** the income that starts it, or calendar months
- **Limits:** warning buffer, monthly caps, forecast length
- **Categories:** own list up to five levels deep, icons and colours, needs or wants labels, and a budget rule (50/30/20, 40/40/20 or custom)
- **Tags:** any number, such as a platform, a store or a family member, with any budget broken down by them
- **Installments and loans:** for each one, set aside in full now or each payment when due, with interest as a monthly rate or simply the amount the bank states
- **Reminders:** which ones to get, where they ring, and whether amounts show on a locked phone
- **AI assistants:** which ones are connected, whether each may only read or also make changes, and which model the chat inside Itabi uses
- **Sections on or off:** protected money, expected payments, foreign fees, what-ifs. What a hidden section holds still counts

**Fixed for everyone**

- Calculation order and rounding, with money stored in each currency’s smallest unit, such as cents or whole yen, instead of decimals
- A transaction counts once, and later budget periods always use the full budget
- A converted amount stays marked as an estimate until the real one is entered
- What-ifs never change the plan
- Past entries and paid statements never change by themselves

## Fast logging

In the first release every expense is typed. Notifications from banks are not reliable enough everywhere to build on them. The target is under five seconds from opening the app to saved.

- **Amount first:** then a few letters of the place, which fill in its usual category and account.
- **Say or type it:** one line, such as “250 lunch at the pier from e-wallet”, fills in the same form.
- **It asks instead of guessing.** A bill that is due or already planned, a card payment, a second number or an unknown name gets a question before anything is saved.
- **Favourites** for repeat purchases, and later a home screen widget that opens straight to the amount.
- **Note:** one optional line, where # adds a tag.
- **Offline by default:** an entry saves on the phone and syncs later.
- **Adjust balance** for anything missed, per account, and one page to catch up after days away.

**Automatic capture, after the first release**

- Apple Pay and Google Pay come first, as more local banks support them. Bank notifications can follow where they are reliable.
- Each one is a separate add-on that feeds a review inbox, and nothing counts until it is confirmed.
- Every transaction records its source from day one, so adding a capture route later needs no data change.
- Contributors in other countries can build and test the routes that are hard to test from one place.

## Phases

| Phase                          | What it adds                                                                                                                                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0. Prove the risky parts       | The journal with signatures, encryption on phone and web, sign-in, syncing and its simulation, the server in containers. Plain logging and changing an entry, with categories, transfers and adjusting a balance, and an export |
| 1. Everyday logging            | Accounts by type and currency, a card as an account below zero, places that fill in the rest, search, spending by category, every entry back to the first. Face ID, the recovery key and locking out a lost phone               |
| 2a. Cards and bills            | Every kind of schedule, repeating items, installments, loans, statements, split payments, foreign charges, transfers between currencies, closing an account                                                                     |
| 2b. Free to spend              | Budgets, free to spend with its reasons, catching up, the calendar of what is coming, tags, refunds, excluding, reminders, and logging with one typed or spoken line                                                            |
| 2c. Assistants                 | The connector for Claude and ChatGPT, on one’s own server                                                                                                                                                                       |
| 2d. First testers              | First-run setup, the hosted server with backups, crash and usage reports, every screen on the smallest iPhone and with large text                                                                                               |
| 3. Forecast                    | Needs and wants, detailed reports, a 12-month forecast, protected money, preorders, subscriptions with foreign fees                                                                                                             |
| 4. Web app                     | Every feature the phone has by then, laid out for a big screen                                                                                                                                                                  |
| 5. What-ifs, insights and chat | Comparing purchases, averages, a chat inside the apps, a home screen widget                                                                                                                                                     |
| 6. Open to others              | The self-hosting guide, moving a book to another server, an outside security review, the App Store                                                                                                                              |

Automatic capture, Android, shared accounts and an iPad app come after phase 6.
