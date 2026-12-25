/** What a way has, and where that is said. */
type Way = string | [text: string, from: string];
export type Row = [what: string, ...ways: Way[]];

/** A table with ours first, in a box that scrolls on a phone. */
export function Ways({ label, names, rows }: { label: string; names: string[]; rows: Row[] }) {
  return (
    <div className="scroll" tabIndex={0} role="region" aria-label={label}>
      <table>
        <thead>
          <tr>
            <td style={{ background: "none" }} />
            {names.map((name) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([what, ...ways]) => (
            <tr key={what}>
              <th scope="row">{what}</th>
              {ways.map((way, n) => (
                <td key={names[n]} data-name={names[n]} className={n === 0 ? "yes" : undefined}>
                  {typeof way === "string" ? way : <a href={way[1]}>{way[0]}</a>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
