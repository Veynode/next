import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"

import { Logo } from "./Logo"
import { SPLASH_LOGO } from "./Splash"
import { PAPER } from "./theme"

/** The logo as a picture. */
async function drawLogo(): Promise<HTMLImageElement> {
  const place = document.createElement("div")
  const root = createRoot(place)
  flushSync(() => root.render(<Logo size={SPLASH_LOGO} />))
  const picture = new Image()
  picture.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(place.firstElementChild!))}`
  root.unmount()
  await picture.decode()
  return picture
}

/**
 * What an iPhone shows while an app on its home screen starts, else an empty screen: the logo as it is in the Splash, on
 * the same paper. It takes only a picture that has exactly the size of its screen, one for each way it is held, and
 * reads them when the person adds the page to the home screen. So the page draws them for the phone it is on, in the
 * theme it has.
 */
export async function offerLaunchImages(): Promise<void> {
  // Only on iOS it is `false`: this is a tab there, and not yet the app.
  if ((navigator as { standalone?: boolean }).standalone !== false) return
  const logo = await drawLogo()
  const canvas = document.createElement("canvas")
  const context = canvas.getContext("2d")!
  const paper = PAPER[document.documentElement.classList.contains("dark") ? "dark" : "light"]
  // iOS gives the screen as it is held upright, however it is held.
  const short = Math.min(screen.width, screen.height)
  const long = Math.max(screen.width, screen.height)
  for (const [orientation, width, height] of [
    ["portrait", short, long] as const,
    ["landscape", long, short] as const,
  ]) {
    canvas.width = width * devicePixelRatio
    canvas.height = height * devicePixelRatio
    context.scale(devicePixelRatio, devicePixelRatio)
    context.fillStyle = paper
    context.fillRect(0, 0, width, height)
    context.drawImage(logo, (width - SPLASH_LOGO) / 2, (height - SPLASH_LOGO) / 2, SPLASH_LOGO, SPLASH_LOGO)
    const link = document.createElement("link")
    link.rel = "apple-touch-startup-image"
    link.media = `(orientation: ${orientation})`
    link.href = canvas.toDataURL()
    document.head.append(link)
  }
}
