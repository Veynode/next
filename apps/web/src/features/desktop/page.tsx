import { later, WaitingPage } from "../../shell/later"

/** The page of every route to a screen: see `DesktopPage`. */
export const RemoteControl = later(async () => (await import("./DesktopPage")).DesktopPage, <WaitingPage />)
