import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { VirtualList, type VirtualListHandle, type VirtualListPosition } from "../src";
import { textSample } from "../src/text";
import { messages } from "./data";
import { walk } from "./walk";

const samples = { bubble: textSample((text) => <div className="bubble">{text}</div>) };

const START = 1_000_000;

/** `?count=5000` for a longer chat, `?seed=2` for another check, `?lines` for a plain list. */
const query = new URLSearchParams(location.search);

function Chat({ count }: { count: number }) {
  const [items, setItems] = useState(() => messages(START, count));
  const [atEnd, setAtEnd] = useState(true);
  const [writing, setWriting] = useState(false);
  const [head, setHead] = useState(false);
  const [foot, setFoot] = useState(false);
  const [result, setResult] = useState("");
  const list = useRef<VirtualListHandle>(null);
  const area = useRef<HTMLDivElement>(null);
  const position = useRef<VirtualListPosition>(undefined);
  const [left, setLeft] = useState(false);
  const followed = useRef(0);
  /** Of rows put in the middle: below all others. */
  const nextId = useRef(1);

  const add = (): void => setItems((now) => [...now, ...messages(now.at(-1)!.id + 1, 1)]);
  const older = (): void => setItems((now) => [...messages(now[0]!.id - 50, 50), ...now]);
  const write = (): void =>
    setItems((now) => {
      const last = now.at(-1)!;
      return [...now.slice(0, -1), { ...last, text: `${last.text} and more words` }];
    });
  const mix = (): void =>
    setItems((now) => {
      const at = Math.floor(Math.random() * now.length * 0.9);
      return [...now.slice(0, at), ...messages(nextId.current++ * 50, 7), ...now.slice(at + 5)];
    });
  const renew = (): void => setItems((now) => now.map((m) => ({ ...m })));
  useEffect(() => {
    if (!writing) return;
    const timer = setInterval(write, 50);
    return () => clearInterval(timer);
  }, [writing]);

  const check = async (): Promise<void> => {
    setResult("walking…");
    setResult(
      await walk(
        area.current!,
        {
          add,
          older,
          write,
          mix,
          renew,
          head: () => setHead((is) => !is),
          foot: () => setFoot((is) => !is),
          end: () => list.current!.scrollToEnd(),
          leave: () => setLeft((is) => !is),
          followed: () => {
            const px = followed.current;
            followed.current = 0;
            return px;
          },
        },
        400,
        Number(query.get("seed") ?? 1),
      ),
    );
  };

  return (
    <div className="page">
      <div className="bar">
        <button onClick={add}>Add</button>
        <button onClick={older}>Older</button>
        <button onClick={() => setWriting((is) => !is)}>{writing ? "Stop" : "Write"}</button>
        <button onClick={() => setHead((is) => !is)}>Head</button>
        <button onClick={() => setFoot((is) => !is)}>Foot</button>
        <button onClick={() => list.current?.scrollTo(items[Math.floor(items.length / 2)]!.id, { align: "start" })}>
          Middle
        </button>
        <button disabled={atEnd} onClick={() => list.current?.scrollToEnd()}>
          End
        </button>
        <button onClick={() => setLeft((is) => !is)}>{left ? "Come back" : "Leave"}</button>
        <button onClick={() => void check()}>Check</button>
        <output>{result}</output>
      </div>
      <div className="area" ref={area}>
        <div className="head" style={{ height: head ? 300 : 24 }}>
          Before the list
        </div>
        {!left && (
          <VirtualList
            ref={list}
            items={items}
            samples={samples}
            height={(m, _, by) => (m.card ? undefined : by.bubble(m.text))}
            anchor="end"
            onAtEndChange={setAtEnd}
            onFollow={(px) => (followed.current += px)}
            defaultPosition={position.current}
            onPositionChange={(now) => (position.current = now)}
          >
            {(m) => (
              <div data-id={m.id} className={m.card ? "card" : "bubble"}>
                {m.text}
              </div>
            )}
          </VirtualList>
        )}
        <div className="foot" style={{ height: foot ? 200 : 24 }}>
          After the list
        </div>
      </div>
    </div>
  );
}

const lines = Array.from({ length: 100_000 }, (_, i) => `Line ${i + 1}`);

const Lines = () => (
  <div className="area" style={{ height: "100dvh" }}>
    <VirtualList items={lines} keyOf={(line) => line} height={44}>
      {(line) => <div className="line">{line}</div>}
    </VirtualList>
  </div>
);

createRoot(document.getElementById("root")!).render(
  query.has("lines") ? <Lines /> : <Chat count={Number(query.get("count") ?? 1000)} />,
);
