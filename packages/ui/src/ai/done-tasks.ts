import type { Nodes, Root } from "mdast"

/**
 * For remark: the words of a task that is done are struck, as `~~words~~` are. CSS cannot do it alone: a line through an
 * item goes through the list under it too.
 */
export function strikeDone() {
  const strike = (node: Nodes): void => {
    if (!("children" in node)) return
    node.children.forEach(strike)
    const [words] = node.children
    if (node.type === "listItem" && node.checked && words?.type === "paragraph")
      words.children = [{ type: "delete", children: words.children }]
  }
  return (tree: Root): void => strike(tree)
}
