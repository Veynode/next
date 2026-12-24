/** What an App may keep, in characters: names and texts together. */
export const MOST_STORED = 1_000_000

/**
 * Where an App has no origin, a browser throws as soon as it touches `localStorage`. So it gets one of ours before its own
 * scripts run, with what it had the last time, and the page around it is told of each change (`onStored`).
 * `sessionStorage` is there too, for as long as the App runs. Its workers have neither, as anywhere.
 */
const SCRIPT = `(kept)=>{
const area=(items,tell)=>{
const own={__proto__:null,
getItem:(key)=>items.get(String(key))??null,
setItem(key,value){
key=String(key);value=String(value)
let size=key.length+value.length
for(const [name,text] of items)if(name!==key)size+=name.length+text.length
if(size>${MOST_STORED})throw new DOMException("There is no more room","QuotaExceededError")
items.set(key,value);tell(key,value)},
removeItem(key){key=String(key);if(items.delete(key))tell(key,null)},
clear(){items.clear();tell(null,null)},
key:(at)=>[...items.keys()][at]??null}
return new Proxy({},{
get:(target,key)=>key==="length"?items.size:own[key]??items.get(key)??target[key],
set:(_,key,value)=>(own.setItem(key,value),true),
deleteProperty:(_,key)=>(own.removeItem(key),true),
has:(target,key)=>key in own||items.has(key)||key in target,
ownKeys:()=>[...items.keys()],
getOwnPropertyDescriptor:(_,key)=>items.has(key)?{value:items.get(key),writable:true,enumerable:true,configurable:true}:undefined})}
const tell=(key,value)=>parent.postMessage({jsonrpc:"2.0",method:"veynode/notifications/stored",params:{key,value}},"*")
Object.defineProperty(window,"localStorage",{value:area(new Map(kept),tell),configurable:true})
Object.defineProperty(window,"sessionStorage",{value:area(new Map(),()=>{}),configurable:true})}`

/** Its page with that storage in it. After the doctype: without one first, a browser draws a page by older rules. */
export function withStorage(html: string, stored: Record<string, string>): string {
  const start = /^(?:\s|<!--[\s\S]*?-->)*<!doctype[^>]*>/i.exec(html)?.[0] ?? ""
  // No text in it can end the script.
  const kept = JSON.stringify(Object.entries(stored)).replaceAll("<", "\\u003c")
  return `${start}<script>(${SCRIPT})(${kept})</script>${html.slice(start.length)}`
}
