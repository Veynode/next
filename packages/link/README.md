# @veynode/link

What one computer says to another, whatever carries it. It opens no socket itself: `Wire` is what it needs of one.

- `src/connection.ts`: one connection between two computers. After the handshake of `@veynode/crypto` everything on it is encrypted, also the computers' names. It holds many streams, and each is what a WebSocket would be: text and binary messages in order, until one side closes it. A long message goes in parts of 1 MB, so what listens can refuse whatever is longer. Either side opens them. A connection that goes quiet is closed.
- `src/invite.ts`: the code a person takes from one computer to another. It has the first one's key, its addresses and a secret that is good for one computer.

The side that answers takes the other one in (`ready`) only after the first frame that opens: a first message can be repeated by anybody who saw it.
