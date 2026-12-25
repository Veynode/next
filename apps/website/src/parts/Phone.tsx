import type { ReactNode } from "react";

export function StatusBar() {
  return (
    <div className="top" aria-hidden="true">
      9:41
      <svg viewBox="0 0 78 14" fill="currentColor">
        <rect x="0" y="9" width="3.2" height="4" rx="1" />
        <rect x="5" y="6.5" width="3.2" height="6.5" rx="1" />
        <rect x="10" y="3.5" width="3.2" height="9.5" rx="1" />
        <rect x="15" y=".5" width="3.2" height="12.5" rx="1" />
        <path d="M33 2.2c3 0 5.800 1.200 7.900 3.200l1.500-1.600A13.600 13.600 0 0 0 33 0a13.600 13.600 0 0 0-9.400 3.800l1.500 1.600A11.400 11.400 0 0 1 33 2.200Zm0 4.300c1.900 0 3.600.7 4.900 1.900l1.500-1.600A9.300 9.300 0 0 0 33 4.300a9.300 9.300 0 0 0-6.400 2.500l1.500 1.600A7.100 7.100 0 0 1 33 6.500Zm0 4.200-3.300-.7a4.900 4.900 0 0 1 6.600 0L33 13.400Z" />
        <rect x="48.5" y=".5" width="24" height="12.5" rx="3.8" fill="none" stroke="currentColor" opacity=".4" />
        <rect x="50.3" y="2.3" width="20.4" height="8.9" rx="2.3" />
        <path d="M74.2 4.700v4.200a2.300 2.300 0 0 0 0-4.200Z" opacity=".5" />
      </svg>
    </div>
  );
}

/** A phone with something on its screen. All of it is measured by its width. */
export function Phone({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`phone ${className}`}>
      <div className="body">
        <i className="key" />
        <i className="key" />
        <i className="key" />
        <i className="key" />
        <div className="glass">
          <StatusBar />
          <div className="stack">{children}</div>
        </div>
      </div>
    </div>
  );
}
