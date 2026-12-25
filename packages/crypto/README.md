# @veynode/crypto

The keys of an account and its devices, and the end-to-end encryption between two of them. On WebCrypto alone, but for Argon2id, which that does not have (`@noble/hashes`).

- `src/keys.ts`: a device's identity is an Ed25519 key pair; its public key is also its id. A browser keeps the private one as a key that no script can read.
- `src/secrets.ts`: an account has one root key, and the gateway has only copies of it that the person can open: with the password, a recovery code, a login code or a passkey. Argon2id makes two keys of the password: one the gateway gets in its place, and one that opens the root key and that it never gets. A password that many people use is refused here (`src/common-passwords.ts`), as the gateway cannot tell. The names of the devices are encrypted too. The accounts are those of the Veynode before, so not a salt, a cost or a word in here can change.
- `src/certificates.ts`: the root key signs which devices belong to the account, for two years each, and which were removed.
  One that says `controlled` is for a computer that the others may use and that may use none of them. It holds for 20 years, as that computer has no root key to make a new one with.
- `src/handshake.ts`: each side signs a fresh X25519 key, and the first message names the device it is for. HKDF makes one AES-GCM key for each direction, from the shared secret and all that was said. Whether the other one may come in is for the one that answers to say, by its key.

## Every key there is

All of it is WebCrypto's or `@noble/hashes`', at 128 bits of strength or more, and random numbers are `crypto.getRandomValues`.

| Key | What it is for, and for nothing else | Who has it | How long, and how it is replaced |
| --- | --- | --- | --- |
| Root key, Ed25519 | Signs certificates and removals. The key of the names comes from it | The account's computers. Browsers have it sealed | As long as the account. Starting over makes another one, and every device has to come in again |
| Device's key, Ed25519 | Shows which device it is, to the relay and to the others | That device alone | One sign-in |
| Handshake, X25519 | One shared secret | Both ends, in memory | One connection |
| Frames, AES-256-GCM, one for each direction (HKDF-SHA-256) | What is said | Both ends, in memory | One connection |
| Key of the password, AES-256-GCM (Argon2id, HKDF) | Opens the root key | Nobody keeps it: made of the password. A browser keeps it as a key no script can read | Until the password is changed |
| The gateway's half of the password (the same Argon2id) | Signs in | The gateway, hashed once more with scrypt | The same |
| Keys of the recovery code, a login code, a passkey, AES-256-GCM (HKDF) | Open the root key | Nobody keeps them: made of the code or by the authenticator | Until the code is used, or the passkey removed |
| Key of the names, AES-256-GCM (HKDF of the root key) | The names of the devices | The devices | As the root key |
| Push, ECDSA P-256 and RFC 8291 | Notices to one browser | That browser and the person's computers | As long as notices are on |
| A gateway's own secret | Signs session tokens | That gateway: a secret of Cloudflare, or a file only its account can read | Another one signs everybody out |

To change a method, a new name for it goes into the words that are signed or derived from (`veynode-…-1`), the new one is written, and both are read until nobody has the old one. SHA-256, SHA-512, AES-256 and Argon2id are not weakened much by a quantum computer. Ed25519 and X25519 are: what is recorded today could be read then. When WebCrypto has ML-KEM in all browsers, the handshake gets it beside X25519.

Frames have no number on them: both sides count. So one that is missing, repeated, moved or changed does not open, and the transport has to keep their order.

A handshake that was answered does not show yet that the other side is there: somebody may have repeated an old first message. Only the first frame that opens does.
