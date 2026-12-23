/**
 * Keeps two fingers from zooming the page: a script for the head of ours, and for each App, on which they would zoom the
 * page around it. What has a zoom of its own, such as a picture, has `touch-action: none`.
 *
 * iOS listens to nothing but `touch-action` (27.3), and on every element, as whatever scrolls starts anew with all. The
 * rule is the first layer, so any other counts more. A page that is zoomed all the same, as Safari does when it was so
 * before it was loaded again, goes without: else it could never be zoomed out. And Safari takes two fingers that may not
 * zoom for a tap, and would press what is under them.
 */
export const NO_ZOOM = `{const style=document.createElement("style")
style.textContent="@layer{*{touch-action:pan-x pan-y}}"
document.head.prepend(style)
visualViewport.addEventListener("resize",()=>{
style.disabled=visualViewport.width<document.documentElement.clientWidth-1})
let fingers=0
addEventListener("touchstart",(event)=>{fingers=event.touches.length},{capture:true,passive:true})
addEventListener("touchend",(event)=>{if(fingers>1&&event.cancelable)event.preventDefault()},{capture:true,passive:false})}`;
