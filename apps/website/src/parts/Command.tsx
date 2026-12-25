/** As the app itself says it: README.md and apps/web/src/shell/InstallSteps.tsx. */
export const NPM_LINE = "npm i -g @veynode/cli && vn";
export const SHELL_LINE = "curl -fsSL https://veynode.com/next/install.sh | sh";
export const POWERSHELL_LINE = "irm https://veynode.com/next/install.ps1 | iex";

export function Command({ text, className = "" }: { text: string; className?: string }) {
  return (
    <div className={`cmd ${className}`}>
      <span>{text}</span>
      <button data-copy={text}>Copy</button>
    </div>
  );
}

/** The line for the computer the page is read on: `data-os` of the document says which, see routes/__root.tsx. */
export const InstallCommand = () => (
  <>
    <Command text={SHELL_LINE} className="not-windows" />
    <Command text={POWERSHELL_LINE} className="only-windows" />
  </>
);
