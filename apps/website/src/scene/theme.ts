import { $, root } from "./dom";

const THEME = "site-theme";
const savedTheme = () => {
  try {
    return localStorage.getItem(THEME);
  } catch {
    return null;
  }
};

/** The button for light and dark. `onChange`: for what does not follow by its styles. */
export function startTheme(onChange = () => {}) {
  $("#theme").addEventListener("click", () => {
    const theme = (root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark");
    try {
      localStorage.setItem(THEME, theme);
    } catch {}
    onChange();
  });
  matchMedia("(prefers-color-scheme:dark)").addEventListener("change", (e) => {
    if (savedTheme()) return;
    root.dataset.theme = e.matches ? "dark" : "light";
    onChange();
  });
}
