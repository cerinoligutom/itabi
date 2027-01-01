# 0001 The form of an entry and its lock: one signed JSON text, locked with the book’s key

- **Date:** 2027-01-01
- **Issue:** #10
- **Status:** proposed

The decision and its reasons take about four minutes to read. Its costs and what else was looked at follow. Everything from [1. The text](#1-the-text) on is for whoever builds it: every field, the lock, what comes later, and ten made-up entries.

## What changes

1. **An entry is one short JSON text that says what a person did.** It is written in one fixed way, [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785.html), so one entry always has the same bytes. That text is what gets signed, stored and locked again after new keys, never what an app made of it.
2. **Each entry names its form, its kind, its writer, and when it was written.** That moment has two times. One is what the device’s clock said. The other puts all entries in order, and is always later than anything the writer had seen.
3. **Thirteen kinds are enough for phase 0.** They are a currency, an account, a category, an expense, an income, a transfer, a count, a correction, a removal, something put back, an answer, a device with its role, and a feature switched on or off.
4. **An entry names what its writer knew, wherever a sum depends on it.** A removal lists what it takes out. A count lists the purchases that were already in it. A purchase lists the ones that look the same. So the sums need nothing but the entries, in whatever order they arrive.
5. **An entry lists the parts that a reader must know.** An app that does not know one of them keeps the entry, leaves it out of its sums, and says so. Everything else that it does not know does no harm.
6. **Amounts, texts and days have limits.** An entry beyond one is kept and never counts, and the app says so beside each balance that it touches. So no balance is silently wrong.
7. **The writer’s device signs the text, and then the book’s key locks text and signature together.** The signature covers the text, the entry’s ID, its book, and the number of the person’s key that gave the device its role. Beside the lock stand a label that is tied to it, and a signed note of what the sender had seen.
8. **The password goes through Argon2id with 256 MiB and 3 passes.** The app refuses anything below 64 MiB and 3 passes, whatever a server says.
9. **An entry is filled up to a multiple of 512 bytes before it is locked.** All ten entries below end up at the same length.

The owner decided seven of these points, which the documents had left open, [on the issue](https://github.com/cerinoligutom/itabi/issues/10#issuecomment-8275081385): the two times, the first balance, the fee, the type, the currency, the settings of Argon2id and the limits.

Some of this goes further than `docs/architecture.md` and `docs/sync-rules.md` did. Both change in this pull request: the two times, which key a signature belongs to, the form of the lock in the label, the size of the padding, and what happens when a restored phone uses a running number twice. It now goes on in a new series of numbers, and stays the same device.

## Why

- **A wrong balance has to be impossible, or at least visible.** That is why an entry names what its writer knew. Two devices that were offline for weeks then reach the same sums without guessing. Where only a person can know, the app asks.
- **Two times, because one of them cannot do both jobs.** Say one phone once ran a day ahead. Everything written after it has to be put in order after it, a day ahead as well. With one time, the real hour of each later entry would be gone for good, and a purchase could land on the wrong side of a count. With two, the order stays right and so does the hour.
- **JSON, because it can still be read in 20 years,** with any tool and without this app. Every language writes and reads it. The one weak spot is numbers with fractions, and an entry has none.
- **The signature is inside the lock,** because it would otherwise give something away. Whoever guesses an entry could check the guess against its signature, without any key.
- **The label, the signatures and the fingerprints are lines of plain text.** The library on the phone takes the data that is tied to a lock only as text, so bytes would have needed a detour there.
- **Argon2id is the first choice of [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and of [RFC 9106](https://www.rfc-editor.org/rfc/rfc9106.html#section-4).** The start is the middle setting of libsodium. The floor is the lower of the two settings in RFC 9106.

## What it costs

| Choice                                 | What it costs                                                                                                                                       | Can it be turned back?                                                                             |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| JSON text                              | About two and a half times the size of a packed form. An expense has about 400 bytes                                                                | Only for new entries. The app reads this form for good                                             |
| Two times, and the distance to UTC     | About 35 bytes per entry                                                                                                                            | It can be dropped for new entries. It could never be added to old ones                             |
| Lists of what the writer knew          | 35 bytes per name. A count lists only what time alone does not settle, so a handful                                                                 | No. An older entry without its list would raise a question each time                               |
| The type of an entry never changes     | An expense typed as an income is removed and logged anew                                                                                            | Yes. A later kind could do it                                                                      |
| Limits on amounts, texts and days      | An entry beyond one has to be removed and logged anew. Raising a limit later leaves such entries out on older versions, which say so                | Only upwards, and with that gap                                                                    |
| Signature, lock and padding            | 20,000 transactions with a correction each take 21 MB, of which 2.6 are padding. Checking their signatures took 1.6 seconds in WebAssembly on a Mac | The lock can change, by locking everything again. The signed text and its line cannot              |
| 256 MiB and 3 passes                   | About a third of a second per sign-in, in WebAssembly on a Mac. Not measured on a phone yet, that is #31                                            | Yes, at the next change of the password. Lowering the floor takes an update                        |
| A lock-out signs every role once more  | One more entry for each device that stays                                                                                                           | No                                                                                                 |
| A phone without the newest app version | It may show that something is missing until it is updated                                                                                           | That is the purpose. The list of must-know parts stays empty for everything that phase 0 can write |

Nothing has to be converted now, because no entry exists yet. After the first real entry, a change to points 1 to 7 means that the app has to read both forms for good.

## What else was looked at

| Option                                                                           | First release | Why not                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [CBOR](https://www.rfc-editor.org/rfc/rfc8949)                                   | 2013          | A third smaller, or more than half if numbers stand for the names. But nobody can read it without a tool, it needs one more package, and the padding would eat most of what it saves                                                                        |
| Protocol Buffers                                                                 | 2008          | Their own documentation says that the result [is not and cannot be the same everywhere](https://protobuf.dev/programming-guides/serialization-not-canonical/), so it cannot be signed twice                                                                 |
| JSON in any order, signed as it comes                                            | 2001          | It would work, because readers check the bytes as they came. One fixed way costs 10 lines more. In return, a test can compare bytes, and no text can be read in two ways, such as one that names a part twice                                               |
| One time per entry                                                               |               | It loses the real hour, as said above                                                                                                                                                                                                                       |
| The place in the server’s list, as what one knew                                 |               | One number instead of lists. But places shift when a server comes back from a backup or a lock-out drops entries, and the sums would then depend on the server                                                                                              |
| Two entries for a transfer, or for its fee                                       |               | Half of it can get lost or removed. Without one entry for both sides, 217 of 1,000 histories went wrong                                                                                                                                                     |
| The signature outside the lock                                                   |               | The server could check a signature without reading. But it does not need to, and it could then test guesses                                                                                                                                                 |
| AES-256-GCM                                                                      | 2007          | Its nonce is too short to be picked at random for good, and it is slow on devices without support for it. XChaCha20-Poly1305 has [no such limit](https://doc.libsodium.org/secret-key_cryptography/aead)                                                    |
| [AEGIS-256](https://www.rfc-editor.org/rfc/rfc10032)                             | 2013          | What libsodium recommends first today. The library on the phone does not offer it. The label names the form of the lock, so a switch stays open                                                                                                             |
| PBKDF2, scrypt                                                                   | 2000, 2009    | OWASP names scrypt for where Argon2id is missing, and PBKDF2 for where a US standard demands it. PBKDF2 needs hardly any memory, so graphics cards guess fast                                                                                               |
| Argon2id with 64 MiB or 1 GiB at the start                                       | 2015          | 64 MiB is the floor, and four times cheaper to guess. 1 GiB can fail on an older phone, and nobody has measured one yet                                                                                                                                     |
| The email address as part of the salt                                            |               | It would only help against a server that hands the same salt to many people. Changing the address would then need the password                                                                                                                              |
| A lock that fits only one key (key commitment)                                   |               | It matters where an attacker picks the text and several keys. An entry carries a signature as well, and the server can test guesses of a password with the sign-in key anyway                                                                               |
| No padding, 256 bytes, 1,024 bytes, or [Padmé](https://arxiv.org/abs/1806.03160) | 2019          | Without padding, every length shows. 256 saves nothing on an ordinary entry, and shows more of how long a note is. 1,024 hides short notes as well, but a browser fetches twice as much. Padmé is made for long files, and hides little on texts this short |

## 1. The text

1. It is JSON in UTF-8, written by RFC 8785: the parts in the order of their names, no spaces between them, and one way to write each character.
2. Every number is whole and lies within ±9,007,199,254,740,991, the range in which JavaScript is exact. `-0` does not occur. A rate is decimal text.
3. A text is kept as it was typed. Half a character, such as one part of an emoji cut in two, cannot be written.
4. A part without a value is left out. `null` occurs only in the `set` of a correction, where it empties a part.
5. A list of IDs is in order and holds none twice.
6. The signature is checked first, over the bytes as they came. Nobody writes the text anew for that. Then reading it and writing it again has to give the same bytes, or the entry [cannot be right](#5-what-cannot-be-right).
7. From the first attempt to send on, the text never changes. Before that, the app may put its clock right in it, and a day that was left on “today”. Whether it was is noted on the device, not in the entry.

## 2. What every entry holds

| Part      | Holds                                                                                                                                                                                              |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `body`    | What the person did. What it holds depends on the kind                                                                                                                                             |
| `by`      | The ID of the device or assistant that wrote it                                                                                                                                                    |
| `form`    | The number of this form: 1                                                                                                                                                                         |
| `kind`    | One of the kinds below. The kind of a feature that can go starts with its folder, such as `categories/category`. The others belong to the core                                                     |
| `must`    | The parts that a reader must know, as a list of words in order. Left out if there are none                                                                                                         |
| `written` | `clock`: milliseconds since 1970 by the device’s clock, as corrected. `at` and `tick`: the place in the order. `zone`: the time zone, such as Asia/Manila. `offset`: its minutes ahead of UTC then |

The ID and the book are not in the text. They stand in the label, and the signature covers them, so they cannot contradict it. The ID is also the name of whatever the entry made, such as an account.

1. **The order** goes by `at`, then by `tick`, then by the ID, the smaller one first. `at` is the clock, as long as that is later than everything the writer had seen. Otherwise it is the latest `at` it had seen, with one `tick` more. The order decides which of two corrections, moves or answers is the later one.
2. **The clock** decides what hour the app shows, and what came first between a purchase and a count.
3. **The distance to UTC** is written down, so that no device needs a table of time zones to read an old entry, or works it out from a newer table that says something else.

## 3. The kinds of phase 0

An amount is `{"currency": ID, "minor": whole number}`, and names a currency line of the book. A part in brackets can be left out.

| Kind                  | Parts                                                                                                                                                                                                                  | Can be corrected          |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| `currency`            | `code`, `symbol`, `decimals` from 0 to 8                                                                                                                                                                               | Nothing                   |
| `account`             | `name`, `type`: `hand` or `debit`, `balance`: what was in it when it was added. Its currency is that of the balance                                                                                                    | All, but not the currency |
| `categories/category` | `name`, `for`: `spending` or `income`, [`parent`], [`icon`]: `{"name": …}` from the set or `{"emoji": …}`, [`colour`]: the name of one                                                                                 | All but `for`             |
| `expense`, `income`   | `account`, `amount`, `day`, [`name`]: what it was for, [`category`], [`note`], [`alike`]: entries that look the same and that the writer could see                                                                     | All but `alike`           |
| `transfer`            | `from`, `to`, `amount`, `day`, [`fee`]: `{"amount": …, "category": …}`, the category only if there is one, [`note`], [`alike`]                                                                                         | All but `alike`           |
| `count`               | `account`, `amount`: what was really there, `before`: the count before this one, or the account if there is none, `knew`: what was already in it, `gap`: `everyday` or `other`, what the unexplained part is taken for | `amount`, `gap`           |
| `correct`             | `of`, `set`: the new value of each part that changes, `was`: for each of them, the entry that had set it, as the writer saw it. A part that nothing had set is left out                                                | Never                     |
| `remove`              | `of`, `saw`: all that the writer had seen of it, that is the entry itself, each time it was put back, and each correction, [`stays`]: for a double, the one that stays                                                 | Never                     |
| `putback`             | `of`                                                                                                                                                                                                                   | Never                     |
| `answer`              | `about`: the entries it is about, `says`: `before`, `after`, `two`, `mine` or `leave`, [`day`]: for `before` and `after`, the entry that had set the day                                                               | Never                     |
| `device`              | `device`: its ID, `key`: the public half of its signing key, `name`, `number`: counts its records, `role` and `version`: as in `packages/roles`, or `none` once it is locked out                                       | By its next record        |
| `switch`              | `features`: names of folders, `on`: `true` or `false`                                                                                                                                                                  | By the next one           |

Nothing in phase 0 writes `switch`, but its apps already obey it. Otherwise an old version would show other numbers on the day that a feature goes.

1. **The kind gives the direction.** An amount is never negative, except what is in an account. The kind of an entry never changes. A fee leaves the account in `from` on top of the amount, and counts as an expense.
2. **A correction** holds only what changed. For each part, the later correction stands, and the history shows all of them. It counts whole or not at all. One that moves an entry to an account in another currency sets the amount as well.
3. **A removal** takes out what it lists in `saw`. Everything can be removed but a correction, a removal, something put back and a device. An entry is gone once it and each `putback` of it is listed by some removal. A correction that no removal had seen does not bring it back, and the app points it out. A removal with `stays` counts only while that other entry is there.
4. **Putting back copies nothing.** The entry is there again as it last stood, with what other devices corrected in the meantime.
5. **The balance** on a day is the amount of the last count, plus everything up to that day that is not in it. The `balance` of an account is its first count. Each count names the one before, and of several that name the same one, the later one by the clock is the last.
6. **Whether a purchase is already in a count** is settled by the first of these that fits. The same goes for an income, and for each side of a transfer.
   - `knew` lists the entry that set its day, that is the purchase or a correction: it is in. A count lists what was in the balance on screen and was written in the last three days. A day that is corrected later is judged anew.
   - Its day began at least 20 minutes after the count: it is not in.
   - Its day was over before the count, or it was written down before it: it is in. On two devices, by at least 20 minutes, because two clocks can differ. On one and the same, the order decides which was written first.
   - An `answer` says so. It holds as long as the day is still the one that it was given for.
   - Nothing does. The app asks, and counts the purchase as not yet in until someone answers.

   A day lasts from its first start to its last end in the time zones of the two entries. What was written within 20 minutes after midnight may also belong to the day before.

7. **Two of one kind that look the same,** with one amount and days at most one apart, raise a question, unless one of them lists the other in `alike`. What was first typed counts for this as well as what stands there now. The answer is `two`, or a removal that names the one that stays.
8. **An account or a currency** that something still uses stays in sight, even if it was removed. What sits in a removed category counts in the one above. Moves of categories are followed in order, and one that would make a loop or a sixth level is skipped.
9. **The main currency** is set by a correction whose `of` is the book’s ID, with the part `main`. Other settings of the whole book can follow the same way.
10. **The other answers:** `mine` says that a new device is one’s own, and `leave` that something removed stays removed, although another device had changed it.

## 4. What a reader must know

1. **Each word in `must`** is a kind (`plan`), a part of a kind (`expense.settles`), one value of a part (`account.type=credit`), or a part of every entry (`entry.request`). If the app does not know one of them, it keeps the entry, leaves it out of its sums, and says beside its numbers that something is missing.
2. **What is unknown and not in `must` does no harm.** An unknown kind is kept in silence. An unknown part, or an unknown word such as the name of a colour, counts as not there, and the rest of the entry counts. An unknown role is the exception: it allows nothing, and the app asks for an update.
3. **`must` names what would change a sum or a question** if it were overlooked. Whoever adds a part decides that in its decision record, with an example.
4. **`form` goes up** only when section 2 changes, or a part gets another meaning. An app keeps an entry with a higher number, and says that something is missing. It reads every lower one for good.
5. **A name never gets a second meaning,** not even after its feature is gone.

## 5. What cannot be right

Such an entry is kept and never counts, and [the app says so](#what-the-app-says-about-it). Every device has to decide that alike, so this list is part of the form.

| What                   | Limit                                                                                                                                     |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| A text                 | 65,536 bytes, and 16 levels of brackets                                                                                                   |
| An amount              | 999,999,999,999,999 of the smallest unit, that is 15 digits                                                                               |
| A rate, later          | 32 characters. A million digits took 50 ms in #9                                                                                          |
| A day                  | A real date from 1900-01-01 to 2199-12-31                                                                                                 |
| `clock`, `at`          | From 2000 to the end of 2199. `offset` within ±1,440 minutes, `tick` from 0 to a billion, `zone` up to 60 characters                      |
| A name, a note         | 1 to 200 and 1 to 2,000 characters, counted as JavaScript counts them, so most emoji are two. A code or symbol up to 12, an icon up to 40 |
| A part that is needed  | It is missing, or holds something else than section 2 or 3 says. A word that is only unknown [is not wrong](#4-what-a-reader-must-know)   |
| An account, a currency | The book does not have it. Once it arrives, the entry counts                                                                              |
| A transfer             | From an account to itself, or with a fee in another currency than its amount                                                              |
| A correction           | Of a part that cannot be corrected, or that empties one that is needed                                                                    |

- **A category that the book does not have** is the exception. The entry counts, without a category.
- **What only goes wrong together,** such as two corrections that leave a transfer with one account on both sides, or an amount in another currency than its account, stays out of the sums, and Home asks.
- **The forms refuse all of this** before it is written. So it takes a mistake in an app, a newer app with a higher limit, or an assistant to get there.

### What the app says about it

1. **Beside each balance that the entry touches,** and each total with that balance in it, the app says that an entry is not counted. From there, one tap leads to which entry it is, which device wrote it, when, and why it does not count. Settings lists all of them.
2. **It touches** the accounts that it names in `account`, `from` or `to`, and one that makes an account touches that one. A correction, a removal or something put back also touches those of the entry in `of`. If that gives no account that the book has, or if the text cannot be read, it touches every account. A category, an answer, a device and a switch touch none, and are only listed in Settings.
3. **To show this, a device needs** four things about each such entry: its ID, the device in its label, the line of the table above that it broke, and the accounts that it touches. It takes them from the label, the text and the book, and saves them in one step with the totals. Nothing of this is written into an entry or sent, and every device comes to the same result. “When” is the `clock`, or the time of arrival if that is what is wrong.
4. **It ends** when the entry is removed, when what it lacked arrives, or when an update of the app counts it. A correction does not help, because the text stays as it is. So the app offers to remove it and to log it anew.

## 6. The lock

All the cryptography is libsodium’s, and both its version for the web and the one for the phone have every part that is used here. IDs, keys and fingerprints are written in lowercase hex. An angle bracket stands for a value, and every other character for itself.

| Line                                                                           | What it is for                                                                                |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `itabi entry 1 <book> <id> <person key>`, a new line, then the text            | Signed by the writer, with Ed25519                                                            |
| `itabi device 1 <book> <id> <person key>`, a new line, then the text           | The same for the kind `device`, signed with the person’s key instead                          |
| `itabi lock 1 <book> <id> <device> <series> <number> <book key>`               | The label. It is tied to the lock as additional data                                          |
| `itabi list 1 <before> <book> <id> <device> <series> <number>`                 | Its BLAKE2b-256 is the fingerprint of the list up to here                                     |
| `itabi seen 1 <book> <id> <device> <series> <number> <sender> <place> <print>` | The note, signed by the sender: who sends, up to where it had read, and the fingerprint there |
| `itabi user-key 1 <person> password` or `… recovery`                           | Tied to the two locks on the user key                                                         |
| `itabi ring 1 <person> <number>`                                               | Tied to the lock on the key ring                                                              |

`<person key>` and `<book key>` are the numbers of those keys. `<before>` is the fingerprint one place earlier, and 64 zeros before the first. The 1 is the form of each line. That of the lock also stands beside each entry, so that a better lock can come in later.

**To lock an entry:** the signature, 64 bytes, is followed by the number of the person’s key, a new line, and the text. Then comes one byte `0x80`, and zeros up to the next multiple of 512 bytes. All of it is locked with XChaCha20-Poly1305 under the book’s key, with 24 new random bytes as nonce, each time anew. **To open one:** all of that backwards, where a lock that does not open, a wrong padding or a bad signature makes the entry never count, with a warning.

1. **What the server sees** is the form of the lock, the label, the nonce, the locked bytes, the note and the time of arrival.
2. **`device`** is the one that wrote the entry. **`series`** is a random ID for a row of running numbers that starts at 1. When a restored phone uses a number twice, it starts a new series. Its key and its role stay, so that needs neither the person’s key nor a question on the other devices.
3. **The fingerprint leaves out** the number of the book’s key and the locked bytes. Both change when everything is locked again, and the places stay.
4. **The note is signed anew for each attempt to send,** by whoever sends. That is the writer, or after a restore any device that has an entry which the server lacks. Label, text and signature then stay as they were. An assistant signs a note only for its own entries. Without a note, or with one that does not fit the reader’s own list, the app says that the lists differ, and compares them.
5. **The padding can change at any time,** because whoever opens an entry only looks for the last `0x80`. This is what [`sodium_pad`](https://doc.libsodium.org/padding) does. Nothing is compressed, since that would show in the length.

### The keys

| Key                    | Where it comes from                                                                                            | What it does                                                      | Where it is                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| From the password      | Argon2id, then [`crypto_kdf`](https://doc.libsodium.org/key_derivation) with `itabipwd`: number 1 and number 2 | 1 signs in to the server. 2 locks the user key                    | Nowhere. It is worked out at sign-in                                              |
| From the recovery key  | 120 random bits, printed as 24 characters, through BLAKE2b-256, then `crypto_kdf` with `itabirec`: 1 and 2     | The same. It needs no Argon2id, because nobody can guess 120 bits | On paper                                                                          |
| User key               | Random, 32 bytes                                                                                               | Locks the key ring                                                | At the server, locked twice, 72 bytes each. On a signed-in phone, in its keychain |
| Person’s signing key   | Random, numbered                                                                                               | Signs the record of each device and its role                      | In the key ring, with the public halves of the older ones                         |
| Book’s key             | Random, 32 bytes, numbered                                                                                     | Locks every entry of the book                                     | In the key ring, with the older ones                                              |
| A device’s signing key | Random, made on the device                                                                                     | Signs what it writes and what it had seen                         | Only on the device. The public half stands in its record                          |

1. **The password** is used in the form that [RFC 8265](https://www.rfc-editor.org/rfc/rfc8265.html#section-4.2) gives it: every kind of space becomes an ordinary one, and letters with accents get one way of writing (NFC). So two keyboards give one key.
2. **The key ring** is a JSON text like an entry, filled up and locked like one. Its number only goes up, and a device refuses a lower one than it has met.
3. **A new password** gets a new salt and a new lock on the same user key. Nothing else changes.
4. **A lock-out** comes with a new password. It makes a new user key, a new signing key of the person, a new key for each book and a new recovery key. Every device that stays gets its record anew, signed with the new key, and the one that goes gets a last one with the role `none`.
5. **An entry counts** only if all of this holds. Its `by` is the device in the label, and its signature fits that device’s key. The newest record of that device before it in the list was signed with the person’s key whose number the entry names. And the role in that record allows it. A device that had entries waiting during a lock-out signs the same texts again, with the new number.
6. **A `device` record counts** if the person’s key with the number that it names has signed it, and no record before it names a higher one. So a lost phone, which still has the old key, cannot bring in another device. The key of a device never changes after its first record.
7. **Sharing a book later** locks its key once more, for the other person’s public key, with `crypto_box_seal`. That takes 80 bytes.

### The settings of Argon2id

Version 1.3, one lane, as libsodium has it, a random salt of 16 bytes and a result of 32, as in RFC 9106.

|                           | Memory  | Passes | Where the number comes from                                                                                                                                                                                                                                                            |
| ------------------------- | ------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **New accounts**          | 256 MiB | 3      | `MODERATE` in [libsodium](https://doc.libsodium.org/password_hashing/default_phf)                                                                                                                                                                                                      |
| **Floor**                 | 64 MiB  | 3      | The second of two recommended settings in [RFC 9106, section 4](https://www.rfc-editor.org/rfc/rfc9106.html#section-4). That one has four lanes, which changes the speed and not the work                                                                                              |
| **Ceiling**               | 1 GiB   | 10     | Our own, so that a server cannot freeze a device. libsodium’s highest, `SENSITIVE`, is 1 GiB with 4                                                                                                                                                                                    |
| For comparison: OWASP     | 19 MiB  | 2      | The [least that it recommends](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), written for servers that store passwords                                                                                                                             |
| For comparison: Bitwarden | 32 MiB  | 6      | [New accounts](https://bitwarden.com/help/bitwarden-security-white-paper.md) since November 2026. Above 64 MiB it [warns](https://bitwarden.com/help/kdf-algorithms/) whenever it fills in a password on an iPhone. Itabi has nothing like that, and works out the key only in the app |

The server hands out salt and settings before sign-in, so it could hand out weak ones. That was one of the attacks in the [study from 2026](https://www.usenix.org/system/files/conference/usenixsecurity26/sec26_prepub_scarlata.pdf). The app therefore refuses anything outside floor and ceiling, and anything weaker than it last used for this person. How long this takes on a real iPhone is measured in #31, and the start can still change then.

## 7. What comes later

None of this is built now. Each line shows that it fits, and what an app from phase 0 does with it. Their own decision records settle the parts. The frame from section 2 is left out here.

**Money still to come** is a kind of its own in the core, and so is a change to it, from one payment on or for one only. An old app says that something is missing.

```text
{"body":{"account":"c39f6b4d5d290908e42755f9ba4902f7","amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":169900},"aside":"due","day":"2027-02-05","every":{"months":1},"name":"Internet"},"kind":"plan","must":["plan"]}
{"body":{"from":4,"of":"0f0e0d0c0b0a09080706050403020100","only":false,"set":{"amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":179900}}},"kind":"plan-change","must":["plan-change"]}
```

**One payment for two bills** is an ordinary expense or transfer with a part `settles`: the item, its number in the row, and an amount or, without one, the rest. Two entries that settle the same part are one payment. The first in order gives its contents, and a correction or removal of either is one of both.

```text
{"body":{"account":"c39f6b4d5d290908e42755f9ba4902f7","amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":250000},"day":"2027-02-05","settles":[{"number":1,"of":"0f0e0d0c0b0a09080706050403020100"},{"amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":80100},"number":2,"of":"1f1e1d1c1b1a19181716151413121110"}]},"kind":"expense","must":["expense.settles"]}
```

**A budget period** names the payday that started it. An old app has no budgets, so nothing is missing there.

```text
{"body":{"by":"2f2e2d2c2b2a29282726252423222120","day":"2027-01-28"},"kind":"period"}
```

**Dropping a feature** takes one entry, and an app from phase 0 already obeys it. The records of that feature stop counting, on every device. Removing this entry brings everything back as it was. Switching the feature on again later starts afresh, and only records after that count.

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
signed e211043a364d8a02177bd55b9cf0b51e1680a2e0e57ba0340e5b701b5a0bec6f57fbd0b579d3b9a1f6a5b751f94c0453101ab9575ff1c92465b948e7477cc704
read   0
note   8169fc0d852f0d8008de4dd407c4598dcc34b585965148e1ec9c9dab78587dbdced9c8d6c6df5ad65a8f571469749a7f391b8a3ce4034d4cc1190e4430442c0b
print  10c5eb27667b0a27238904d77cecc65c7a56ff8a47264145d75241ba15e3ba30
{"body":{"device":"5ec9cacd2fc9339b389fc943ee386fb7","key":"15b94c7f44926bf54336f52408febbe3f7accfe0ad15643d4c665a7c0ae9a295","name":"Blue phone","number":1,"role":"owner","version":1},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"device","written":{"at":1799582400000,"clock":1799582400000,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 2. The peso

The same millisecond as the entry before, so `tick` is 1.

```text
id     7510d3bac51d50ee25b66e6fcb73f85a
number 2
signed f4551c56cfe244cb1dec29c6e7abe34426ca1aecf18be39bbfbc007fd31f6ba1fd6d83559ef2529edc94b82a488591f3925394f9d1a165cc4f45501514c1a107
read   0
note   17aec1849e63e6ec45f24e29ee1a8f9c1e2e2d707d3022e463b399026238fe4801250deb17734ed708325f5647764755c3a2523b8bf466e5ff56ff5c9059560e
print  82a2f0769504d602c7194a2325eb86302ce8a0bc1c48428afe42af7106a9b6fe
{"body":{"code":"PHP","decimals":2,"symbol":"₱"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"currency","written":{"at":1799582400000,"clock":1799582400000,"offset":480,"tick":1,"zone":"Asia/Manila"}}
```

### 3. Cash, with ₱3,250.00 in it

```text
id     1b2055ad486d6ce4fab12e521a11e950
number 3
signed 546964a508bf7d3bb6ba5d04a5176cd6066b1ea8b248f5e105f21f2d24b48b873f29997293bd93f42fce367f7744f2e0a0da788d1cc1eba94ab8647b47e11005
read   0
note   c9f4cf21c0890124037cc765b2a78e2fd35a90adf7804a51df790040570b7c0b55ad798eb523cc5d0199a1fcc2d71676d811a238e86cb505308a050ef6f81c00
print  763a644f97a36c4baa790d9c3f15fe9a6b6ac1a3cfffa902759c29ed37671fd1
{"body":{"balance":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":325000},"name":"Cash","type":"hand"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"account","written":{"at":1799582520000,"clock":1799582520000,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 4. An e-wallet, with ₱4,180.00 in it

```text
id     c39f6b4d5d290908e42755f9ba4902f7
number 4
signed b6127ed5dd588a90c94f54a86ed24013c6f73478c362960b2483f9be04537d04f34043c363fa6f566058e89b063754220d7535dee030541fd20891f3506f030f
read   0
note   46168f0a628b38c77468b3836b13dce9b05e2c568697335e0e6542a3da4fa94018c36a2ddfe15d6e9bbab9531cb479e4b0b2af2bed653396c1f59fb89b24de0f
print  3fb776a057c5678f2028a4fd0bbc93ccda275a2a434bc299131025879c173b91
{"body":{"balance":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":418000},"name":"E-wallet","type":"debit"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"account","written":{"at":1799582580000,"clock":1799582580000,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 5. A category

```text
id     3360647cc5470751dad5f403cca5d617
number 5
signed 2bd60ef9f1e874e09d34117a39d0c04e4153a8724fe50833a3f4de4f7a12d7921334b47894bf4d5dd8120ef22d10ee4e77ee41ac8877810f466530c6134da002
read   0
note   705cb0a5b164eccfa109f3b6e33ee5942cc71f31723f142dc0da24dde1df643e0a89af2afa277e39c4b72496a4181e91648ed6ce4634353c563696180b8e6d0c
print  1c85515c0e8d9da00309ef5fee62fa9b73728d154dc07f8c9d477b48a45eed5c
{"body":{"colour":"orange","for":"spending","icon":{"emoji":"🍰"},"name":"Cakes"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"categories/category","written":{"at":1799582640000,"clock":1799582640000,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 6. ₱265.00 spent in cash

The next day. Quotes, accents and a new line, each in the one way that RFC 8785 gives them.

```text
id     cb12813d0b9986132466692f5876be97
number 6
signed 8a9f252e28e2a6ae26aa5ed7c94174a67f23c84dba7de14c33d3f2bcbc5a4ce5ffc6c944b5578ad18d9131b14ec97422e1bce459655379a2c6f52d0a8fd7c807
read   5
note   01a057b3a8e60696dcb71bc8fb6d7ea5567aead7699aca454c4cb4c84d3323a44ea133b20055bac221b086cc23db8d2b8afbc11faca49cac2acdc4d39ab63004
print  12b59fbe1706395f09ccac5ee1d107a206a76a77ff364feb33dd47a98a6e1b7d
{"body":{"account":"1b2055ad486d6ce4fab12e521a11e950","amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":26500},"category":"3360647cc5470751dad5f403cca5d617","day":"2027-01-11","name":"Piñata \"Café\"","note":"Two slices\nfor the team"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"expense","written":{"at":1799642100000,"clock":1799642100000,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 7. ₱1,000.00 from the e-wallet to cash, with a fee of ₱15.00

```text
id     dd054187c74b3441cd21e4aee1a2a2b6
number 7
signed 2700e2833fd023c100d1f5ee0c047fc92abbb3860795605f98986beb02ac5c2b689126e58353b02320be006d896b4b99946ee113356fb9e391edcb304f316d05
read   5
note   87f4d1f0531aa470d56ac1b1c9cc832f0d46cd96b7d2c609651d8d01459f8bd37385ad9536ee4af54edd3b5390a65b9197f905fb7bd80838427ff7d2cac9c309
print  c425d4e9b81dd5f7032809a17595381b9277f4efa3fe36afc7c703e5deeedfa0
{"body":{"amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":100000},"day":"2027-01-11","fee":{"amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":1500}},"from":"c39f6b4d5d290908e42755f9ba4902f7","to":"1b2055ad486d6ce4fab12e521a11e950"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"transfer","written":{"at":1799646600000,"clock":1799646600000,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 8. Cash is counted: ₱3,900.00

The app had ₱3,985.00, so ₱85.00 is unexplained. Both entries of that day were already in the balance, and `knew` lists them.

```text
id     66899f4bb763c48c855da92b4e2e847c
number 8
signed de53c49ebf60be16af9bec758687f47162858ca03826d711f207354fc63246525114af04d455ab69c65bc2b132be7ffa5d0fe830fd0d1929a4e6458d27376007
read   5
note   1d45bf937f114b2524ee785267171234e74ea5c63830a953646a257681bd944a69394f6c58c41c23299067ac0bf341e6149448bd1a50c95859f2d4c526004009
print  ee0dc97475aaffd964cd091d3c35efd96cea163b8a3b21a8886e31b7c539e013
{"body":{"account":"1b2055ad486d6ce4fab12e521a11e950","amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":390000},"before":"1b2055ad486d6ce4fab12e521a11e950","gap":"everyday","knew":["cb12813d0b9986132466692f5876be97","dd054187c74b3441cd21e4aee1a2a2b6"]},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"count","written":{"at":1799658000000,"clock":1799658000000,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### 9. It was ₱256.00, not ₱265.00

The phone’s clock had run two minutes fast, and was right again. So `clock` is one minute before the count, and `at` with `tick` still comes after it. Cash stays at ₱3,900.00, and ₱94.00 is unexplained.

```text
id     c231d90cf3c6a06430e2825e00156e67
number 9
signed 469ff00a5d354a20f1380e384751fb4003ba1f0aa2778e33178d8a3c32ce14121e312357cd4da56c46ec3d5e9032d7792b03d8c514084789c5346870339dd30e
read   5
note   b4a305cf44ea1e99da6e5eef15e2d2f62b8900645143ca3963bb1c7651bcee0951f0fa272291c553760ca499a1bde794c6f25bf00ef51a400d26389f0caed80c
print  9f14188ed7ac4e78685150530299d453af45356ee9a8caad61b38a6570e5a542
{"body":{"of":"cb12813d0b9986132466692f5876be97","set":{"amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":25600}},"was":{"amount":"cb12813d0b9986132466692f5876be97"}},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"correct","written":{"at":1799658000000,"clock":1799657940000,"offset":480,"tick":1,"zone":"Asia/Manila"}}
```

### 10. The expense is removed

`saw` lists the expense and its correction. Cash stays at ₱3,900.00, and ₱350.00 is unexplained. The e-wallet holds ₱3,165.00.

```text
id     8b146bbf1d0e3833f8a865b1fc6d42f6
number 10
signed bc7560c449cfe885ff2527a5f4f4e523b8a64528b49a780f835474153a6f4f16e8053068a5a6f9a904e9ea041c84ccd5ab1d0ff8e0ced9f3688e7939ccbf4606
read   5
note   faf8546e09dd08b344fcf7b9241d6020c94bceeb0533ce9a4716aaab2d4d3313176044482e140e7434d53a33cbbb3405796b6e036d984ee96e72049a90336407
print  cc2fd466878f8973e14f49c250261d47a1713f16fd060dde3997ccd2c951de38
{"body":{"of":"cb12813d0b9986132466692f5876be97","saw":["c231d90cf3c6a06430e2825e00156e67","cb12813d0b9986132466692f5876be97"]},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"remove","written":{"at":1799658300000,"clock":1799658300000,"offset":480,"tick":0,"zone":"Asia/Manila"}}
```

### The sixth, as the server gets it

The nonce is made up like the rest, from `nonce` with 24 bytes. The locked bytes are 512 and a check of 16. Here stands their BLAKE2b-256.

```text
itabi lock 1 ee83ddd14b1f82ef6d91845770bd2c20 cb12813d0b9986132466692f5876be97 5ec9cacd2fc9339b389fc943ee386fb7 fea7cada264c3f9563ea9e2457b8b90b 6 1
itabi seen 1 ee83ddd14b1f82ef6d91845770bd2c20 cb12813d0b9986132466692f5876be97 5ec9cacd2fc9339b389fc943ee386fb7 fea7cada264c3f9563ea9e2457b8b90b 6 5ec9cacd2fc9339b389fc943ee386fb7 5 1c85515c0e8d9da00309ef5fee62fa9b73728d154dc07f8c9d477b48a45eed5c
nonce  9d57e7a43eb1e6345b3bce36ef499e050fa4a9d6a9c04058
length 528
locked b4fd0f0906044f5c35fda4b59cf47b53bf3c4a1cd1b6838b8b6639c9821f1d9b
```

## Not settled here

- **How entries travel** between app and server, and how the server stores them: #17 and #22.
- **The check code in Settings,** how the last fingerprint becomes a short code: #27. It can change at any time.
- **How short a password may be,** and what the server does with an address it does not know: #18.
- **Where a browser keeps its signing key:** #34.
- **Sums beyond the exact range.** No single amount can get there, but nine thousand of the largest could. The core refuses such a sum already, and #13 decides what the app shows.
