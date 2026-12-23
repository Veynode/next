export interface Message {
  readonly id: number;
  readonly text: string;
  /** Its height is not known before it is drawn. */
  readonly card?: boolean;
}

const WORDS =
  "the list keeps your place 消息列表 while rows 上面的内容 grow, https://example.com/a/long/path?with=query and const total = rows.length; 👩‍💻 without a jump 不会跳动。 internationalization\n".split(
    " ",
  );

/** The same numbers in every run. */
export function random(seed: number): () => number {
  let n = seed;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 2 ** 32;
  };
}

function message(id: number): Message {
  const next = random(id * 7919 + 1);
  next();
  const words = Math.ceil(next() ** 3 * 160) + 1;
  const text = Array.from({ length: words }, () => WORDS[Math.floor(next() * WORDS.length)])
    .join(" ")
    .trim();
  return next() < 0.1 ? { id, text, card: true } : { id, text };
}

export const messages = (from: number, count: number): Message[] =>
  Array.from({ length: count }, (_, i) => message(from + i));
