/**
 * Loads the page anew after a script did not come. A browser does not ask for it again: Chromium not on this page, and
 * Safari not on the next one either, until something else has fetched it. Without a network the page stays as it is.
 */
export async function newPage(): Promise<never> {
  const scripts = document.querySelectorAll<HTMLLinkElement>("link[rel=modulepreload]")
  await Promise.all(Array.from(scripts, ({ href }) => fetch(href)))
  location.reload()
  return new Promise(() => {})
}
