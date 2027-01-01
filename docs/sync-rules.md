# Sync rules

47 rules stand behind “Syncing” in [Architecture](architecture.md#syncing). They keep every device on the same entries and the right balances. Forty-one were switched off in turn, for the same 1,000 made-up histories, and the last column counts how many of those then went wrong. The other six only matter when the server lies, and stand at the end.

## Sending and storing

| When this happens                                        | Itabi does this                                                                          | Went wrong without it            |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------- |
| An answer is lost, so the phone sends again              | The server recognises an entry it already has                                            | 970                              |
| Two devices send at the same moment                      | One writer per book at a time, so no entry slips in behind what others have already read | 985                              |
| A phone or the server is put back from an old copy       | Both lists are compared, and each side gets what it lacks                                | 590                              |
| A restored phone reuses a running number                 | The server notices, and the phone goes on in a new series of numbers                     | 341                              |
| The app closes while writing down what arrived           | What arrived and the place in the list are saved together                                | 147                              |
| Two answers from the server cross                        | A page of entries counts only if it follows on from the last one                         | 7 in 1,000, on five busy devices |
| The app closes while saving                              | An entry and the totals it changes are saved together or not at all                      | 284                              |
| The connection drops halfway through a transfer          | A transfer is one entry with both sides in it                                            | 217                              |
| The server goes back to a backup from before a web entry | The browser keeps a locked copy of the entry until a backup has it                       | 860 entries lost, not 279        |

## The same thing on two devices

| When this happens                                                                      | Itabi does this                                                                                                 | Went wrong without it                |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Two devices edit the same entry                                                        | Each edit carries only the part it changed. For the same part, the later edit stands and the history shows both | 982                                  |
| An amount is corrected while another device enters the final one                       | A final amount belongs to the version it was entered for                                                        | 234                                  |
| The same purchase is typed on two devices                                              | Home asks whether it was one or two                                                                             | 536                                  |
| Each device takes out the other’s copy of it                                           | The copy that is taken out names the one that stays, and counts again if that one is gone                       | 3 in 1,000, in histories aimed at it |
| One device changes what another has removed                                            | It stays removed, and the app points it out                                                                     | 175                                  |
| Together they break a rule that each form keeps, such as more money back than was paid | The checks of the forms run again, and Home asks                                                                | 122                                  |
| Categories are moved on two devices                                                    | The moves are replayed in order, and one that would make a loop is skipped                                      | 40                                   |
| A category is removed on one and used on the other                                     | What sits in it counts in the one above                                                                         | 518                                  |
| An account is closed on one and used on the other                                      | It stays in sight while anything is left in it                                                                  | 413                                  |
| The phone that rings is lost or signed out                                             | The next one takes over and says so                                                                             | 127                                  |

## Bills and repeating items

| When this happens                                             | Itabi does this                                                             | Went wrong without it |
| ------------------------------------------------------------- | --------------------------------------------------------------------------- | --------------------- |
| One bill is ticked off on two devices                         | It stays one payment, named by its item and its number in the row           | 500                   |
| A bill is paid in two parts, on two devices                   | Each part has a name of its own, so both count                              | 689                   |
| A bill is ticked by mistake, taken back, then paid            | Taking back removes only what was there at the time                         | 263                   |
| A repeating item is changed on one device and paid on another | A change says from which payment on it holds, and whether for that one only | 799                   |

## Balances, clocks and dates

| When this happens                                                                       | Itabi does this                                                                                                                                                     | Went wrong without it            |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| A balance is adjusted while entries wait on another device                              | The amount counted is kept, and the unexplained part is worked out again. Each count names the one before it, so the later one stands even if its clock runs behind | 789                              |
| A purchase and a counted balance fall on the same day, or minutes apart around midnight | The app asks which came first, unless it can tell                                                                                                                   | 266                              |
| The phone’s clock is wrong                                                              | It is corrected before the first send                                                                                                                               | 563                              |
| The clock is changed by hand                                                            | The app also counts the time since the phone started                                                                                                                | 168                              |
| The server’s clock is wrong                                                             | Past 10 minutes apart, the app asks which one is right                                                                                                              | 367                              |
| A date was left on “today” while the clock was wrong                                    | The date is corrected along with the time                                                                                                                           | 453                              |
| Someone flies to another time zone                                                      | Each entry keeps the zone it was written in                                                                                                                         | 72                               |
| Two entries have the same time                                                          | Every device puts them in the same order, by their IDs                                                                                                              | 5 in 1,000, on five busy devices |

## Assistants and older versions

| When this happens                                                  | Itabi does this                                                                                           | Went wrong without it            |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | -------------------------------- |
| An assistant asks twice, or uses one number for two requests       | A repeat is recognised by its contents, and a number that comes back with other contents is refused       | 151                              |
| An assistant writes more than it may                               | Every device checks its role, and does not count it unless the person says so on Home                     | 215                              |
| An assistant’s role changes while its entries are on the way       | The newest role record before an entry decides about it                                                   | 2 in 1,000, on five busy devices |
| An entry holds an absurd amount, or an account that does not exist | It is kept and never counts, and every app says so. One in an unknown category counts, without a category | 35                               |
| An older app receives a new kind of entry                          | It keeps the entry and shows it after an update                                                           | 92                               |
| An older app receives an entry with a part that it does not know   | The entry names the parts a reader must know, so the app says that its numbers are missing something      | 29                               |
| An older app locks everything again after new keys                 | It locks the entry as it was written, not what it made of it                                              | 10                               |

## Keys

| When this happens                              | Itabi does this                                                               | Went wrong without it |
| ---------------------------------------------- | ----------------------------------------------------------------------------- | --------------------- |
| New keys are made while a phone is offline     | Entries are locked with the current key at the moment they are sent           | 200                   |
| The server comes back with older keys          | Key numbers only go up, and new keys are made before anything is sent         | 43                    |
| The app closes while it locks everything again | The new list takes the old one’s place in one step, once every entry is in it | 150                   |

## If the server lies

The server cannot read an entry, but it decides what it hands out. A [study from 2026](https://www.usenix.org/system/files/conference/usenixsecurity26/sec26_prepub_scarlata.pdf) found 25 ways in which a dishonest server could get around the encryption of three password managers that make the same promise. Weaker password settings and swapped items were among them. The simulation therefore also ran a server that lies, in up to 1,000 histories per lie. In some of them it held the book’s key as well, which can happen while an assistant is connected.

| What the server does                                                            | What happens                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Leaves out one entry, or everything that other devices write                    | The next entry from any device gives it away, because it carries a signed note of the list its writer had seen. If nobody writes again, only the check code in Settings differs. That was so in 4% and 23% of the histories                                                                               |
| Leaves out the signed note as well                                              | A missing note counts as a difference. It was noticed in 424 of 434 histories, and without that rule in none                                                                                                                                                                                              |
| Leaves out an entry with the book’s key in hand                                 | Noticed in 424 of 434. Without the signed note, in 93                                                                                                                                                                                                                                                     |
| Gives an entry the contents of another                                          | The entry does not open, and the app says so                                                                                                                                                                                                                                                              |
| Sends an old entry again, or changes the order                                  | The phone notices at once                                                                                                                                                                                                                                                                                 |
| Writes an entry in a phone’s name, with the book’s key                          | It counted on none of 2,106 devices, and the app warned every time. Without signatures it counted on 2,419 of 2,538                                                                                                                                                                                       |
| Changes an amount, with the book’s key                                          | It counted on none of 2,564 devices. Without signatures it did on 1,797 of 2,574, and nobody was warned                                                                                                                                                                                                   |
| Lets a phone that was locked out write on, with the key it still has            | An entry under an older key never counts, and the app warned every time. It counted on none of 344 devices, and without this rule and the next one on 365 of 378                                                                                                                                          |
| Goes back to a list from before the lock-out, and that phone writes on          | What a locked-out or unknown device wrote there waits for an answer on Home, without any effect, and that phone cannot give the answer. In 452 histories with thirteen such lies, none took effect as long as one device left knew of the lock-out. Without that rule, they did on 1,596 of 1,625 devices |
| Goes back to such a list, and writes as an assistant whose permission has ended | This waits for an answer too. It took effect on none of 202 devices                                                                                                                                                                                                                                       |
| Goes back to a key that leaked                                                  | Every device that had heard of the new keys refuses. In 8 of 118 histories none of them was used again, and it went unnoticed                                                                                                                                                                             |
| Gives a wrong time                                                              | The app asks which clock is right                                                                                                                                                                                                                                                                         |
| Hands out weak password settings                                                | The app refuses them                                                                                                                                                                                                                                                                                      |
| Gives a false exchange rate                                                     | A jump of more than 10% in a day waits for a yes                                                                                                                                                                                                                                                          |

The last two are checks inside the app and were not part of the simulation.
