# @veynode/link

What one device of a person says to another, whatever carries it, and what each asks of the gateway they meet at. It opens no socket itself: `Wire` is what it needs of one.

- `src/connection.ts`: one connection between two devices. After the handshake of `@veynode/crypto` everything on it is encrypted, also the computers' names. It holds many streams, and each is what a WebSocket would be: text and binary messages in order, until one side closes it. The streams take turns, and a long message goes in parts: a file in one stream does not hold up what is typed in another, and what listens can refuse whatever is longer than a part. Either side opens them. A connection that goes quiet is closed; the side that began it answers each ping, as the timers of a browser's tab out of sight hardly run.
- `src/relayed.ts`: the wire over the relay of a gateway, for both ends, and the address to open a socket at (`relayPath`), in which the device signs what it asks. No more is on its way than keeps the line busy, 2 MiB at most: the relay would have to keep what the other end does not take, and nothing overtakes what was sent.
- `src/account-client.ts`: the account of a device at its gateway, a computer and a browser alike: all that `account/*` of the protocol asks. `SignedIn` is what the device keeps, and whoever uses it says where. Each sign-in makes a new key pair for the device, and a certificate of the account's root key for it.
- `src/gateway-ask.ts`: one request to a gateway, and what its refusals mean, in words for the person.
- `src/page-login.ts`: `vn login` without a code. The person signs in on a page of the gateway, and `AccountClient.letIn` hands a login code from there to the computer, sealed for a key that it made for this. Both show a short code of that key, to compare.
- `src/login-line.ts`: the login code that a person takes from one device to a computer, alone or in the line it came in, and the address of a gateway as somebody types it.

Who belongs to the account is for each device to find out by itself. The list of the gateway (`Directory`) counts only as far as the root key has signed for it, and a device that was removed does not come back with an older list: the numbers of those lists only go up. So a gateway can keep a device away, and let none in. A computer keeps the root key, so it can add and remove others; a browser keeps only what opens the copy at the gateway, in keys that no script can read.

The side that answers a connection takes the other one in (`ready`) only after the first frame that opens: a first message can be repeated by anybody who saw it.
