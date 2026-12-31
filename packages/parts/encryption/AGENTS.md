# Encryption

It locks and signs every entry. `docs/architecture.md` names what is used: Argon2id, XChaCha20-Poly1305 and Ed25519, all from libsodium.

- **Nothing home-made.** Only calls to libsodium, put together as the decision record says.
- **The test cases in `vectors/` are fixed.** A version for another device has to give the same bytes. Never change one to make a test pass.
- A key, a password or an unlocked entry never reaches a log, an error message, a file or the network.
- Test the refusals as well: one changed byte, a changed label, the entry of another book, an older key and a missing signature must all fail to open.
- Settings that would make a password easy to guess are refused, wherever they come from.
