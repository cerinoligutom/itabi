# Parts that can be swapped

Storage, sync, encryption and wording now; telemetry and the model behind a chat later. Each is reached through one file that says what it can do, in our own words.

- Each part has a version for the phone, one for the web, and a simple one for tests. **All of them pass the same tests.**
- Write what the part can do and its tests first, then the simple version, then the real ones.
- The library behind a part shows in its own folder only. A type or an error of that library never leaves it.
