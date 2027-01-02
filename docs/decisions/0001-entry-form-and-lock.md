# 0001 The form of an entry and its lock: one signed JSON text, locked with the book’s key

- **Date:** 2027-01-01
- **Issue:** #10
- **Status:** approved

The decision and its reasons take about five minutes to read. Its costs and what else was looked at follow. Everything from [1. The text](#1-the-text) on is for whoever builds it: every field, the lock, what comes later, and ten made-up entries.

## What changes

1. **An entry is one short JSON text that says what a person did.** It is written in one fixed way, [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785.html), so one entry always has the same bytes. That text is what gets signed, stored and locked again after new keys, never what an app made of it.
2. **Each entry names its form, its kind, its writer, and when it was written.** That moment has two times. One is what the device’s clock said. The other puts all entries in order, and is always later than anything the writer had seen.
3. **Thirteen kinds are enough for phase 0.** They are a currency, an account, a category, an expense, an income, a transfer, a count, a correction, a removal, something put back, an answer, a device with its role, and a feature switched on or off.
4. **An entry names what its writer knew, wherever a sum depends on it.** A removal lists what it takes out. A count lists the purchases that were already in it. A purchase lists the ones that look the same. So the sums need nothing but the entries, in whatever order they arrive.
5. **Each device numbers what it writes, inside the signed text.** A break in the numbers makes the app ask instead of trusting the order.
6. **An entry lists the parts that a reader must know.** An app that does not know one of them keeps the entry, leaves it out of its sums, and says so. Everything else that it does not know does no harm.
7. **Amounts, texts and days have limits.** An entry beyond one is kept and never counts, and the app says so beside each balance that it touches. So no balance is silently wrong. Removing such an entry ends the notice, and that works for a wrong correction too.
8. **The signature covers the text, the entry’s ID, its book and the ID of the person’s signing key.** The writer signs, except that the person’s key signs device records. The book’s key locks text and signature together. Outside are a label tied to the lock and a signed note of what the sender had seen.
9. **Every app can lock out a phone,** even one too old to read every entry. What waits for permission has no effect. An answer in the book settles it on every device.
10. **The password goes through Argon2id with 256 MiB and 3 passes.** The app refuses anything below 64 MiB and 3 passes, whatever a server says.
11. **An entry is filled up to a multiple of 512 bytes before it is locked.** Eight examples below take one block each, two take two: the transfer with a fee, and the count that lists the expense and the transfer. An entry with a long note can take two or more as well. So the server can sometimes guess from the size what an entry may be, but never read it.

The owner decided seven of these points, which the documents had left open, [on the issue](https://github.com/cerinoligutom/itabi/issues/10#issuecomment-8275081385): the two times, the first balance, the fee, the type, the currency, the settings of Argon2id and the limits.

The changes to `docs/architecture.md` and `docs/sync-rules.md` cover timing and counts, signatures and keys, roles, labels, notes, padding, doubles and warnings.

## Why

- **A wrong balance has to be impossible, or at least visible.** That is why an entry names what its writer knew. Two devices that were offline for weeks then reach the same sums without guessing. Where only a person can know, the app asks.
- **Two times, because one of them cannot do both jobs.** Say one phone once ran a day ahead. Everything written after it has to be put in order after it, a day ahead as well. With one time, the real hour of each later entry would be gone for good, and a purchase could land on the wrong side of a count. With two, the order stays right and so does the hour.
- **JSON, because it can still be read in 20 years,** with any tool and without this app. Every language writes and reads it. The one weak spot is numbers with fractions, and an entry has none.
- **The signature is inside the lock,** because it would otherwise give something away. Whoever guesses an entry could check the guess against its signature, without any key.
- **The label, the signatures and the fingerprints are lines of plain text.** The library on the phone takes the data that is tied to a lock only as text, so bytes would have needed a detour there.
- **Argon2id is the first choice of [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and of [RFC 9106](https://www.rfc-editor.org/rfc/rfc9106.html#section-4).** The start is the middle setting of libsodium. The floor is the lower of the two settings in RFC 9106.

## What it costs

| Choice                                       | What it costs                                                                                                                                                                      | Can it be turned back?                                                                                                                              |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| JSON text                                    | About two and a half times the size of a packed form. An expense has about 400 bytes                                                                                               | Only for new entries. The app reads this form for good                                                                                              |
| Two times, a number, and the distance to UTC | About 50 bytes per entry                                                                                                                                                           | It can be dropped for new entries. It could never be added to old ones                                                                              |
| Lists of what the writer knew                | 35 bytes per name. A count lists the entries of its account from the last three days                                                                                               | No. An older entry without its list would raise a question each time                                                                                |
| The type of an entry never changes           | An expense typed as an income is removed and logged anew                                                                                                                           | Yes. A later kind could do it                                                                                                                       |
| Limits on amounts, texts and days            | An entry beyond one has to be removed and logged anew. Raising a limit later leaves such entries out on older versions, which say so                                               | Only upwards, and with that gap                                                                                                                     |
| Signature, lock and padding                  | An entry holds 64 bytes of signature and 16 of key ID before its text. Up to 431 bytes of text fit in one block. Locked, that takes 528 bytes                                      | The lock can change, by locking everything again. The signed text and its line cannot                                                               |
| 256 MiB and 3 passes                         | About a third of a second per sign-in, in WebAssembly on a Mac. Not measured on a phone yet, that is #31                                                                           | Only upwards for an account that exists, because the app refuses anything weaker than it last used. New accounts can start lower, down to the floor |
| A lock-out                                   | With a higher form or conflicting device keys, the maker writes only its own record. Others that stay write theirs when they get the new keys                                      | No                                                                                                                                                  |
| Keeping disputed copies                      | A lost phone can fill an older list with bad signatures. Each new list stores and checks them again. The warnings can last for good                                                | Dropping them could lose the only good copy                                                                                                         |
| A phone without the newest app version       | It may show that something is missing until it is updated, or until the person ends that after a lock-out. Until the update, its numbers may then differ from those of a newer app | That is the purpose. The list of must-know parts stays empty for everything that phase 0 can write                                                  |

Nothing has to be converted now, because no entry exists yet. After the first real entry, a change to points 1 to 9 means that the app has to read both forms for good.

## What else was looked at

| Option                                                                                                 | First release | Why not                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [CBOR](https://www.rfc-editor.org/rfc/rfc8949)                                                         | 2013          | A third smaller, or more than half if numbers stand for the names. But nobody can read it without a tool, it needs one more package, and the padding would eat most of what it saves                                                                                                                                                                                                                                                                                                                                                                                                        |
| Protocol Buffers                                                                                       | 2008          | Saved bytes can be signed and checked as often as one likes. But their own documentation does [not promise the same bytes](https://protobuf.dev/programming-guides/serialization-not-canonical/) when something is written again. So no test could compare them, and like CBOR it needs a tool to be read                                                                                                                                                                                                                                                                                   |
| JSON in any order, signed as it comes                                                                  | 2001          | It would work, because readers check the bytes as they came. One fixed way costs 10 lines more. In return, a test can compare bytes, and no text can be read in two ways, such as one that names a part twice                                                                                                                                                                                                                                                                                                                                                                               |
| One time per entry                                                                                     |               | It loses the real hour, as said above                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| The place in the server’s list, as what one knew                                                       |               | One number instead of lists. But places shift when a server comes back from a backup or a lock-out drops entries, and the sums would then depend on the server                                                                                                                                                                                                                                                                                                                                                                                                                              |
| A time or a [snowflake ID](https://en.wikipedia.org/wiki/Snowflake_ID) in the place of the plain count | 2010          | Both always go up too, and would tell which of two entries is later. Every entry has that already, in `at` and `tick`. But both skip values all the time, so nobody can tell an ordinary gap from one where a phone lost its memory. And a phone that was put back goes on with a new time, so nothing comes twice. The machine number in a snowflake ID comes back with the copy. In 40,000 made-up histories of one phone, 307 balances were silently wrong with either of them, and none with the count. Naming the entry before would show it as well, for about 40 bytes instead of 11 |
| Two entries for a transfer, or for its fee                                                             |               | Half of it can get lost or removed. Without one entry for both sides, 217 of 1,000 histories went wrong                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| The signature outside the lock                                                                         |               | The server could check a signature without reading. But it does not need to, and it could then test guesses                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| AES-256-GCM                                                                                            | 2007          | Its nonce is too short to be picked at random for good, and it is slow on devices without support for it. XChaCha20-Poly1305 has [no such limit](https://doc.libsodium.org/secret-key_cryptography/aead)                                                                                                                                                                                                                                                                                                                                                                                    |
| [AEGIS-256](https://www.rfc-editor.org/rfc/rfc10032)                                                   | 2013          | libsodium [recommends it](https://doc.libsodium.org/secret-key_cryptography/aead) on processors that speed up AES, and XChaCha20-Poly1305 on all others. Every iPhone has such a processor, but the library on the phone does not offer AEGIS. The label names the form of the lock, so a switch stays open                                                                                                                                                                                                                                                                                 |
| PBKDF2, scrypt                                                                                         | 2000, 2009    | OWASP names scrypt for where Argon2id is missing, and PBKDF2 for where a US standard demands it. PBKDF2 needs hardly any memory, so graphics cards guess fast                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Argon2id with 64 MiB or 1 GiB at the start                                                             | 2015          | 64 MiB is the floor, and four times cheaper to guess. 1 GiB can fail on an older phone, and nobody has measured one yet                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| The email address as part of the salt                                                                  |               | It would only help against a server that hands the same salt to many people. Changing the address would then need the password                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| A lock that fits only one key (key commitment)                                                         |               | It matters where an attacker picks the text and several keys. An entry carries a signature as well, and the server can test guesses of a password with the sign-in key anyway                                                                                                                                                                                                                                                                                                                                                                                                               |
| No padding, 256 bytes, 1,024 bytes, or [Padmé](https://arxiv.org/abs/1806.03160)                       | 2019          | Without padding, every length shows. 256 shows more of how long a note is. 1,024 hides short notes too, but doubles the smallest block. Padmé is made for long files, and hides little on texts this short                                                                                                                                                                                                                                                                                                                                                                                  |

## 1. The text

1. It is JSON in UTF-8, written by RFC 8785: the parts in the order of their names, no spaces between them, and one way to write each character.
2. Every number is whole and lies within ±9,007,199,254,740,991, the range in which JavaScript is exact. `-0` does not occur. A rate is decimal text.
3. A text is kept as it was typed. Half a character, such as one part of an emoji cut in two, cannot be written.
4. A part without a value is left out. `null` occurs only as a value in the `set` of a `body`, where it empties a part.
5. A list of IDs or of words is in order and holds none twice. An ID is 16 random bytes, in 32 characters of lowercase hex.
6. The signature is checked first, over the bytes as they came. Nobody writes the text anew for that. Then reading it and writing it again has to give the same bytes, or the entry [cannot be right](#5-what-cannot-be-right).
7. From the first attempt to send on, the text never changes. Before that, the app may put its clock right in it, and a day that was left on “today”. Whether it was is noted on the device, not in the entry.

## 2. What every entry holds

| Part      | Holds                                                                                                                                                                                                                                             |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `body`    | An object that says what the person did. What it holds depends on the kind                                                                                                                                                                        |
| `by`      | The ID of the device or assistant that wrote it                                                                                                                                                                                                   |
| `form`    | The number of this form: 1                                                                                                                                                                                                                        |
| `kind`    | One of the kinds below. The kind of a feature that can go starts with its folder, such as `categories/category`. The others belong to the core                                                                                                    |
| `must`    | The parts that a reader must know, as a list of words. Left out if there are none, and always in a `device` record                                                                                                                                |
| `written` | `clock`: milliseconds since 1970 by the device’s clock, as corrected. `at` and `tick`: the place in the order. `number`: counts what this device has written. `zone`: the time zone, such as Asia/Manila. `offset`: its minutes ahead of UTC then |

The ID and the book are not in the text. They stand in the label, and the signature covers them, so they cannot contradict it. The ID is also the name of whatever the entry made, such as an account.

1. **The order** goes by `at`, then by `tick`, then by the ID, the smaller one first. `at` is the clock and `tick` is 0, as long as that is later than everything the writer had seen. Otherwise `at` is the latest one it had seen, with one `tick` more than the last entry there. If that last entry already has a `tick` of a billion, it takes the next millisecond with `tick` 0. What waits or was refused plays no part in this, and neither does what the entry itself lets wait or refuses. If no later place is left, it takes the last one.
2. **The clock** decides what hour the app shows, and what came first between a purchase and a count.
3. **The distance to UTC** is written down, so that no device needs a table of time zones to read an old entry, or works it out from a newer table that says something else.
4. **The number** starts at 1 and goes up by one from the highest the device knows in its own name. It counts what the device writes. The running number in the label counts what it sends.

### Words with one meaning

- **An entry counts** if it has arrived, [its writer was allowed to write it](#who-may-write), the app [knows its kind and what it must](#4-what-a-reader-must-know), and it [can be right](#5-what-cannot-be-right).
- **It is there** if it counts and no removal has taken it out, as rules 3 and 4 below say. The book **has** an account, a currency or a category if that entry counts, taken out or not.
- **Earlier, later, first and last** go by the order, unless the text says “by the clock” or “on the list”.
- **An app can read** a text that is JSON within the limits of size and has no higher `form` than it knows. If a part is in it twice, it reads the last one. It then takes from it what it needs to check another entry or a signature, even if the entry cannot be right.
- **An entry has a place in the order** if its text and its `written` are right and the app knows its `form`. Any other is neither earlier nor later than anything.
- **An entry names only what its writer had seen,** so all of it is earlier. One that names something later, or itself, cannot be right. Only the answers `wait`, `yes`, `no` and `skip` may name something later, because a lost phone can claim any time.
- **A name leads nowhere** if that entry does not count, or is of another kind than the part is for. The part then names nothing: an expense that was moved to such a category is in none. An account and a currency are the exception, because nothing adds up without them.

## 3. The kinds of phase 0

An amount is `{"currency": ID, "minor": whole number}`, and names a currency line of the book. A part in brackets can be left out.

| Kind                  | Parts                                                                                                                                                                                                                                                                     | Can be corrected          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| `currency`            | `code`, `symbol`, `decimals` from 0 to 8                                                                                                                                                                                                                                  | Nothing                   |
| `account`             | `name`, `type`: `hand` or `debit`, `balance`: what was in it when it was added. Its currency is that of the balance                                                                                                                                                       | All, but not the currency |
| `categories/category` | `name`, `for`: `spending` or `income`, [`parent`], [`icon`]: `{"name": …}` from the set or `{"emoji": …}`, and with neither or both it shows none, [`colour`]: the name of one                                                                                            | All but `for`             |
| `expense`, `income`   | `account`, `amount`, `day`, [`name`]: what it was for, [`category`], [`note`], [`alike`]: entries that look the same and that the writer could see                                                                                                                        | All but `alike`           |
| `transfer`            | `from`, `to`, `amount`, `day`, [`fee`]: `{"amount": …, "category": …}`, the category only if there is one, [`note`], [`alike`]                                                                                                                                            | All but `alike`           |
| `count`               | `account`, `amount`: what was really there, `before`: the count before this one, or the account if there is none, `knew`: what was already in it, `gap`: `everyday` or `other`, what the unexplained part is taken for                                                    | `amount`, `gap`           |
| `correct`             | `of`, `set`: the new value of each part that changes, `was`: for each of them, the ID of the entry that had set it, as the writer saw it, also for a part that the reader does not know. A part that nothing had set is left out                                          | Never                     |
| `remove`              | `of`, `saw`: all that it takes out, [`fixes`]: the corrections of it that the writer had seen, [`stays`]: for a double, the one that stays                                                                                                                                | Never                     |
| `putback`             | `of`                                                                                                                                                                                                                                                                      | Never                     |
| `answer`              | `about`: the entries it is about, `says`: one of the words in rule 10, [`day`]: the entry that had set the day, needed for `before` and `after`                                                                                                                           | Never                     |
| `device`              | `device`: its ID, `key`: the public half of its signing key, `name`, `number`: counts its records, `role`: `owner`, which may do everything, or `none` once it is locked out, `version`: that of the role in `packages/roles`, now 1. Both numbers go from 1 to a billion | By its next record        |
| `switch`              | `features`: names of folders, `on`: `true` or `false`                                                                                                                                                                                                                     | By the next one           |

Nothing in phase 0 writes `switch`, but its apps already obey it. Otherwise an old version would show other numbers on the day that a feature goes. A `switch` that is there and says `false` stops every earlier entry of those features, and every later one until a `switch` says `true`. A feature’s entries are those whose kind starts with its folder. One that was stopped does not count, and the app says and asks nothing about it. Only the question of whether its writer was allowed to write it stays. A `switch` with `true` brings nothing back. Removing the one with `false` does.

1. **The kind gives the direction.** An amount is never negative, except what is in an account. The kind of an entry never changes. A fee leaves the account in `from` on top of the amount, and counts as an expense.
2. **A correction** holds only what changed. Each part in `set` is checked by itself, and with one wrong part none of the correction counts. After that, each part stands for itself: what holds is the last correction that is there and sets this part, or else what was first typed. So if one correction moves an entry and changes its amount, and a later one changes only the amount, the move stays. One that moves an entry to an account in another currency sets the amount as well. `was` changes no sum. It only lets the history show that two devices changed the same part.
3. **A removal** takes out each entry that it lists in `saw`, whatever it is and whether it counts or not. An app lists the one in `of` and each `putback` of it, and with `stays` nothing else. Without `stays`, it also lists each double that is out in favour of that one, each that is out in favour of such a double, and so on, always with every `putback`. What was taken out is there again while a `putback` of it is there. So something put back stays, if the one who removed it had not seen that. It copies nothing: the entry is back as it last stood, with what other devices corrected in the meantime. Corrections are only listed in `fixes`, and a later one does not bring the entry back. The app points it out. Anything can be removed, but [not what settles who may write](#after-a-lock-out). Without a correction, the value before it holds again. The app offers that only for a correction that cannot be right.
4. **A double** is taken out by a removal with `stays`, wherever that leads. First all removals without it take effect, and then these, one by one in the order. Each needs an expense, an income or a transfer that stays: the one in `stays`, or if that was itself taken out as a double, one that stayed for it, and so on. If this leads to no entry that is there, or only to what the removal takes out itself, the removal does nothing. So of several copies one always stays: if A was taken out for B, and then B for C, A follows to C by itself. And a double counts again if the one that stayed for it is removed by someone who did not know of it.
5. **The balance** is the amount of the last count, plus everything up to the day on screen that is not in it. That day matters for nothing else here. The `balance` of an account is its first count.
   - **The last count:** each count builds on the one in `before`, and through it on those further back, also on ones that were taken out. Where a name leads nowhere, or to another account, the row ends at the account. Of the counts that are there, leave out each that another one of them builds on. Of the rest, the latest by the clock is the last, and with equal clocks the later one.
   - **The unexplained part** of a count is its amount, minus that of the count before it, minus everything that is in this one and not in that one, plus what is in that one and not in this one. The count before it is the nearest in its row that is there, and at the end the account. The last count has one, and so has each that it builds on and that is there. So every account adds up: its first count, everything since that is not in that one, and the unexplained parts make the balance.
   - **Questions** come up only about the last count. For an earlier one, what nobody has settled is not in it.
   - **A number beyond ±9,007,199,254,740,991,** the exact range, is never shown, not even rounded. That goes for a balance, an unexplained part and a total. In its place the app says that it is too large. Whether a number fits goes by its exact result, and not by the order in which it was added or by what came up on the way. So an unexplained part that is too large does not make the balance too large. Every other number stays, and every entry still counts.
   - **A total** adds up balances, unexplained parts and amounts of one currency, each by itself, and never the totals of smaller groups. It is too large if its own result is, and also if one of the balances or unexplained parts in it is. A smaller group whose total is too large changes nothing about it.
6. **Whether a purchase is already in a count** is settled by the first of these that fits. The same goes for an income, and for each side of a transfer.
   - `knew` lists the entry that sets its day, that is the purchase itself, or the correction whose day holds: it is in. A count lists what was in the balance on screen and was written in the last three days. That goes by the entries that make up the balance, so a count lists them also where the app says that the balance is too large. A day that is corrected later is judged anew.
   - Its day began at least 20 minutes after the count: it is not in.
   - Its day was over at least 20 minutes before the count, or the purchase was written down at least 20 minutes before it: it is in. Two clocks can differ by that much. On one and the same phone the 20 minutes fall away in this point, and the order says which of the two was written first.
   - An `answer` says so. It holds only while the day is set by the entry that it names.
   - Nothing does. The app asks, and the purchase is not in until someone answers.

   All of this goes by the clock. “Written down” is always the purchase itself, however late it was corrected. A day lasts from its first start to its last end, by the `offset` of the entry that sets it and by that of the count. If that entry was written in the first 20 minutes of the day that it sets, by its own clock and `offset`, the day starts one day sooner.

   **One and the same phone** means that the purchase and the count have the same device in their labels, with no break between them: each `number` of that device from the one to the other has arrived exactly once, and each is later in the order than the one before. After a break, as when a phone was put back from an old copy, they are judged like entries of two devices. Every entry with a place in the order takes part in this, also one that cannot be right, but [none that waits or was refused](#who-may-write).

7. **Two entries look the same** if both are there, both are expenses, incomes or transfers, and their kind is one. Each has up to two values for `amount` and for `day`: what was first typed, and what holds now. One `amount` of the first has to equal one of the second, and one `day` of the first has to be at most one away from one of the second. A fee plays no part. That raises a question, unless one of them lists the other in `alike`. The answer is `two`, or a removal that names the one that stays.
8. **What was removed but is still in use:** an account stays in sight while an entry that is there has it in `account`, `from` or `to`, and a currency while an account in sight has it. Categories are put into each other one by one in the order, as each was added or its `parent` corrected. A step is skipped if it puts a category below itself or any on a sixth level, or under one with another `for`. Two `for` are compared as they are written, also if the app does not know the words, so an unknown one fits under the same one and under no other. Those that were taken out keep their place in this. A step to a name that leads nowhere goes to the top. What sits in a category that was taken out counts in the nearest one above that is there, or else in none. An entry in one with the wrong `for` counts in none. An expense and a fee need `spending`, and an income needs `income`.
9. **The main currency** is set by a correction whose `of` is the book’s ID, with the part `main`. In the `of` of a correction that ID always means the book, even if an entry has the same one. Until there is one, or with `null`, it is the first currency that is there. Other settings of the whole book can follow the same way.
10. **An answer** holds only if `about` lists exactly the IDs below. Except for [permission answers](#after-a-lock-out), the last one that is there decides. Removing it restores the earlier answer or question.

    | `says`              | `about`                                           | What it settles                                                                                                                                                                                                                                                                                                                                                           |
    | ------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
    | `before`, `after`   | The purchase, and the count or the account        | That the purchase came before or after the count                                                                                                                                                                                                                                                                                                                          |
    | `two`               | The two entries                                   | That they look the same and are not                                                                                                                                                                                                                                                                                                                                       |
    | `mine`              | The first record of a device                      | That a new device is one’s own. “First” is the earliest record that counts. It has to come from another device whose own first record is earlier, and which is the first of the book or has such an answer itself. Nobody is asked about the first device, or about one whose [newest record](#who-may-write) says `none`                                                 |
    | `leave`             | The entry that was removed, and corrections of it | That it stays removed, although it was changed. The app asks about each entry that counts, was taken out, and has a correction that is there and that nobody knew of. Known are those in `fixes` of a removal that took it out, and those in any such answer. The corrections that an answer names need not count. What has not arrived, or cannot be read, is not judged |
    | `wait`, `yes`, `no` | Any entries                                       | [Whether they count](#after-a-lock-out), if their writer may not have been allowed to write them                                                                                                                                                                                                                                                                          |
    | `skip`              | Any entries                                       | [No more notice about them](#who-may-write)                                                                                                                                                                                                                                                                                                                               |

## 4. What a reader must know

1. **Each word in `must`** is a kind (`plan`), a part that stands directly in the `body` of a kind (`expense.settles`), one of the words that `type`, `for`, `gap`, `says` or `role` can hold (`account.type=credit`), or a part of every entry (`entry.request`). Any other form is unknown, such as `transfer.fee.amount`. If the app does not know one of them, it keeps the entry, leaves it out of its sums, and says beside its numbers that something is missing, until a removal takes that entry out. If it is one that [no removal undoes](#after-a-lock-out), such as a `no`, only an update ends that, or [a `skip`](#who-may-write). An app of phase 0 knows the kinds, the parts and the words in sections 2 and 3, and no more.
2. **What is unknown and not in `must` does no harm.** An unknown kind is kept in silence. An unknown part, at any depth, or an unknown word such as the name of a colour, is passed over, and the rest of the entry counts, even if that part is needed. A correction that sets a part to such a word leaves it unknown, and the value before it no longer holds. An unknown role, or an unknown `version` of one, is the exception: it allows nothing. What that device writes under it is kept, and the app says that something is missing, as in point 1. It asks for an update while it says so, or while the newest record of a device has such a role and no record names a higher number of the person’s key. So whoever adds a limit for a device raises the `version`.
3. **`must` names what would change a sum or a question** if it were overlooked. Whoever adds a part decides that in its decision record, with an example.
4. **`form` goes up** only when section 2 changes, or a part gets another meaning. An app keeps an entry with a higher number and looks at nothing else in it. It says that something is missing and asks for an update. A removal does not end that, only the update or [a `skip`](#who-may-write). It reads every lower one for good.
5. **A name never gets a second meaning,** not even after its feature is gone.

## 5. What cannot be right

Such an entry is kept and never counts, and [the app says so](#what-the-app-says-about-it). Every device has to decide that alike, so this list is part of the form. So is the order in which an app checks: whether the text is JSON within the limits of size, whether its `form` is a higher whole number within the range of section 1, once it is rounded to a 64-bit floating-point number as JavaScript does when it reads JSON, the rest of the first line below, what every entry holds, `must`, the kind, and then everything else. What stops it first decides, and the rest is not looked at. So what is wrong with an entry by itself comes before what shows only in its book, and there a name of itself or of something later comes before the other lines. Of several lines found in one step, the first in the table holds.

| What                   | Limit                                                                                                                                                                                                                                   |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A text                 | 65,536 bytes before it is filled up, and 16 levels of brackets. And what points 1 to 4 of section 1 say                                                                                                                                 |
| An amount              | 999,999,999,999,999 of the smallest unit, that is 15 digits                                                                                                                                                                             |
| A rate, later          | 32 characters. A million digits took 50 ms in #9                                                                                                                                                                                        |
| A day                  | A real date from 1900-01-01 to 2199-12-31                                                                                                                                                                                               |
| `clock`, `at`          | From 2000 to the end of 2199, in UTC. `offset` within ±1,440 minutes, `tick` from 0 to a billion, `number` from 1 to a billion, `zone` 1 to 60 characters                                                                               |
| A name, a note         | 1 to 200 and 1 to 2,000 characters, counted as JavaScript counts them, so most emoji are two. A code or symbol 1 to 12, and every other word, an icon or a colour 1 to 100                                                              |
| A part                 | One that is needed is missing, or one holds something else than section 2 or 3 says, such as an ID of another length, or `must` in a `device` record. What is only unknown [is not wrong](#4-what-a-reader-must-know)                   |
| A list                 | Not in order, or with one twice. `must`, `about` and `features` with none                                                                                                                                                               |
| A name of an entry     | Of itself, also in a `wait`, `yes`, `no` or `skip`. Or of one that has arrived and is later in the order, except in those four. Whether that one counts plays no part                                                                   |
| An account, a currency | The book does not have it, or it is an account without its currency. Once it arrives, the entry counts                                                                                                                                  |
| A transfer             | From an account to itself, or with a fee in another currency than its amount                                                                                                                                                            |
| A count                | In another currency than its account                                                                                                                                                                                                    |
| A correction           | Of a part that cannot be corrected, that empties one that is needed, or that gives an account or a count another currency                                                                                                               |
| A removal              | One that does not list its `of` in `saw`. One with `stays`, if its `of` is no expense, income or transfer, or if `saw` lists anything besides its `of` and each `putback` of it. What has not arrived, or cannot be read, is not judged |

- **A correction whose `of` has not arrived, or does not count,** has nothing to work on. What is in `set` is then not checked. Something put back is not wrong either, whatever its `of` is.
- **What only goes wrong together,** such as corrections, or the parts of one, that leave a transfer with one account on both sides, or an amount in another currency than one of its accounts, stays out of the sums, and Home asks about that instead of about a count. So does an expense that was typed that way, because a correction can put it right.
- **The forms refuse all of this** before it is written. So it takes a mistake in an app, a newer app with a higher limit, or an assistant to get there.

### What the app says about it

1. **Beside each balance that the entry touches,** and each total with that balance in it, the app says that an entry is not counted. From there, one tap leads to which entry it is, which device wrote it, when, and why it does not count. Settings lists all of them.
2. **Which balances it touches** is settled by the first of these that fits:
   - Its text is what is wrong: every account that the book has.
   - It is a category, an answer, a device or a switch, or its `of` leads to one of these or to the book: none. It is only listed in Settings. An `of` leads on through corrections, removals and what was put back.
   - Otherwise the accounts that it names in `account`, `from` or `to`, also in `set`, and the account that it makes. And with an `of`, those of the entry that this leads to, as it stands now if it counts. If none of them is an account that the book has: every one that it has.
3. **To show this, a device needs** four things about each such entry: its ID, the device in its label, the line of the table above that it broke, and the accounts that it touches. It takes them from the label, the text and the book, and saves them in one step with the totals. Nothing of this is written into an entry or sent, and every device comes to the same result. “When” is the `clock`, or the time of arrival if that is what is wrong.
4. **It ends** when a removal takes the entry out, when what it lacked arrives, or when an update of the app counts it. A correction does not help, because the text stays as it is. So the app offers to remove it and to write it anew. That works for every kind, a correction or a removal included: the history keeps both, and nothing that counted changes.

## 6. The lock

All the cryptography is libsodium’s, and both its version for the web and the one for the phone have every part that is used here. An angle bracket stands for a value, and every other character for itself. IDs, keys and fingerprints are written in lowercase hex, and numbers in decimal digits without a zero in front. Between two values stands one space. A new line is the one byte `0x0A`, and none stands at the end.

| Line                                                                                         | What it is for                                                                                |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `itabi entry 1 <book> <id> <person key ID>`, a new line, then the text                       | Signed by the writer, with Ed25519                                                            |
| `itabi device 1 <book> <id> <person key ID>`, a new line, then the text                      | The same for the kind `device`, signed with the person’s key instead                          |
| `itabi lock 1 <book> <id> <device> <series> <number> <book key ID>`                          | The label. It is tied to the lock as additional data                                          |
| `itabi list 1 <before> <book> <id> <device> <series> <number>`                               | Its BLAKE2b-256 is the fingerprint of the list up to here                                     |
| `itabi seen 1 <book> <id> <device> <series> <number> <book key ID> <sender> <place> <print>` | The note, signed by the sender: who sends, up to where it had read, and the fingerprint there |
| `itabi user-key 1 <person> password` or `… recovery`                                         | Tied to the two locks on the user key                                                         |
| `itabi ring 1 <person> <number>`                                                             | Tied to the lock on the key ring                                                              |

`<person>` is the ID made at sign-up. Give each signing key of the person and each book key a fresh random ID. Two devices can both make key 2. A signature or label names the key by ID, so both can be checked without relying on that number. `<before>` is the preceding fingerprint, initially 64 zeros. The 1 gives the form of each line. The form of the lock also stands beside the entry.

**To lock an entry:** join the 64 signature bytes, the 16 bytes of the person’s key ID (decoded from hex) and the text, without separators. Then comes one byte `0x80`, and zeros up to the next multiple of 512 bytes. All of it is locked with XChaCha20-Poly1305 under the book’s key, with 24 new random bytes as nonce, each time anew. The limit of 65,536 bytes is that of the text alone, so up to 66,048 are locked, and up to 66,064 come out. **To open one,** reverse those steps. Fewer than 80 bytes after removing the padding means it did not open.

1. **What the server sees** is the form of the lock, the label, the nonce, the locked bytes, the note and the time of arrival.
2. **`device`** is the writer. **`series`** is a random ID for a run of numbers starting at 1, belonging to the sender. On an ordinary send the server takes each entry ID once.
3. **The fingerprint leaves out** the book key ID and the locked bytes. Both change when everything is locked again.
4. **The note is signed anew for each attempt to send,** by whoever sends. An assistant signs one only for its own entries. Without a note, or with one that does not fit the reader’s own list, the app says that the lists differ, and compares them.
5. **With a new key comes a new list.** Read and compare to the end. If the list changes before the swap, compare again. Keep in order every copy that opens under this list’s book key ID with valid padding, including copies [turned away](#who-may-write) for a signature, a repeated ID or an unknown signing key ID. A missing key can turn up later. An update can reject the first copy and accept the second.
   - Only while building the replacement does the server take one row per place, even for a repeated ID. Retrying a place adds nothing. If two copies use the same number in one series, give them distinct numbers in a fresh series. Lock each copy anew with its original text, signature and person’s key ID.
   - The maker signs a new note for each place, with the preceding place and its fingerprint. A note holds only on the list whose key it names. Drop pages still on their way from the old list and ask again.
6. **The padding can change at any time,** because whoever opens an entry only looks for the last `0x80`. This is what [`sodium_pad`](https://doc.libsodium.org/padding) does. Nothing is compressed, since that would show in the length.

### The keys

| Key                    | Where it comes from                                                                                                                                                             | What it does                                                      | Where it is                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------ |
| From the password      | Argon2id gives 32 bytes, and [`crypto_kdf`](https://doc.libsodium.org/key_derivation) makes two keys of 32 bytes from them, with the context `itabipwd` and the numbers 1 and 2 | 1 signs in to the server. 2 locks the user key                    | Nowhere. It is worked out at sign-in                               |
| From the recovery key  | The same from the BLAKE2b-256 of its 15 random bytes, with the context `itabirec`                                                                                               | The same. It needs no Argon2id, because nobody can guess 120 bits | On paper                                                           |
| User key               | Random, 32 bytes                                                                                                                                                                | Locks the key ring                                                | At the server, locked twice. On a signed-in phone, in its keychain |
| Person’s signing key   | Random, with a random ID                                                                                                                                                        | Signs the record of each device and its role                      | In the key ring, with the public halves of the older ones          |
| Book’s key             | Random, 32 bytes, with a random ID                                                                                                                                              | Locks every entry of the book                                     | In the key ring, with the older ones                               |
| A device’s signing key | Random, made on the device                                                                                                                                                      | Signs what it writes and what it had seen                         | Only on the device. The public half stands in its record           |

1. **The password** is used as [RFC 8265](https://www.rfc-editor.org/rfc/rfc8265.html#section-4.2) has it: every kind of space (`Zs` in Unicode) becomes an ordinary one, letters with accents get one way of writing (NFC), and then it is UTF-8. So two keyboards give one key.
2. **The recovery key** is 24 characters on paper, in six groups of four. They come from `0123456789ABCDEFGHJKMNPQRSTVWXYZ`, [which has no look-alikes](https://www.crockford.com/base32.html). Each stands for five bits, the highest first, so 24 make 15 bytes. Whoever types them may use small letters, spaces and dashes. An `O` is read as `0`, an `I` or `L` as `1`.
3. **Each lock on the user key** is 24 new random bytes as nonce, followed by the 32 bytes, locked with XChaCha20-Poly1305 and nothing filled up. That makes 72 bytes.
4. **The key ring** is JSON as in section 1. Pad it and lock it under the user key with the `ring` line and a fresh nonce in front. Sort books by ID. Each `keys` list runs from oldest to newest. A key’s number is its place there, starting at 1. Look it up by ID alone. Only the last signing key keeps its `seed`, the 32 bytes libsodium uses to make it. Keep unknown parts.
   - On ordinary changes append new keys and raise the ring’s own `number`. Refuse a lower number or different text at the same number. Even at a higher number, check every known ID and key in its old place, comparing only the public part for signing keys. Reject repeated key IDs. On disagreement warn and keep both rings and lists apart for [#23](#not-settled-here). Compare key numbers only within one ring.

   ```text
   {"books":[{"id":"<book>","keys":[{"id":"<id>","key":"<64 hex>"},{"id":"<id>","key":"<64 hex>"}]}],"form":1,"number":5,"person":{"id":"<person>","keys":[{"id":"<id>","public":"<64 hex>"},{"id":"<id>","public":"<64 hex>","seed":"<64 hex>"}]}}
   ```

5. **A new password** gets a new salt and a new lock on the same user key. Nothing else changes.
6. **A lock-out** comes with a new password. It makes a new user key, a new signing key of the person, a new key for each book and a new recovery key. Normally it signs the current roles anew, with `none` for each device locked out. [Point 6](#who-may-write) says when devices write their own records instead. For its own entries still to send, a device signs the same texts again with the new key ID.
7. **Sharing a book later** locks its key once more, for the other person’s public key, with `crypto_box_seal`. That takes 80 bytes.

### Who may write

1. **Turned away** means that the app warns and treats that copy as absent while the check fails, except when finding keys in point 2, [making a list](#6-the-lock) or matching a [`wait`](#after-a-lock-out). Check again from the start when the ring or records change or the app is updated. Turn a copy away if
   - it does not open, or is filled up wrongly,
   - its label names another key than the one of this list,
   - its text names another device in `by` than its label,
   - it names a person’s key ID that the key ring does not have,
   - its signature does not fit, as point 2 says,
   - or, checked last, one with the same ID, which was not turned away, is before it on the list.

   A `by`, `device` or `key` that is no ID or no key proves nothing either way. Section 5 settles that.

2. **The signature** must fit the writer’s device key. Find it among all records signed by the person for that device. Of these, take the ones under the newest of the person’s keys that signed any of them, then the first of those on the list. The same device key must also appear in a record before the entry on the list. Include records that wait, were refused or lost the ID check. Turn away records giving a different device key. Earlier entries may then stay out with a warning until the device returns. A `device` record itself needs only the person’s signature under the key ID it names, whoever is in `by`. The first entry can therefore stand alone.
3. **The role** comes from the writer’s records before the entry on the list. Of these, take the ones under the newest of the person’s keys that signed any of them, then the highest `number`, then the last on the list. That role must allow the entry, and at least one preceding record of the writer must name the same person’s key ID as the entry. For a `device` record check only that no earlier device record or higher `form` on the list names a newer person’s key. Ignore waiting and refused records here. A record that cannot be right can take a role away but never grant one. An unreadable role is unknown. Without a readable `device` or `number` the role stays as it was.
4. **What fails point 3 waits.** Home asks. Until a `yes`, or after a `no`, treat it as absent except in points 1 and 2. Even its `number` has no effect. A removal cannot settle the question. For an unknown role or `version`, say [something is missing](#4-what-a-reader-must-know) instead of asking. Entries still to send follow the list.
5. **For a higher `form`** check only the book key ID, the person’s key ID against the ring and the entry ID against preceding copies. The entry could end a role or answer a question. Keep its notice even after a removal. Use the readable records for now. Behind it, keep anything that fails point 3 under the same notice, without asking, unless already answered. Treat a writer without a preceding record there as another higher `form`.
6. **Every app can lock out a phone.** If any copy has a higher `form` or records signed by the person give one device different keys, the maker writes only its own record with its own key, even after a `skip` or a `no`. Otherwise renew only roles in force under the outgoing key. Each other device that stays without a new record writes its own when it gets the new keys, before writing anything else. An assistant without a new role has to be connected again.
7. **`skip` ends a notice that only an update would end.** Home offers it only once the person has a newer key than the entry names and warns that balances may differ until the update. Where that notice would show, the entry then waits without a notice or question until a later `yes`. Other apps ignore the `skip`.

### After a lock-out

1. **Only a person’s device may give `wait`, `yes`, `no` or `skip`.** An assistant never may. The answer must itself be allowed. It covers only earlier places on the list, whatever the clocks say. Its person’s key must be at least as new as the entry’s, and strictly newer for a `skip` or an answer about a `device` record or a higher `form`.
2. **`wait` puts a copy on hold** as in [point 4](#who-may-write), even if the role allows it. With a newer key, Home asks even about a copy the app cannot judge, in place of its notice. For each ID it applies only to the last preceding copy a [replacement keeps](#6-the-lock). A later copy cannot put an earlier purchase or answer on hold.
3. **`yes` overrides only the [role check](#who-may-write).** A `no` excludes the entry and ends the question. Show copies of each ID together. The answer covers all eligible copies of the chosen IDs. Only the first copy to pass the signature and ID checks can count. Split long lists across answers to fit the text limit.
4. **Of several `wait`, `yes` and `no`,** the newest person’s key wins, then the last in the [order](#2-what-every-entry-holds). Compare `skip` and `yes` the same way. A `skip` never settles a `wait`. Removing any of the four or a device record only ends a notice about a mistake in it.
5. **Decide who may write from the newest key down.** For each key take device records first, then these answers from the last place on the list to the first, then the rest. Only then decide what the app can ask about.

### The settings of Argon2id

Version 1.3, one lane, as libsodium has it, a random salt of 16 bytes and a result of 32, as in RFC 9106.

|                           | Memory  | Passes | Where the number comes from                                                                                                                                                                                                                                                            |
| ------------------------- | ------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **New accounts**          | 256 MiB | 3      | `MODERATE` in [libsodium](https://doc.libsodium.org/password_hashing/default_phf)                                                                                                                                                                                                      |
| **Floor**                 | 64 MiB  | 3      | The second of two recommended settings in [RFC 9106, section 4](https://www.rfc-editor.org/rfc/rfc9106.html#section-4). That one has four lanes, which changes the speed and not the work                                                                                              |
| **Ceiling**               | 1 GiB   | 10     | Our own, so that a server cannot freeze a device. libsodium’s highest, `SENSITIVE`, is 1 GiB with 4                                                                                                                                                                                    |
| For comparison: OWASP     | 19 MiB  | 2      | The [least that it recommends](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), written for servers that store passwords                                                                                                                             |
| For comparison: Bitwarden | 32 MiB  | 6      | [New accounts](https://bitwarden.com/help/bitwarden-security-white-paper.md) since November 2026. Above 64 MiB it [warns](https://bitwarden.com/help/kdf-algorithms/) whenever it fills in a password on an iPhone. Itabi has nothing like that, and works out the key only in the app |

The server hands out salt and settings before sign-in, so it could hand out weak ones. That was one of the attacks in the [study from 2026](https://www.usenix.org/system/files/conference/usenixsecurity26/sec26_prepub_scarlata.pdf). The app therefore refuses anything outside floor and ceiling, and anything weaker than it last used for this person. Weaker means less memory or fewer passes, either one: after 256 MiB with 3 passes, 128 MiB with 6 is refused. The app never writes such settings for an account either. How long this takes on a real iPhone is measured in #31, and the start can still change then.

## 7. What comes later

None of this is built now. Each line shows that the form can hold what `docs/architecture.md` fixes, and what an app from phase 0 does with it. Their own decision records settle the rules. The frame from section 2 is left out here.

**Money still to come** is a kind of its own in the core, and so is a change to it, from one payment on or for one only. `from` is the number of the payment, and `day` the day that this one is meant for, here the fourth of the bill above it. An old app says that something is missing.

```text
{"body":{"account":"c39f6b4d5d290908e42755f9ba4902f7","amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":169900},"aside":"due","day":"2027-02-05","every":{"months":1},"name":"Internet"},"kind":"plan","must":["plan"]}
{"body":{"day":"2027-05-05","from":4,"of":"0f0e0d0c0b0a09080706050403020100","only":false,"set":{"amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":179900}}},"kind":"plan-change","must":["plan-change"]}
```

**One payment for two bills** is an ordinary expense or transfer with a part `settles`. Each line in it names the item, its number in the row and, for a part of a bill, an ID for that part. It holds an amount or, without one, settles the rest.

- **Two lines are the same** if item, number and `part` are. Whoever pays only some of a bill gives that part a new ID. So two equal payments for one bill both count, while the same one entered twice counts once.
- **If one entry covers X and Y, and another only X,** the lines show that X is there twice, and Y is settled by the first one alone. Whichever comes first, neither hides Y. What then counts is for the decision record of bills to say, and where only a person can know, the app asks.
- **A removal** lists the entry, and the doubles of it that its writer had seen. One that it had not seen counts again.

```text
{"body":{"account":"c39f6b4d5d290908e42755f9ba4902f7","amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":250000},"day":"2027-02-05","settles":[{"number":1,"of":"0f0e0d0c0b0a09080706050403020100"},{"amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":80100},"number":2,"of":"1f1e1d1c1b1a19181716151413121110","part":"6f6e6d6c6b6a69686766656463626160"}]},"kind":"expense","must":["expense.settles"]}
```

**A budget period** names the payday that started it. An old app has no budgets, so nothing is missing there.

```text
{"body":{"by":"2f2e2d2c2b2a29282726252423222120","day":"2027-01-28"},"kind":"period"}
```

**Dropping a feature** takes one entry, and an app from phase 0 already [obeys it](#3-the-kinds-of-phase-0). The records of that feature stop counting, on every device. Removing this entry brings everything back as it was. Switching the feature on again later starts afresh.

```text
{"body":{"features":["budgets","categories"],"on":false},"kind":"switch"}
```

**An entry by an assistant** is an ordinary one. `by` is the assistant, which has a `device` record with its role like any device. `request` holds the number of its request and that of the role record it was written under.

```text
{"body":{"account":"c39f6b4d5d290908e42755f9ba4902f7","amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":8500},"day":"2027-01-12","name":"Bakery"},"kind":"expense","must":["entry.request"],"request":{"id":"3f3e3d3c3b3a39383736353433323130","role":2}}
```

**An amount that is not final** gets a correction with the real one, which names the entry that had set the estimate. **What was charged** in another currency stands beside what left the account, so no sum depends on it. **A credit card** is one more type of account.

```text
{"body":{"of":"4f4e4d4c4b4a49484746454443424140","set":{"final":{"amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":61132},"for":"4f4e4d4c4b4a49484746454443424140"}},"was":{}},"kind":"correct","must":["expense.final"]}
{"body":{"account":"c39f6b4d5d290908e42755f9ba4902f7","amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":60260},"charged":{"currency":"5f5e5d5c5b5a59585756555453525150","minor":999},"day":"2027-01-12","rate":{"day":"2027-01-12","source":"typed","value":"60.32"}},"kind":"expense"}
{"body":{"balance":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":0},"name":"Everyday card","type":"credit"},"kind":"account","must":["account.type=credit"]}
```

## 8. Ten made-up entries

They come from one made-up phone, which went online twice: after the first five entries, and after the last. The day is a Monday, and the days and amounts are invented.

```text
book       ee83ddd14b1f82ef6d91845770bd2c20
device     5ec9cacd2fc9339b389fc943ee386fb7
series     fea7cada264c3f9563ea9e2457b8b90b
book key   2e6184ab5d9d6eb7fdfbe4a210af053e
person key 7615623f70eb3bc3beba002684ba7794
phone      15b94c7f44926bf54336f52408febbe3f7accfe0ad15643d4c665a7c0ae9a295
person     d4aef2a4f0b9f676453c7e3474fd2259d25a9af1a3e2f55732bf7a08d1b154de
```

The last two are public keys. Nothing here is a real secret: every ID is the BLAKE2b, 16 bytes long, of a text such as `made up: book`, and every key and seed the same with 32 bytes. The texts end in `book`, `the phone`, `series`, `book key ID`, `person key ID`, `book key`, `phone` and `person` for the two seeds, and `device`, `peso`, `cash`, `wallet`, `cakes`, `snack`, `move`, `count`, `fixed`, `gone` for the entries.

Each block holds the ID, the running number, the signature of the text, the place up to which the phone had read with its signature for the note, the fingerprint of the list from this entry on, and the text itself.

### 1. The first device

A new book starts with the phone that made it. Signed with the person’s key, all others with the phone’s.

```text
id     4c43fd13ceae797efd6400bd1589401a
number 1
signed bf21ad79838ad2adfe36f12df2afeeb5889b7545e54dccbb56eb6ce857cb120a4814bf00bc7d283afec19c033963765fe3f383a6e473a4a798bc797e66f2040a
read   0
note   79cfabb3110161dc36b7fce4d2e53949ececa26dc9431bfa367afb7dfa04baa98aa37a5624d719458ac971c3b597c845396685a73ab146fe473017b263dfe90b
print  10c5eb27667b0a27238904d77cecc65c7a56ff8a47264145d75241ba15e3ba30
{"body":{"device":"5ec9cacd2fc9339b389fc943ee386fb7","key":"15b94c7f44926bf54336f52408febbe3f7accfe0ad15643d4c665a7c0ae9a295","name":"Blue phone","number":1,"role":"owner","version":1},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"device","written":{"at":1799582400000,"clock":1799582400000,"number":1,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 2. The peso

The same millisecond as the entry before, so `tick` is 1.

```text
id     7510d3bac51d50ee25b66e6fcb73f85a
number 2
signed ae2be28488b0187d93c9b7565c69cc322bac080bc8af78b7ce2d24adaf36abfd2cc573742159508c65335c341a2455d06b5de3a96631b148d2acb1a76dc31b0a
read   0
note   918f1e184cfbaa4af67dd3b49cc09fdef821e9c08fd8bb3858c3fe6d795cb337505c9db2b1a0ed84d9fca119772bff1b1289c960c3d60a4b9725b74fef297309
print  82a2f0769504d602c7194a2325eb86302ce8a0bc1c48428afe42af7106a9b6fe
{"body":{"code":"PHP","decimals":2,"symbol":"₱"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"currency","written":{"at":1799582400000,"clock":1799582400000,"number":2,"offset":480,"tick":1,"zone":"Asia/Manila"}}
```

### 3. Cash, with ₱3,250.00 in it

```text
id     1b2055ad486d6ce4fab12e521a11e950
number 3
signed 1be765e074e914a7f10587d26a5ead55c667b537c916394e58ef37eded5f0bef99277e504735e770566dd45aded62e3989516333dfcbc283cedaa2d8b656ec06
read   0
note   e68a021c17fb0fba8ddc36bbcb4f00d0a2fb988870c2beaab1ff8eab92834f123b92c10d84765be9502961535289505707a13fe0867a4f51f53a40f8cd7f0308
print  763a644f97a36c4baa790d9c3f15fe9a6b6ac1a3cfffa902759c29ed37671fd1
{"body":{"balance":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":325000},"name":"Cash","type":"hand"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"account","written":{"at":1799582520000,"clock":1799582520000,"number":3,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 4. An e-wallet, with ₱4,180.00 in it

```text
id     c39f6b4d5d290908e42755f9ba4902f7
number 4
signed 76e569b7828c9501832eba45ecf0764f56cce6653a9ae64711dd43c0daee7ee5d6b2c483ad6c7f87ef185291c3f4e0c97d00ad2b1507acabb220f1e4c156700c
read   0
note   deed7da4e53812f91d423cedf211b913fc44e44e3ae98df5a917f642fcecfe9f132812b2b12e0cbde701dc7736594d0be44eca567c9b5b9a3a5e8269143c790f
print  3fb776a057c5678f2028a4fd0bbc93ccda275a2a434bc299131025879c173b91
{"body":{"balance":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":418000},"name":"E-wallet","type":"debit"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"account","written":{"at":1799582580000,"clock":1799582580000,"number":4,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 5. A category

```text
id     3360647cc5470751dad5f403cca5d617
number 5
signed 84f5b8a82e0645a2421b34da431a583a8b090b7c79a82d1d7054b825f4bdada65b87bbaab11608583997c57fb555e95083483a15ed9a6852087c5d4048a0220b
read   0
note   85a3273b6031e999a407e43b090e7d96f6c95ebba00222cf004e4a42787b78733c38592034b5de360f5d7218b4455f05d7da3a0f2491bf2511727bd154031e0f
print  1c85515c0e8d9da00309ef5fee62fa9b73728d154dc07f8c9d477b48a45eed5c
{"body":{"colour":"orange","for":"spending","icon":{"emoji":"🍰"},"name":"Cakes"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"categories/category","written":{"at":1799582640000,"clock":1799582640000,"number":5,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 6. ₱265.00 spent in cash

The next day. Quotes, accents and a new line, each in the one way that RFC 8785 gives them.

```text
id     cb12813d0b9986132466692f5876be97
number 6
signed f23a538b7196c2af6ebbddb32cbdbf7699be2acecb14e38da8282c72ee26c6b76b0d04849fd345c696c0fabdc215c03b8695c87739cce3fb7272969bf0529c04
read   5
note   e810c8854e370519d9b0631c746988ba24d1349162ecc010c24f64502d8eeb7a38a9c07128d98d40de5002c0e63d2ea53ee05faa5e9c4d07b63c07de58cf9b03
print  12b59fbe1706395f09ccac5ee1d107a206a76a77ff364feb33dd47a98a6e1b7d
{"body":{"account":"1b2055ad486d6ce4fab12e521a11e950","amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":26500},"category":"3360647cc5470751dad5f403cca5d617","day":"2027-01-11","name":"Piñata \"Café\"","note":"Two slices\nfor the team"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"expense","written":{"at":1799642100000,"clock":1799642100000,"number":6,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 7. ₱1,000.00 from the e-wallet to cash, with a fee of ₱15.00

```text
id     dd054187c74b3441cd21e4aee1a2a2b6
number 7
signed 6faf5e3d3c215b71af511e057b7abfac263fa507e6ee9b0e21e6dc232bd8989a64bb267e8395dadbc60563480a4ee07b3bbeaa4a69f7d34e9ce3f66ca3278509
read   5
note   6b8fe9d92b9cb7b780a5f6c0502ae4461231315929df8fff2a04b57d55ec6d2681d00b4eeff4139d69925e2be9c214747c71f21028d5b342fcdc63e7d85ba50b
print  c425d4e9b81dd5f7032809a17595381b9277f4efa3fe36afc7c703e5deeedfa0
{"body":{"amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":100000},"day":"2027-01-11","fee":{"amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":1500}},"from":"c39f6b4d5d290908e42755f9ba4902f7","to":"1b2055ad486d6ce4fab12e521a11e950"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"transfer","written":{"at":1799646600000,"clock":1799646600000,"number":7,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 8. Cash is counted: ₱3,900.00

The app had ₱3,985.00, so ₱85.00 is unexplained. Both entries of that day were already in the balance, and `knew` lists them.

```text
id     66899f4bb763c48c855da92b4e2e847c
number 8
signed 1c1d424b472296839aecc6319fc0bafce14c1b880de2182374c701cada1461264a7b29fe44c4e0005e3d54e5391e2be2a34d13fe4f424010ae9acdbf4b2f930f
read   5
note   4b13ffd222942c3f0b2edb180208230119de4d51936682ad5539e4e2061798b25e2c99948067d238ea06abb6191d06799c3533140138e294923a79eeb75c9a0a
print  ee0dc97475aaffd964cd091d3c35efd96cea163b8a3b21a8886e31b7c539e013
{"body":{"account":"1b2055ad486d6ce4fab12e521a11e950","amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":390000},"before":"1b2055ad486d6ce4fab12e521a11e950","gap":"everyday","knew":["cb12813d0b9986132466692f5876be97","dd054187c74b3441cd21e4aee1a2a2b6"]},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"count","written":{"at":1799658000000,"clock":1799658000000,"number":8,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 9. It was ₱256.00, not ₱265.00

The phone’s clock had run two minutes fast, and was right again. So `clock` is one minute before the count, and `at` with `tick` still comes after it. Cash stays at ₱3,900.00, and ₱94.00 is unexplained.

```text
id     c231d90cf3c6a06430e2825e00156e67
number 9
signed ddfa785d9c33abac1493f60fecd1821112ab0e0d1c11c86d00bb6167edda9c4ff7ceb7d332c6d6f6f75a9bde2bbc72b45a9bde60bb160df9f8a2bb4655459e0e
read   5
note   172bdf155c31f5227fbd9487c4cd3ea96d8263074b2bf124103f646b6f78b89b2cfdcb7b732dd166f0f65986af4dc84b86c1d3cde8e46b29491d486d9d9d0d01
print  9f14188ed7ac4e78685150530299d453af45356ee9a8caad61b38a6570e5a542
{"body":{"of":"cb12813d0b9986132466692f5876be97","set":{"amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":25600}},"was":{"amount":"cb12813d0b9986132466692f5876be97"}},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"correct","written":{"at":1799658000000,"clock":1799657940000,"number":9,"offset":480,"tick":1,"zone":"Asia/Manila"}}
```

### 10. The expense is removed

`saw` lists the expense, and `fixes` its correction. Cash stays at ₱3,900.00, and ₱350.00 is unexplained. The e-wallet holds ₱3,165.00.

```text
id     8b146bbf1d0e3833f8a865b1fc6d42f6
number 10
signed bb2dcc9e03603a0f3883a27c86ca0d9d8557fc206522eb1a56c07ea848fc3b9444ab11827f8a1b830c4de2f1f58ba271ec164cfee73ebe915e592d5147528f03
read   5
note   78070ea4c272cd2d4b2f040a53d3d414ec7df78c4ce06d6a197b8d20ab487fa9bb22dac6274ce1fd42064ab25ffa916026b54c76e8bbc48a1a4106cfc6c2f307
print  cc2fd466878f8973e14f49c250261d47a1713f16fd060dde3997ccd2c951de38
{"body":{"fixes":["c231d90cf3c6a06430e2825e00156e67"],"of":"cb12813d0b9986132466692f5876be97","saw":["cb12813d0b9986132466692f5876be97"]},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"remove","written":{"at":1799658300000,"clock":1799658300000,"number":10,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### The sixth, as the server gets it

The nonce is made up like the rest, from `nonce` with 24 bytes. The locked bytes are 512 and a check of 16. Here stands their BLAKE2b-256.

```text
itabi lock 1 ee83ddd14b1f82ef6d91845770bd2c20 cb12813d0b9986132466692f5876be97 5ec9cacd2fc9339b389fc943ee386fb7 fea7cada264c3f9563ea9e2457b8b90b 6 2e6184ab5d9d6eb7fdfbe4a210af053e
itabi seen 1 ee83ddd14b1f82ef6d91845770bd2c20 cb12813d0b9986132466692f5876be97 5ec9cacd2fc9339b389fc943ee386fb7 fea7cada264c3f9563ea9e2457b8b90b 6 2e6184ab5d9d6eb7fdfbe4a210af053e 5ec9cacd2fc9339b389fc943ee386fb7 5 1c85515c0e8d9da00309ef5fee62fa9b73728d154dc07f8c9d477b48a45eed5c
nonce  9d57e7a43eb1e6345b3bce36ef499e050fa4a9d6a9c04058
length 528
locked ccc2653f0e420e1d2dc988671dd6c1dad945f1001e58bc32111d4f2cb5edce24
```

### The keys, from the password and from the paper

Worked out with the floor of 64 MiB and 3 passes. The texts are `someone` for the ID of the person, `salt`, `recovery` for 16 bytes, of which the first 15 count, `user key`, and `nonce 1` to `nonce 3` for the three locks. With what stands here, a second device gets from either of the two to the sixth entry, and can check who wrote it.

```text
person   cdef9d12310adfba89cdb196942a72d5
password Made up: Piñata Café
salt     fe89bab5e92eb48754376f990c550b17
sign in  45646f51acf7aece2bdfdc1bb27732c6e46dbed21274f3aaf9c38f6d924f3f3e
lock     461cf2184f9a7fd080f074c5af0b2f63f01e363bcc1c8fada317c631757c94b0
user key ba971b08d62c161b8b413b731590e266b6dd1f0d23ff5b9be565512e5fa043c0956e08a96b90811e6842ef7a60ca371f5fcc4bb199cea04df10a3379738b5c3533912bfba8511c58

on paper BJK1 SZBA AW89 PHCK PAGV XKWT
sign in  d03f4c858db679441eda45c9c254a8b25e6cf0599ebb52c938b614190d92b01e
lock     b48be2178670300efd81c1fac905ee9bbdef7a47146176b4c8969d2dead8a490
user key 36a4f9f3f8fd0847b9105edfd8054ea25f2c1b7ec0c70053df6d60a6eb20dfaee14772525157f038f1c86a9bf16a95dd883d31d563141f4c5bc6c6f02fb04909ab04b9253b379d10

ring     {"books":[{"id":"ee83ddd14b1f82ef6d91845770bd2c20","keys":[{"id":"2e6184ab5d9d6eb7fdfbe4a210af053e","key":"b57978b72e6cb296469c0c7f0a98140c71922ac49a157cad4ef1c3cd3fc493ca"}]}],"form":1,"number":1,"person":{"id":"cdef9d12310adfba89cdb196942a72d5","keys":[{"id":"7615623f70eb3bc3beba002684ba7794","public":"d4aef2a4f0b9f676453c7e3474fd2259d25a9af1a3e2f55732bf7a08d1b154de","seed":"6d1163c7741bb8a85352e4dcfeec301004365c22dd615e67ea22926c43eb374a"}]}}
length   552
locked   1f221c6cbf63e3db06871cc421ca1bd5f410b5d67aef9d324e12b7d1e594d085
```

## Not settled here

- **Restoring a phone or server from an old copy.** #23 decides in a record of its own how to bring the lists and key rings together and what must wait. It may still add something to an entry. No real entry is logged until the owner approves that record (#47).
- **How entries travel** between app and server, and how the server stores them: #17 and #22.
- **The check code in Settings,** how the last fingerprint becomes a short code: #27. It can change at any time.
- **How short a password may be,** and what the server does with an address it does not know: #18.
- **Where a browser keeps its signing key:** #34.
- **Totals that mix currencies:** what is converted by itself, when it is rounded, and what then has to fit. Nothing in phase 0 adds up several currencies. The record that brings exchange rates into totals decides.
- **The balance on a day before the last count:** the reports decide.
