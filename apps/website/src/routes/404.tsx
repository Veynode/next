import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/404")({
  head: () => ({ meta: [{ title: "Not found · Veynode" }, { name: "robots", content: "noindex" }] }),
  component: NotFound,
});

/** The host sends it for every address that is not there. */
export function NotFound() {
  return (
    <main className="wrap" id="lost">
      <h1>Nothing here</h1>
      <p className="lead">This page is gone, or it never was.</p>
      <a className="btn" href="/">
        Go to veynode.com
      </a>
    </main>
  );
}
