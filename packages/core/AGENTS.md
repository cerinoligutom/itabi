# The core

Money, dates, IDs, the form of every entry, how entries merge, and the tables that totals are read from. Everything else stands on it, so it is the one part that is expensive to change.

- “Fixed from day one” in `docs/architecture.md` is the law here. A change to the form of an entry needs a decision record first.
- **An entry stays as it was written,** letter for letter. The app reads old forms for good and never writes an entry again.
- **An entry names the parts that a reader must know,** in `must`. If the app does not know one of those, it keeps the entry, leaves it out of the sums and reports it. It does the same with a higher `form`, and reads nothing else in it. In a form that it reads, anything else that it does not know is kept and does no harm, except an unknown role or an unknown `version` of one: that allows nothing.
- **An entry that cannot be right** is kept and never counts. Every device decides that alike.
- **An entry and the totals it changes** are saved together or not at all.
- Time, randomness and storage come in from outside, so a test can decide them. Do not call `Date.now()` or `Math.random()`.
- Test with fast-check as well as with examples: any order of arrival gives the same tables, and no split or sum ever loses a unit.
