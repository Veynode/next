/**
 * Keeps an iPhone from zooming the page, where Safari does not listen to `user-scalable=no` in the viewport tag, as
 * others do: a script for the head of ours, and for each App, as an App hears of its fingers alone.
 *
 * Two fingers: on `document`, as on `window` alone Safari may not ask (iOS 27.3). Two taps: it zooms where they press
 * nothing, whatever `touch-action` says, so the second one is taken when the first on the same spot was no click. Safari
 * has a page zoomed again that was so before it was loaded, and such a one can be zoomed out.
 */
export const NO_ZOOM = `if(navigator.maxTouchPoints>0){
const stay=(event)=>{if(visualViewport.scale<=1&&event.cancelable)event.preventDefault()}
document.addEventListener("gesturestart",stay)
let first={}
addEventListener("click",()=>{first={}},true)
document.addEventListener("touchend",(event)=>{
if(event.target===first.target&&event.timeStamp-first.timeStamp<500)stay(event)
first=event},{passive:false})}`;
