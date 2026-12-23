# @veynode/link

What one computer, or a browser, says to another computer, whatever carries it. It opens no socket itself: `Wire` is what it needs of one.

- `src/connection.ts`: one connection between two computers. After the handshake of `@veynode/crypto` everything on it is encrypted, also the computers' names. It holds many streams, and each is what a WebSocket would be: text and binary messages in order, until one side closes it. The streams take turns, and a long message goes in parts: a file in one stream does not hold up what is typed in another, and what listens can refuse whatever is longer than a part. Either side opens them. A connection that goes quiet is closed; the side that began it answers each ping, as the timers of a browser's tab out of sight hardly run.
- `src/invite.ts`: the code a person takes from one computer to another. It has the first one's key, its addresses and a secret that is good for one computer.
- `src/relayed.ts`: the wire over the relay of `apps/relay-cf`, for both ends. No more is on its way than keeps the line busy, 2 MiB at most: the relay would have to keep what the other end does not take, and nothing overtakes what was sent.
- `src/ask.ts`: how a browser asks a computer to let it in, over a connection between the two. It has the computer's key only from the account service, so both show a number made of the two keys, and the person compares them. The browser is bound to its part before it hears the computer's, so nobody in between can choose keys that make the same number.
- `src/account-client.ts`: what a device asks of the account service, a computer and a browser alike.

The side that answers takes the other one in (`ready`) only after the first frame that opens: a first message can be repeated by anybody who saw it.
