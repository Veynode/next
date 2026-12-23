import { random } from "./data";

export interface Moves {
  readonly add: () => void;
  readonly older: () => void;
  readonly write: () => void;
  readonly head: () => void;
  readonly foot: () => void;
  /** Takes some rows out, and puts some in, anywhere. */
  readonly mix: () => void;
  /** Puts all items together anew, saying the same. */
  readonly renew: () => void;
  readonly end: () => void;
  /** Takes the list away, or brings it back to where the reader was. */
  readonly leave: () => void;
  /** How far `onFollow` said that the rows went up, since it was asked last. */
  readonly followed: () => number;
}

/**
 * The package's test in a real browser: scrolls and changes the list at random, the same way for the
 * same seed, and looks at every frame. Nothing may be blank, overlap or leave a gap, the reader's row
 * stays where it is through every change, and a reader at the end stays there. What is said of the way there
 * is how far it was: it is drawn as a glide.
 */
export async function walk(area: HTMLElement, moves: Moves, steps = 400, seed = 1): Promise<string> {
  const next = random(seed);
  const wrong: string[] = [];
  // Until the frame is painted: the list corrects itself after the callbacks of the frame, before that.
  const frame = (): Promise<unknown> => new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
  /** Safari says that it has scrolled up to a few frames later. Nobody jumps that far and leaves before that. */
  const scrolled = async (): Promise<void> => {
    let said = false;
    area.addEventListener("scroll", () => (said = true), { once: true, capture: true });
    for (let i = 0; i < 5 && !said; i++) await frame();
  };
  const listNow = () => area.querySelector('[role="list"]')!;
  const rows = () =>
    [...listNow().querySelectorAll('[role="listitem"]')]
      .map((el) => ({ el, box: el.getBoundingClientRect(), at: Number(el.getAttribute("data-index")) }))
      .sort((a, b) => a.at - b.at);
  const view = () => area.getBoundingClientRect();
  const toEnd = (): number => area.scrollHeight - area.clientHeight - area.scrollTop;

  const look = (what: string): void => {
    const { top, bottom } = view();
    const inside = listNow().getBoundingClientRect();
    const all = rows();
    if (all.length === 0) return void wrong.push(`${what}: no rows`);
    const [from, to] = [Math.max(top, inside.top), Math.min(bottom, inside.bottom)];
    const near = all.filter(({ box }) => box.bottom > from && box.top < to);
    if (to > from && near.length === 0) return void wrong.push(`${what}: blank`);
    for (let i = 1; i < near.length; i++) {
      const gap = near[i]!.box.top - near[i - 1]!.box.bottom;
      if (Math.abs(gap) > 1) wrong.push(`${what}: ${Math.round(gap)}px between two rows`);
    }
  };

  const changes = ["add", "older", "write", "head", "foot", "mix", "renew", "hide", "leave"] as const;
  let done = 0;
  let up = false;
  for (; done < steps && wrong.length < 10; done++) {
    const dice = next();
    if (dice < 0.55) {
      const before = area.scrollTop;
      area.scrollTop += (next() - 0.5) * (next() < 0.2 ? 20_000 : 1500);
      up = area.scrollTop < before;
      if (area.scrollTop !== before) await scrolled();
      await frame();
      look(`${done} scroll`);
    } else if (dice < 0.62) {
      up = false;
      moves.end();
      await frame();
      await frame();
      if (toEnd() > 1) wrong.push(`${done} end: ${Math.round(toEnd())}px short of it`);
      look(`${done} end`);
    } else {
      const change = changes[Math.floor(next() * changes.length)]!;
      // So close counts as at the end, but not for a reader who has just gone up and stays there, nor when nothing comes.
      const wasAtEnd = toEnd() <= ((up && change !== "leave") || change === "renew" ? 1 : 24);
      const { top } = view();
      const row = rows().find(({ box }) => box.bottom > top + 1);
      const listed = listNow().getBoundingClientRect().top <= top;
      if (change === "hide") {
        area.style.display = "none";
        await frame();
        moves.older();
        moves.add();
        await frame();
        area.style.display = "";
        await frame();
      } else if (change === "leave") {
        moves.leave();
        await frame();
        moves.older();
        moves.add();
        await frame();
        moves.leave();
      } else moves[change]();
      for (let i = 0; i < 3; i++) {
        await frame();
        look(`${done} ${change}`);
        if (wasAtEnd) {
          if (toEnd() > 1) wrong.push(`${done} ${change}: ${Math.round(toEnd())}px from the end it was at`);
        } else if (
          row &&
          listed &&
          !(change === "mix" && !row.el.isConnected) &&
          !(change === "foot" && toEnd() <= 1) &&
          !(change === "head" && area.scrollTop <= 0)
        ) {
          // (With less around the list the area may end, or begin, before where the reader was.)
          const id = row.el.querySelector("[data-id]")!.getAttribute("data-id");
          const now = area.querySelector(`[data-id="${id}"]`);
          const moved = now ? now.getBoundingClientRect().top - row.box.top : Number.NaN;
          if (!(Math.abs(moved) <= 1)) wrong.push(`${done} ${change}: the reader's row moved ${Math.round(moved)}px`);
        }
      }
    }
  }
  // Left a little above the end and opened in a higher view, the row cannot be that far up: it is at the end then.
  const frames = async (): Promise<void> => {
    for (let i = 0; i < 3; i++) await frame();
  };
  moves.end();
  area.style.maxHeight = `${area.clientHeight - 200}px`;
  await frames();
  area.scrollTop -= 100;
  await frames();
  moves.leave();
  await frames();
  area.style.maxHeight = "";
  moves.leave();
  await frames();
  moves.add();
  await frames();
  if (toEnd() > 1) wrong.push(`opened in a higher view: ${Math.round(toEnd())}px from the end`);
  // Hidden on its own, in an area that is still seen: it waits, and then shows what came.
  const list = listNow() as HTMLElement;
  list.style.display = "none";
  await frames();
  moves.older();
  moves.add();
  await frames();
  if (rows().length > 100) wrong.push(`hidden on its own: ${rows().length} rows`);
  list.style.display = "";
  await frames();
  look("shown again");
  moves.end();
  await frames();
  if (toEnd() > 1) wrong.push(`shown again: ${Math.round(toEnd())}px from the end`);
  // Rows that come one by one, some of which have to be drawn to know how high they are.
  for (let i = 0; i < 50; i++) {
    const { el, box } = rows().at(-1)!;
    moves.followed();
    moves.add();
    await frames();
    const went = box.top - el.getBoundingClientRect().top;
    const said = moves.followed();
    if (Math.abs(went - said) > 1) wrong.push(`one more: went ${Math.round(went)}px, said ${Math.round(said)}px`);
  }
  return wrong.length === 0 ? `${done} steps, nothing wrong` : `${done} steps: ${wrong.join("; ")}`;
}
