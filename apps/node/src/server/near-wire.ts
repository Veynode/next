import type { Wire } from "@veynode/link";

/** What stands in the socket cannot be overtaken any more, and what waits for room can. */
const MOST_AHEAD = 256 * 1024;
const PART = 64 * 1024;
/** So short that a fast network does not run dry. */
const LOOK_MS = 2;

/** The wire of a socket that leads to the other computer straight. `ahead`: how much of what it was given it still has. */
export function nearWire(socket: Wire, ahead: () => number): Wire {
  let isClosed = false;
  const hasRoom = () => isClosed || ahead() < MOST_AHEAD;
  return {
    send: (data) => socket.send(data),
    part: () => PART,
    room: () => {
      if (hasRoom()) return undefined;
      return new Promise((resolve) => {
        // No socket of a client says when it has room again.
        const look = setInterval(() => {
          if (!hasRoom()) return;
          clearInterval(look);
          resolve();
        }, LOOK_MS);
      });
    },
    close: () => {
      isClosed = true;
      socket.close();
    },
  };
}
