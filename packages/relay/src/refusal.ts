/** An answer other than what was asked for, in words for the person. `code`: what a client can tell it by. */
export class Refusal extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}
