# @veynode/crypto

The keys of an account and its devices, and the end-to-end encryption between two of them. On WebCrypto alone, but for Argon2id, which that does not have (`@noble/hashes`).

- `src/keys.ts`: a device's identity is an Ed25519 key pair; its public key is also its id. A browser keeps the private one as a key that no script can read.
- `src/secrets.ts`: an account has one root key, and the gateway has only copies of it that the person can open: with the password, a recovery code, a login code or a passkey. Argon2id makes two keys of the password: one the gateway gets in its place, and one that opens the root key and that it never gets. A password that many people use is refused here (`src/common-passwords.ts`), as the gateway cannot tell. The names of the devices are encrypted too. The accounts are those of the Veynode before, so not a salt, a cost or a word in here can change.
- `src/certificates.ts`: the root key signs which devices belong to the account, for two years each, and which were removed.
  One that says `controlled` is for a computer that the others may use and that may use none of them. It holds for 20 years, as that computer has no root key to make a new one with.
- `src/handshake.ts`: each side signs a fresh X25519 key, and the first message names the device it is for. HKDF makes one AES-GCM key for each direction, from the shared secret and all that was said. Whether the other one may come in is for the one that answers to say, by its key.

Frames have no number on them: both sides count. So one that is missing, repeated, moved or changed does not open, and the transport has to keep their order.

A handshake that was answered does not show yet that the other side is there: somebody may have repeated an old first message. Only the first frame that opens does.
