type System = "windows" | "mac" | "linux";
const PROMPT: Record<System, string> = {
  windows: "PS C:\\Users\\mara>",
  mac: "mara@macbook-pro ~ %",
  linux: "mara@linux-box:~$",
};
const NAME: Record<System, string> = { windows: "Windows PowerShell", mac: "Terminal", linux: "Terminal" };

/** What the person sees after a step: the same words, in a window like theirs. */
export const TerminalWindow = ({ system, typed, printed }: { system: System; typed: string; printed: string }) => (
  <figure className={`term ${system}`} role="img" aria-label={`${NAME[system]}, after typing ${typed}: ${printed}`}>
    <div className="bar">
      {system === "mac" && (
        <span className="lights">
          <i />
          <i />
          <i />
        </span>
      )}
      <span className="name">{NAME[system]}</span>
      {system !== "mac" && (
        <svg viewBox="0 0 76 12" fill="none" stroke="currentColor">
          <path d="M1 6.500h10M33.500 1.500h9v9h-9zM65.500 1.500l9 9M74.500 1.500l-9 9" />
        </svg>
      )}
    </div>
    <pre>
      <span className="ps">{PROMPT[system]}</span> <b>{typed}</b>
      {`\n${printed}\n`}
      <span className="ps">{PROMPT[system]}</span> <i className="caret" />
    </pre>
  </figure>
);

const MENU = ["Disk Management", "Computer Management", "Terminal", "Terminal (Admin)", "Task Manager", "Settings"];

/** What a right click on the Start button of Windows 11 opens, but for the lines above and under these. */
export const StartMenu = () => (
  <figure className="start" role="img" aria-label="The menu of the Start button, with Terminal chosen">
    <ul>
      {MENU.map((name) => (
        <li key={name} className={name === "Terminal" ? "on" : undefined}>
          {name}
        </li>
      ))}
    </ul>
    <div className="taskbar">
      <span className="flag">
        <i />
        <i />
        <i />
        <i />
      </span>
      <span className="hint">Right-click here</span>
    </div>
  </figure>
);

/** The search of a Mac, with the app found. */
export const MacSearch = () => (
  <figure
    className="spot"
    role="img"
    aria-label="The search of the Mac with the word terminal, and the app Terminal found"
  >
    <div className="field">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round">
        <circle cx="10.500" cy="10.500" r="6.500" />
        <path d="m15.500 15.500 5 5" />
      </svg>
      terminal
      <i className="caret" />
    </div>
    <div className="found">
      <svg className="st">
        <use href="#s-terminal" />
      </svg>
      Terminal
      <kbd>Return</kbd>
    </div>
  </figure>
);
