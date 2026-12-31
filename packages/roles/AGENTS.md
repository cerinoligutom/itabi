# Who may do what

One package answers that for the server, every device and every screen. It is built with CASL, and Better Auth has no say in it.

- A role is a list of small blocks, such as “reads the book”. A new role is a new list.
- Only a role's name and version travel. What it allows ships with the app.
- When a role may write something else, it gets a new version. The old one stays, because old entries are judged by it.
- Someone without a book gets nothing at all. In the trial, an empty list of books once turned into a broken query.
