/** What the person hears of a chat while they do not look: an agent waits for them, or is done. */
export type Notice = {
  /** The chat to open. For a side chat it is the one that it belongs to. */
  sessionId: string;
  title: string;
  body: string;
};

/**
 * Where a browser can be reached while no page of it is open: what `PushManager` gives it, and the two halves of the
 * key it asked for that with. Each browser makes that key itself and hands it to the person's computers, so these say
 * it to the push service without a gateway. What they say is encrypted for the browser.
 */
export type PushAddress = {
  endpoint: string;
  /** All in base64url. */
  p256dh: string;
  auth: string;
  publicKey: string;
  privateKey: string;
};
