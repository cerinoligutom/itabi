# 0001 The form of an entry and its lock: one signed JSON text, locked with the book’s key

- **Date:** 2027-01-01
- **Issue:** #10
- **Status:** proposed

The decision and its reasons take about five minutes to read. Its costs and what else was looked at follow. Everything from [1. The text](#1-the-text) on is for whoever builds it: every field, the lock, what comes later, and ten made-up entries.

## What changes

1. **An entry is one short JSON text that says what a person did.** It is written in one fixed way, [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785.html), so one entry always has the same bytes. That text is what gets signed, stored and locked again after new keys, never what an app made of it.
2. **Each entry names its form, its kind, its writer, and when it was written.** That moment has two times. One is what the device’s clock said. The other puts all entries in order, and is always later than anything the writer had seen.
3. **Thirteen kinds are enough for phase 0.** They are a currency, an account, a category, an expense, an income, a transfer, a count, a correction, a removal, something put back, an answer, a device with its role, and a feature switched on or off.
4. **An entry names what its writer knew, wherever a sum depends on it.** A removal lists what it takes out. A count lists the purchases that were already in it. A purchase lists the ones that look the same. So the sums need nothing but the entries, in whatever order they arrive.
5. **Each device numbers what it writes, inside the signed text.** A phone that was put back from an old copy uses a number twice. So every device sees that its memory has a gap, and asks instead of trusting the order.
6. **An entry lists the parts that a reader must know.** An app that does not know one of them keeps the entry, leaves it out of its sums, and says so. Everything else that it does not know does no harm.
7. **Amounts, texts and days have limits.** An entry beyond one is kept and never counts, and the app says so beside each balance that it touches. So no balance is silently wrong. Removing such an entry ends the notice, and that works for a wrong correction too.
8. **The writer’s device signs the text, and then the book’s key locks text and signature together.** The signature covers the text, the entry’s ID, its book, and the number of the person’s key that gave the device its role. Beside the lock stand a label that is tied to it, and a signed note of what the sender had seen.
9. **After a lock-out, what may come from the lost phone waits for a yes.** So does what an assistant adds after its permission has ended. The first device that notices writes that down as an entry. So it holds on every device, a new one included, and neither of the two can answer. Every app can lock out a phone, also one that is too old to read every entry.
10. **The password goes through Argon2id with 256 MiB and 3 passes.** The app refuses anything below 64 MiB and 3 passes, whatever a server says.
11. **An entry is filled up to a multiple of 512 bytes before it is locked.** All ten entries below end up at the same length.

The owner decided seven of these points, which the documents had left open, [on the issue](https://github.com/cerinoligutom/itabi/issues/10#issuecomment-8275081385): the two times, the first balance, the fee, the type, the currency, the settings of Argon2id and the limits.

Some of this goes further than `docs/architecture.md` and `docs/sync-rules.md` did. Both change in this pull request: the two times, the number inside the text, which key a signature belongs to, the form of the lock in the label, the notes on a new list, the size of the padding, how the decision after a lock-out is kept, and what happens when a restored phone uses a running number twice. It now goes on in a new series, and stays the same device.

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
| Signature, lock and padding                  | 20,000 transactions with a correction each take 21 MB, of which 2.6 are padding. Checking their signatures took 1.6 seconds in WebAssembly on a Mac                                | The lock can change, by locking everything again. The signed text and its line cannot                                                               |
| 256 MiB and 3 passes                         | About a third of a second per sign-in, in WebAssembly on a Mac. Not measured on a phone yet, that is #31                                                                           | Only upwards for an account that exists, because the app refuses anything weaker than it last used. New accounts can start lower, down to the floor |
| A lock-out                                   | With a higher form, conflicting keys or no list since a reported lock-out, the maker writes only its own record. Others that stay write theirs when they get the new keys          | No                                                                                                                                                  |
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
| A time or a [snowflake ID](https://en.wikipedia.org/wiki/Snowflake_ID) in the place of the plain count | 2010          | Both always go up too, and would tell which of two entries is later. Every entry has that already, in `at` and `tick`. But both skip values all the time, so nobody can tell an ordinary gap from one where a phone lost its memory. And a phone that was put back goes on with a new time, so nothing comes twice. The machine number in a snowflake ID comes back with the copy. In 40,000 made-up histories of one phone, 338 balances were silently wrong with either of them, and none with the count. Naming the entry before would show it as well, for about 40 bytes instead of 11 |
| Two entries for a transfer, or for its fee                                                             |               | Half of it can get lost or removed. Without one entry for both sides, 217 of 1,000 histories went wrong                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| The signature outside the lock                                                                         |               | The server could check a signature without reading. But it does not need to, and it could then test guesses                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| AES-256-GCM                                                                                            | 2007          | Its nonce is too short to be picked at random for good, and it is slow on devices without support for it. XChaCha20-Poly1305 has [no such limit](https://doc.libsodium.org/secret-key_cryptography/aead)                                                                                                                                                                                                                                                                                                                                                                                    |
| [AEGIS-256](https://www.rfc-editor.org/rfc/rfc10032)                                                   | 2013          | libsodium [recommends it](https://doc.libsodium.org/secret-key_cryptography/aead) on processors that speed up AES, and XChaCha20-Poly1305 on all others. Every iPhone has such a processor, but the library on the phone does not offer AEGIS. The label names the form of the lock, so a switch stays open                                                                                                                                                                                                                                                                                 |
| PBKDF2, scrypt                                                                                         | 2000, 2009    | OWASP names scrypt for where Argon2id is missing, and PBKDF2 for where a US standard demands it. PBKDF2 needs hardly any memory, so graphics cards guess fast                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Argon2id with 64 MiB or 1 GiB at the start                                                             | 2015          | 64 MiB is the floor, and four times cheaper to guess. 1 GiB can fail on an older phone, and nobody has measured one yet                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| The email address as part of the salt                                                                  |               | It would only help against a server that hands the same salt to many people. Changing the address would then need the password                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| A lock that fits only one key (key commitment)                                                         |               | It matters where an attacker picks the text and several keys. An entry carries a signature as well, and the server can test guesses of a password with the sign-in key anyway                                                                                                                                                                                                                                                                                                                                                                                                               |
| No padding, 256 bytes, 1,024 bytes, or [Padmé](https://arxiv.org/abs/1806.03160)                       | 2019          | Without padding, every length shows. 256 saves nothing on an ordinary entry, and shows more of how long a note is. 1,024 hides short notes as well, but a browser fetches twice as much. Padmé is made for long files, and hides little on texts this short                                                                                                                                                                                                                                                                                                                                 |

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

1. **The order** goes by `at`, then by `tick`, then by the ID, the smaller one first. `at` is the clock and `tick` is 0, as long as that is later than everything the writer had seen. Otherwise `at` is the latest one it had seen, with one `tick` more than the last entry there. What waits or was refused plays no part in this, and neither does what the entry itself lets wait or refuses. If no later place is left, it takes the last one.
2. **The clock** decides what hour the app shows, and what came first between a purchase and a count.
3. **The distance to UTC** is written down, so that no device needs a table of time zones to read an old entry, or works it out from a newer table that says something else.
4. **The number** starts at 1, and is one higher than the highest that the device knows in its own name. A phone that was put back from an old copy uses some of them twice, and that is how others can tell. It has nothing to do with the running number in the label, which belongs to the sending.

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
| `correct`             | `of`, `set`: the new value of each part that changes, `was`: for each of them, the entry that had set it, as the writer saw it. A part that nothing had set is left out                                                                                                   | Never                     |
| `remove`              | `of`, `saw`: all that it takes out, [`fixes`]: the corrections of it that the writer had seen, [`stays`]: for a double, the one that stays                                                                                                                                | Never                     |
| `putback`             | `of`                                                                                                                                                                                                                                                                      | Never                     |
| `answer`              | `about`: the entries it is about, `says`: one of the words in rule 10, [`day`]: for `before` and `after`, the entry that had set the day                                                                                                                                  | Never                     |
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
6. **Whether a purchase is already in a count** is settled by the first of these that fits. The same goes for an income, and for each side of a transfer.
   - `knew` lists the entry that sets its day, that is the purchase itself, or the correction whose day holds: it is in. A count lists what was in the balance on screen and was written in the last three days. A day that is corrected later is judged anew.
   - Its day began at least 20 minutes after the count: it is not in.
   - Its day was over at least 20 minutes before the count, or the purchase was written down at least 20 minutes before it: it is in. Two clocks can differ by that much. On one and the same phone the 20 minutes fall away in this point, and the order says which of the two was written first.
   - An `answer` says so. It holds only while the day is set by the entry that it names.
   - Nothing does. The app asks, and the purchase is not in until someone answers.

   All of this goes by the clock. “Written down” is always the purchase itself, however late it was corrected. A day lasts from its first start to its last end, by the `offset` of the entry that sets it and by that of the count. If that entry was written in the first 20 minutes of the day that it sets, by its own clock and `offset`, the day starts one day sooner.

   **One and the same phone** means that the purchase and the count have the same device in their labels, with no break between them: each `number` of that device from the one to the other has arrived exactly once, and each is later in the order than the one before. After a break, as when a phone was put back from an old copy, they are judged like entries of two devices. Every entry with a place in the order takes part in this, also one that cannot be right, but [none that waits or was refused](#who-may-write).

7. **Two entries look the same** if both are there, both are expenses, incomes or transfers, and their kind is one. Each has up to two values for `amount` and for `day`: what was first typed, and what holds now. One `amount` of the first has to equal one of the second, and one `day` of the first has to be at most one away from one of the second. A fee plays no part. That raises a question, unless one of them lists the other in `alike`. The answer is `two`, or a removal that names the one that stays.
8. **What was removed but is still in use:** an account stays in sight while an entry that is there has it in `account`, `from` or `to`, and a currency while an account in sight has it. Categories are put into each other one by one in the order, as each was added or its `parent` corrected. A step is skipped if it puts a category below itself or any on a sixth level, or under one with another `for`. Those that were taken out keep their place in this. A step to a name that leads nowhere goes to the top. What sits in a category that was taken out counts in the nearest one above that is there, or else in none. An entry in one with the wrong `for` counts in none.
9. **The main currency** is set by a correction whose `of` is the book’s ID, with the part `main`. Until there is one, or with `null`, it is the first currency that is there. Other settings of the whole book can follow the same way.
10. **An answer** holds only if `about` lists exactly what stands here, and no other ID. Otherwise it settles nothing. Of several that hold, the last one that is there decides. If it is removed, the one before it does again, or the question is back.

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
2. **What is unknown and not in `must` does no harm.** An unknown kind is kept in silence. An unknown part, at any depth, or an unknown word such as the name of a colour, is passed over, and the rest of the entry counts, even if that part is needed. An unknown role, or an unknown `version` of one, is the exception: it allows nothing. What that device writes under it is kept, and the app says that something is missing, as in point 1. It asks for an update while it says so, or while the newest record of a device has such a role and no record names a higher number of the person’s key. So whoever adds a limit for a device raises the `version`.
3. **`must` names what would change a sum or a question** if it were overlooked. Whoever adds a part decides that in its decision record, with an example.
4. **`form` goes up** only when section 2 changes, or a part gets another meaning. An app keeps an entry with a higher number and looks at nothing else in it. It says that something is missing and asks for an update. A removal does not end that, only the update or [a `skip`](#who-may-write). It reads every lower one for good.
5. **A name never gets a second meaning,** not even after its feature is gone.

## 5. What cannot be right

Such an entry is kept and never counts, and [the app says so](#what-the-app-says-about-it). Every device has to decide that alike, so this list is part of the form. So is the order in which an app checks: whether the text is JSON within the limits of size, whether its `form` is a higher whole number, the rest of the first line below, what every entry holds, `must`, the kind, and then everything else. What stops it first decides, and the rest is not looked at.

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
| A name of an entry     | Of itself, or of one that has arrived and is later in the order, but not in a `wait`, `yes`, `no` or `skip`. Whether that one counts plays no part                                                                                      |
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

| Line                                                                                      | What it is for                                                                                |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `itabi entry 1 <book> <id> <person key>`, a new line, then the text                       | Signed by the writer, with Ed25519                                                            |
| `itabi device 1 <book> <id> <person key>`, a new line, then the text                      | The same for the kind `device`, signed with the person’s key instead                          |
| `itabi lock 1 <book> <id> <device> <series> <number> <book key>`                          | The label. It is tied to the lock as additional data                                          |
| `itabi list 1 <before> <book> <id> <device> <series> <number>`                            | Its BLAKE2b-256 is the fingerprint of the list up to here                                     |
| `itabi seen 1 <book> <id> <device> <series> <number> <book key> <sender> <place> <print>` | The note, signed by the sender: who sends, up to where it had read, and the fingerprint there |
| `itabi user-key 1 <person> password` or `… recovery`                                      | Tied to the two locks on the user key                                                         |
| `itabi ring 1 <person> <number>`                                                          | Tied to the lock on the key ring                                                              |

`<person>` is a random ID like every other, made at sign-up. `<person key>` and `<book key>` are the numbers of those keys. `<before>` is the fingerprint one place earlier, and 64 zeros before the first. The 1 is the form of each line. That of the lock also stands beside each entry, so that a better lock can come in later.

**To lock an entry:** the signature, 64 bytes, is followed by the number of the person’s key, a new line, and the text. Then comes one byte `0x80`, and zeros up to the next multiple of 512 bytes. All of it is locked with XChaCha20-Poly1305 under the book’s key, with 24 new random bytes as nonce, each time anew. The limit of 65,536 bytes is that of the text alone, so up to 66,048 are locked, and up to 66,064 come out. **To open one:** all of that backwards.

1. **What the server sees** is the form of the lock, the label, the nonce, the locked bytes, the note and the time of arrival.
2. **`device`** is the one that wrote the entry. **`series`** is a random ID for a row of running numbers that starts at 1, and belongs to the device that sends. It starts a new one when the server says that a number is already used by another entry or that its list went back, or when the list holds an entry in its own name that it does not know. It then reads the list to its end. What the list still lacks goes out in the new series, in its old order: entries that wait, and those of other devices too. Those on the list keep their labels. Text and signature never change by this, and the device keeps its key and its role. On an ordinary send the server takes an ID only once.
3. **The fingerprint leaves out** the number of the book’s key and the locked bytes. Both change when everything is locked again.
4. **The note is signed anew for each attempt to send,** by whoever sends. An assistant signs one only for its own entries. Without a note, or with one that does not fit the reader’s own list, the app says that the lists differ, and compares them.
5. **With a new key comes a new list.** Read and compare the old list to its end. If the list changes before the swap, compare again. Keep every copy in order, even one [turned away](#who-may-write) for its signature or ID. Leave out only copies that fail to open, have bad padding, name the wrong key for their list or name a person’s key missing from the ring before the change. The right device key may come later. An update may reject the first copy of an ID and accept the second.
   - Only while building the replacement does the server take one row per place, even for a repeated ID. Retrying a place adds nothing. If two copies use the same number in one series, give them distinct numbers in a fresh series. Lock each copy anew with its original text, signature and number of the person’s key.
   - The maker signs a new note for each place, with the preceding place and its fingerprint. A note holds only on the list whose key it names. Drop pages still on their way from the old list and ask again.
6. **The padding can change at any time,** because whoever opens an entry only looks for the last `0x80`. This is what [`sodium_pad`](https://doc.libsodium.org/padding) does. Nothing is compressed, since that would show in the length.

### The keys

| Key                    | Where it comes from                                                                                                                                                             | What it does                                                      | Where it is                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------ |
| From the password      | Argon2id gives 32 bytes, and [`crypto_kdf`](https://doc.libsodium.org/key_derivation) makes two keys of 32 bytes from them, with the context `itabipwd` and the numbers 1 and 2 | 1 signs in to the server. 2 locks the user key                    | Nowhere. It is worked out at sign-in                               |
| From the recovery key  | The same from the BLAKE2b-256 of its 15 random bytes, with the context `itabirec`                                                                                               | The same. It needs no Argon2id, because nobody can guess 120 bits | On paper                                                           |
| User key               | Random, 32 bytes                                                                                                                                                                | Locks the key ring                                                | At the server, locked twice. On a signed-in phone, in its keychain |
| Person’s signing key   | Random, numbered from 1                                                                                                                                                         | Signs the record of each device and its role                      | In the key ring, with the public halves of the older ones          |
| Book’s key             | Random, 32 bytes, numbered from 1                                                                                                                                               | Locks every entry of the book                                     | In the key ring, with the older ones                               |
| A device’s signing key | Random, made on the device                                                                                                                                                      | Signs what it writes and what it had seen                         | Only on the device. The public half stands in its record           |

1. **The password** is used as [RFC 8265](https://www.rfc-editor.org/rfc/rfc8265.html#section-4.2) has it: every kind of space (`Zs` in Unicode) becomes an ordinary one, letters with accents get one way of writing (NFC), and then it is UTF-8. So two keyboards give one key.
2. **The recovery key** is 24 characters on paper, in six groups of four. They come from `0123456789ABCDEFGHJKMNPQRSTVWXYZ`, [which has no look-alikes](https://www.crockford.com/base32.html). Each stands for five bits, the highest first, so 24 make 15 bytes. Whoever types them may use small letters, spaces and dashes. An `O` is read as `0`, an `I` or `L` as `1`.
3. **Each lock on the user key** is 24 new random bytes as nonce, followed by the 32 bytes, locked with XChaCha20-Poly1305 and nothing filled up. That makes 72 bytes.
4. **The key ring** is a text like that of an entry, filled up and locked the same way, with the nonce in front. `number` only goes up, and a device refuses a lower one than it has met. `seed` is the 32 bytes that libsodium makes a signing key from, and only the newest is kept. Numbers and IDs are in order. An app keeps a part that it does not know.

   ```text
   {"books":[{"id":"<book>","keys":[{"key":"<64 hex>","number":1},{"key":"<64 hex>","number":2}]}],"form":1,"number":5,"person":{"id":"<person>","keys":[{"number":1,"public":"<64 hex>"},{"number":2,"public":"<64 hex>","seed":"<64 hex>"}]}}
   ```

5. **A new password** gets a new salt and a new lock on the same user key. Nothing else changes.
6. **A lock-out** comes with a new password. It makes a new user key, a new signing key of the person, a new key for each book and a new recovery key. Normally it signs the current roles anew, with `none` for each device locked out. [Point 6](#who-may-write) says when devices write their own records instead. For its own entries still to send, a device signs the same texts again with the new number.
7. **Sharing a book later** locks its key once more, for the other person’s public key, with `crypto_box_seal`. That takes 80 bytes.

### Who may write

1. **Turned away** means that the app warns and treats that copy as absent while the check fails, except when finding keys in point 2, [making a list](#6-the-lock) or matching a [`wait`](#after-a-lock-out). Check again from the start whenever the records change or the app is updated. Turn a copy away if
   - it does not open, or is filled up wrongly,
   - its label names another key than the one of this list,
   - its text names another device in `by` than its label,
   - it names a number of the person’s key that the key ring does not have,
   - its signature does not fit, as point 2 says,
   - or, checked last, one with the same ID, which was not turned away, is before it on the list.

   A `by`, `device` or `key` that is no ID or no key proves nothing either way. Section 5 settles that.

2. **The signature** has to fit the key of the device, and a record with that key has to be before the entry on the list. That key stands in the record of the device with the highest number of the person’s key, and of several in the first on the list. Here, it plays no part whether that record waits, or is turned away for its ID alone. One with another key is turned away. A disputed key can therefore keep earlier entries out, with a warning, until the device returns. A `device` record is the exception: the person’s key with the number that it names signs it, whoever is in `by`, and it needs no record before it. So the first entry of a book can stand on its own.
3. **The role** comes from the records of the writer that are before the entry on the list. The newest is the one with the highest number of the person’s key, then the highest `number`, then the last on the list, and it has to allow the entry. And at least one of them has to name the same number of the person’s key as the entry does. A `device` record needs only this: no other before it on the list names a higher number of the person’s key, and no entry with a higher `form` there does. So a lost phone, which still has the old key, cannot bring in another device. Records that wait or were refused play no part in this. One that cannot be right gives its key in point 2, as far as the app can read it. Here it can take a role away, but never give one. Otherwise a `none` next to a name that is too long would be overlooked. A role that the app cannot read there is an unknown one, and without a readable `device` or `number` the role stays as it was.
4. **Whatever does not pass point 3 waits,** and Home asks. Without a `yes`, the app says nothing else about it, and everything in this record but points 1 and 2 treats it as if it had not arrived. That goes for its `number` too. With a `yes` it has arrived, and with a later `no` it has not. A removal does not end that question. If the newest record has a role or a `version` that the app does not know, the app cannot ask. Without a `yes` or a `no`, it then says that something is missing, as in [section 4](#4-what-a-reader-must-know). What a device has not sent yet is behind everything on the list.
5. **An entry with a higher `form`** is only held against the key of this list, the numbers in the key ring and the IDs before it. It may be the record of any device, even one that ends a role, or an answer, and no removal undoes those. So its notice stays until the update, or until a `skip` ends it. Meanwhile, the app goes on with the records that it can read, and says so with that notice. What point 3 stops behind it on the list may be right for an app that can read it. So nobody is asked, and without a `yes` or a `no` it is kept with the same notice. And an entry of a device without a record before it is not turned away for that, but taken for one with a higher `form` itself.
6. **Every app can lock out a phone.** The maker writes only its own record, with its own key, if any copy has a higher `form`, if records signed by the person give one device different keys, or if it lacks a list since a [reported lock-out](#after-a-lock-out). Check all copies, even after a `skip` or a `no`. Otherwise it might sign a false key anew. Even an app that can judge every record renews only roles in force under the outgoing number of the person’s key. Each device that stays without a new record writes its own when it gets the new keys, before writing anything else.
7. **With `skip`, the person ends a notice that only an update would end.** Home offers that once the entry names a lower number of the person’s key than the newest, and says that the numbers may be wrong until the update. The answer needs a higher one than the entry. In an app that would show the notice, the entry then only waits, without a notice and without a question, until a `yes` follows. Any other app passes over the `skip`. So nothing is lost that a newer app counts.

### After a lock-out

1. **A list that went back** is under an older key than the newest a device knows, or lacks what it had read before. Match copies one for one by ID, device, text, signature and number of the person’s key. Open a list under an older key only to compare. Nothing from it counts yet. Make new keys and a [new list](#6-the-lock) if the list is under an older key, the two lists give a device different keys in point 2 of [Who may write](#who-may-write), the lists differ on the copies of a repeated ID, or adding missing copies would change the order the device had read. Otherwise add just what the list lacks, in order.
   - When the server reports a restore, ask whether a phone was locked out since that backup. If the person says so and the device has no list from after that lock-out, make new keys and rebuild. Start with just the maker’s new record. The whole restored list then waits.
2. **When rebuilding from two lists,** start with the copies the device had read under the newest key, in order. Write the new records, starting with its own. Append the other copies in their order. These all wait, even on a restore under the same key. Otherwise a late record could give a device a false key and let a purchase through in its name.
3. **Every restore ends all assistants’ permissions.** Without a rebuild, look at each copy the device never met under the newest key, even one turned away. These wait:
   - each entry whose writer may not write it by the newest record the device knows, whatever number of the person’s key it names,
   - if that number is lower than the newest, each `device` record, each entry with a higher `form`, and each entry of a writer without a record that counts under the newest number.
4. **Write `wait` in the same step** as the list or the additions, after the writer’s new record if it needs one. For each ID it holds only the last copy before it on the list, counting all [copies a new list keeps](#6-the-lock). So a late copy cannot put an earlier purchase or answer on hold. Write the `wait` before adding another copy of that ID. Split long lists across answers to stay within the text limit.
5. **Home shows all that waits as one list with one question,** and answers with `yes` or `no`. Show the copies of each ID together. For each ID the person picks, the answer covers all copies that pass the next rule. Only the first to pass the signature and ID checks can count. Of several `wait`, `yes` and `no` about an entry, one with the highest number of the person’s key holds, and of these the last. A `yes` overrides only the [role check](#who-may-write). A `no` excludes the entry and ends the question. What a `wait` with a higher number names is asked about even if the app cannot read or judge it, and has no other notice.
6. **Nobody can answer from behind a lock-out.** An answer from a lost phone itself waits. And it holds only for an entry that names no higher number of the person’s key than the answer does. For a `device` record, or one with a higher `form` than the app knows, that number has to be lower. And the entry has to stand before it on the list, so that no phone can say `yes` in advance. Who may write is therefore settled from the highest number down, in each number first the `device` records, then these answers from the last on the list to the first, and then the rest. Only after that does an app know what it cannot ask about. Every device comes to the same result. No role of an assistant ever allows such an answer.
7. **These answers survive the next restore,** because a device that has them sends them again. A removal of one of them, or of a `device` record, undoes nothing, so that a lock-out stays. It only ends [what the app says](#what-the-app-says-about-it) about one that cannot be right.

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
book key   1
person key 1
phone      15b94c7f44926bf54336f52408febbe3f7accfe0ad15643d4c665a7c0ae9a295
person     d4aef2a4f0b9f676453c7e3474fd2259d25a9af1a3e2f55732bf7a08d1b154de
```

The last two are public keys. Nothing here is a real secret: every ID is the BLAKE2b, 16 bytes long, of a text such as `made up: book`, and every key and seed the same with 32 bytes. The texts end in `book`, `the phone`, `series`, `book key`, `phone` and `person` for the two seeds, and `device`, `peso`, `cash`, `wallet`, `cakes`, `snack`, `move`, `count`, `fixed`, `gone` for the entries.

Each block holds the ID, the running number, the signature of the text, the place up to which the phone had read with its signature for the note, the fingerprint of the list from this entry on, and the text itself.

### 1. The first device

A new book starts with the phone that made it. Signed with the person’s key, all others with the phone’s.

```text
id     4c43fd13ceae797efd6400bd1589401a
number 1
signed a579b75d1d017fcb7099b6973c0ad00331ed2903a6ceff71c1441c2a15b1353ba04921f6c39eeeb0a77d4bd9c2b681cfb601646ef8cb0a31c6c7eda9dae59708
read   0
note   d4b686b66c3d327d2b65f070f1d87672a073fc67833d184a3549a560b673f73ac21f72b4116bceac23c06d06da39619c537929e2202deb9a4cb49bf2548cad03
print  10c5eb27667b0a27238904d77cecc65c7a56ff8a47264145d75241ba15e3ba30
{"body":{"device":"5ec9cacd2fc9339b389fc943ee386fb7","key":"15b94c7f44926bf54336f52408febbe3f7accfe0ad15643d4c665a7c0ae9a295","name":"Blue phone","number":1,"role":"owner","version":1},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"device","written":{"at":1799582400000,"clock":1799582400000,"number":1,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 2. The peso

The same millisecond as the entry before, so `tick` is 1.

```text
id     7510d3bac51d50ee25b66e6fcb73f85a
number 2
signed b4cb9f753c6f4a9d9308e744bd9cf78199730c7a67c3d02a0148d9e8a967f059f5f5d6d32a6769302fd5c4bfc6c7a3af7f2cdbc24c3e896a85d7722b7b891a07
read   0
note   9cb51ae72b06edf80fa29c19b38251a8afdd77357f091c68fa2132647d11e5b29222a2b2763dc588100ce07bf8878067e9179479afe414f8675f68a9c8a1510e
print  82a2f0769504d602c7194a2325eb86302ce8a0bc1c48428afe42af7106a9b6fe
{"body":{"code":"PHP","decimals":2,"symbol":"₱"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"currency","written":{"at":1799582400000,"clock":1799582400000,"number":2,"offset":480,"tick":1,"zone":"Asia/Manila"}}
```

### 3. Cash, with ₱3,250.00 in it

```text
id     1b2055ad486d6ce4fab12e521a11e950
number 3
signed d1685302dabd0b5720d948203435fcfdb85a3f2d31507f55b9cbcde0bdfd7842617390f8fde2c76b98d254d9ca88e92a92189204e3e6ba3cfc9c6e481ffd6c0f
read   0
note   a3ee2dce5ba45b77114e1399d4404460eff007b0a49f486dadada7cab26ed190b7936145991457ef978b9cffc2abc340bdf06ff88be309f55ccc6f41d82d8f0e
print  763a644f97a36c4baa790d9c3f15fe9a6b6ac1a3cfffa902759c29ed37671fd1
{"body":{"balance":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":325000},"name":"Cash","type":"hand"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"account","written":{"at":1799582520000,"clock":1799582520000,"number":3,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 4. An e-wallet, with ₱4,180.00 in it

```text
id     c39f6b4d5d290908e42755f9ba4902f7
number 4
signed a72a790cd15f3727456b9169045850f1d309b91a2e9412e8f639a0756753a10f806b6d22d5152075e54cb14d788075483ad17edcd145f894644d6e5d75278c0a
read   0
note   3e69d6fbac5e93736f0f28b75299325b30b03b4d81bba69ace7fe8a97265705a785e323f4064584a9fbb341650c22b69d67d3ffefcf013ce02179284f13d5a00
print  3fb776a057c5678f2028a4fd0bbc93ccda275a2a434bc299131025879c173b91
{"body":{"balance":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":418000},"name":"E-wallet","type":"debit"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"account","written":{"at":1799582580000,"clock":1799582580000,"number":4,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 5. A category

```text
id     3360647cc5470751dad5f403cca5d617
number 5
signed 0b5c41bce473958678abf6455fddcb0919a8082b80bce34544bcc0ad6297d4a309ce45c9ea9ec9d667eb94bda6147ffc5662b0933010b1d7d72003a3e5ac430e
read   0
note   24d62f57438adb6f6d322291ea0782f42ad2ec63233294e9211f9c9d07904e0eeb74e27bbad9d81ac11a0de6555e62eec49563934e0aa697b96ad4c8711c9c09
print  1c85515c0e8d9da00309ef5fee62fa9b73728d154dc07f8c9d477b48a45eed5c
{"body":{"colour":"orange","for":"spending","icon":{"emoji":"🍰"},"name":"Cakes"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"categories/category","written":{"at":1799582640000,"clock":1799582640000,"number":5,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 6. ₱265.00 spent in cash

The next day. Quotes, accents and a new line, each in the one way that RFC 8785 gives them.

```text
id     cb12813d0b9986132466692f5876be97
number 6
signed 0c3a85b39d834ca7457e14ea6a5facb6f95500a66d723f49dbe519e46e1de4eee9ed81da7d43e90ea8943a2f9f9a463bd342ef03cba96cc137dfacdb25629802
read   5
note   ff173d9be99ab528230c78e874c2fe3b874d580f71f0d38d133fea742c23a5a0e8404b7569a9d15b22c13e2a3ee6e79c15f24fcca9fb73bdad3283c2ee9db301
print  12b59fbe1706395f09ccac5ee1d107a206a76a77ff364feb33dd47a98a6e1b7d
{"body":{"account":"1b2055ad486d6ce4fab12e521a11e950","amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":26500},"category":"3360647cc5470751dad5f403cca5d617","day":"2027-01-11","name":"Piñata \"Café\"","note":"Two slices\nfor the team"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"expense","written":{"at":1799642100000,"clock":1799642100000,"number":6,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 7. ₱1,000.00 from the e-wallet to cash, with a fee of ₱15.00

```text
id     dd054187c74b3441cd21e4aee1a2a2b6
number 7
signed 1b446c6fc25f7c88b0ac69818ca38951aea2f35c6b76923579817dbfe27180088290fd58683af2df628d724426d599d681e6e7b6c2176b110412e397ed432504
read   5
note   17e3952a394df374a5a643177e31246a7da53971baf3051131487a4a1e7994eda64db5c3443e4a8870458bcbb596329a88a4fa6308bdf233d782c1aa2cb6ca02
print  c425d4e9b81dd5f7032809a17595381b9277f4efa3fe36afc7c703e5deeedfa0
{"body":{"amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":100000},"day":"2027-01-11","fee":{"amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":1500}},"from":"c39f6b4d5d290908e42755f9ba4902f7","to":"1b2055ad486d6ce4fab12e521a11e950"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"transfer","written":{"at":1799646600000,"clock":1799646600000,"number":7,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 8. Cash is counted: ₱3,900.00

The app had ₱3,985.00, so ₱85.00 is unexplained. Both entries of that day were already in the balance, and `knew` lists them.

```text
id     66899f4bb763c48c855da92b4e2e847c
number 8
signed e796028bacd86a58a29def126dcf442bc28005459221387e9870637990c14eeeade8d76ff236911c848b9869b3526b21ecf4d20ac7ee36ce1dffeb24b0958606
read   5
note   ba5b21ed71f6db8ad4a0f3edfbacc2271614eaa6682c9025a3ee84f0c18704f0eee46937bafed65a0f8be9bf33dc185fd0885d1d0a3bccded2af63214343b901
print  ee0dc97475aaffd964cd091d3c35efd96cea163b8a3b21a8886e31b7c539e013
{"body":{"account":"1b2055ad486d6ce4fab12e521a11e950","amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":390000},"before":"1b2055ad486d6ce4fab12e521a11e950","gap":"everyday","knew":["cb12813d0b9986132466692f5876be97","dd054187c74b3441cd21e4aee1a2a2b6"]},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"count","written":{"at":1799658000000,"clock":1799658000000,"number":8,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 9. It was ₱256.00, not ₱265.00

The phone’s clock had run two minutes fast, and was right again. So `clock` is one minute before the count, and `at` with `tick` still comes after it. Cash stays at ₱3,900.00, and ₱94.00 is unexplained.

```text
id     c231d90cf3c6a06430e2825e00156e67
number 9
signed 815de0a5594d76b039893f2ce68d40b8de004183f7bfae5629a884b684718fdd03e11fea3c270783c2fff906a1b50c9c8d63c4bd88c39dac2662488d0fdedd04
read   5
note   fb5c0672b1f86aced8eba7adfdcb2e59a385201105b007c677a6682cf3004d932d3b43d3fb79d4f3cfbe0378ba788b51e3b479cd3f6d09a530ae73d9476e8204
print  9f14188ed7ac4e78685150530299d453af45356ee9a8caad61b38a6570e5a542
{"body":{"of":"cb12813d0b9986132466692f5876be97","set":{"amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":25600}},"was":{"amount":"cb12813d0b9986132466692f5876be97"}},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"correct","written":{"at":1799658000000,"clock":1799657940000,"number":9,"offset":480,"tick":1,"zone":"Asia/Manila"}}
```

### 10. The expense is removed

`saw` lists the expense, and `fixes` its correction. Cash stays at ₱3,900.00, and ₱350.00 is unexplained. The e-wallet holds ₱3,165.00.

```text
id     8b146bbf1d0e3833f8a865b1fc6d42f6
number 10
signed 134a6fb0fa5706a45648fb0b82ec9e2ee8a1dcd55e9d5481d6c1210cc51cf9fad5b3b6c798f1c09ae3286b4d46496935ea1b766b633abfe482977ebaaa430a0a
read   5
note   869cd624b49af17ed17dc51d5f9d3039de329bb2f85d0e8629fa87f109f944a4bc5be12cc6b891bc219fd22ac5875e7f8b199055f8c3ddc2417985c34c0b7d07
print  cc2fd466878f8973e14f49c250261d47a1713f16fd060dde3997ccd2c951de38
{"body":{"fixes":["c231d90cf3c6a06430e2825e00156e67"],"of":"cb12813d0b9986132466692f5876be97","saw":["cb12813d0b9986132466692f5876be97"]},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"remove","written":{"at":1799658300000,"clock":1799658300000,"number":10,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### The sixth, as the server gets it

The nonce is made up like the rest, from `nonce` with 24 bytes. The locked bytes are 512 and a check of 16. Here stands their BLAKE2b-256.

```text
itabi lock 1 ee83ddd14b1f82ef6d91845770bd2c20 cb12813d0b9986132466692f5876be97 5ec9cacd2fc9339b389fc943ee386fb7 fea7cada264c3f9563ea9e2457b8b90b 6 1
itabi seen 1 ee83ddd14b1f82ef6d91845770bd2c20 cb12813d0b9986132466692f5876be97 5ec9cacd2fc9339b389fc943ee386fb7 fea7cada264c3f9563ea9e2457b8b90b 6 1 5ec9cacd2fc9339b389fc943ee386fb7 5 1c85515c0e8d9da00309ef5fee62fa9b73728d154dc07f8c9d477b48a45eed5c
nonce  9d57e7a43eb1e6345b3bce36ef499e050fa4a9d6a9c04058
length 528
locked 86b130158f1d29f83b02a28ffa7d5c5e0560f97c784ceb066da3176046e3ded0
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

ring     {"books":[{"id":"ee83ddd14b1f82ef6d91845770bd2c20","keys":[{"key":"b57978b72e6cb296469c0c7f0a98140c71922ac49a157cad4ef1c3cd3fc493ca","number":1}]}],"form":1,"number":1,"person":{"id":"cdef9d12310adfba89cdb196942a72d5","keys":[{"number":1,"public":"d4aef2a4f0b9f676453c7e3474fd2259d25a9af1a3e2f55732bf7a08d1b154de","seed":"6d1163c7741bb8a85352e4dcfeec301004365c22dd615e67ea22926c43eb374a"}]}}
length   552
locked   3df5b4ba7f18d17dc815415621ad66e79f76ceb51f1cef9e639166c3186498a9
```

## Not settled here

- **How entries travel** between app and server, and how the server stores them: #17 and #22.
- **The check code in Settings,** how the last fingerprint becomes a short code: #27. It can change at any time.
- **How short a password may be,** and what the server does with an address it does not know: #18.
- **Where a browser keeps its signing key:** #34.
- **Sums beyond the exact range.** No single amount can get there. Nine of the largest still fit, and ten do not. Whether a sum fits goes by its result, and not by the order in which it was added. The core refuses one that does not, and #13 decides what the app shows.
- **The balance on a day before the last count:** the reports decide.
