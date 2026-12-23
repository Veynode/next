# @veynode/crypto

End-to-end encryption between two computers, on WebCrypto alone. Each computer keeps a list of the keys it trusts.

- `src/keys.ts`: a computer's identity is an Ed25519 key pair; its public key is also its id. A browser keeps the private one as a key that no script can read.
- `src/handshake.ts`: each side signs a fresh X25519 key, and the first message names the computer it is for. HKDF makes one AES-GCM key for each direction, from the shared secret and all that was said. A new pair of computers has an invitation's secret besides: the one that joins proves that it knows it, and never sends it.

Frames have no number on them: both sides count. So one that is missing, repeated, moved or changed does not open, and the transport has to keep their order.

A handshake that was answered does not show yet that the other side is there: somebody may have repeated an old first message. Only the first frame that opens does.
