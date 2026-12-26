import { later, WaitingPage } from "../../shell/later"

/** The pages of the routes of Settings: see `SettingsPage`. */
export const SettingsPage = later(async () => (await import("./SettingsPage")).SettingsPage, <WaitingPage />)
export const SettingsPartPage = later(async () => (await import("./SettingsPage")).SettingsPartPage, <WaitingPage />)
export const ComputerSettingsPage = later(
  async () => (await import("./SettingsPage")).ComputerSettingsPage,
  <WaitingPage />,
)
