import { twMerge } from "cn"

/**
 * In place of the package of this name, which Streamdown brings: `cn` is one with the same answers, and there already.
 * Streamdown's own rules, for `ps-` against `pl-`, are left out: we pass it no classes.
 * @public See `alias` in the web app's vite.config.ts.
 */
export const extendTailwindMerge = () => twMerge
