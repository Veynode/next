export const avatarColors = [
  "#328cff",
  "#20bdb0",
  "#00c879",
  "#ffb337",
  "#ff7a18",
  "#f653b5",
  "#a576ff",
  "#18181b",
] as const
export const lookColors = ["blue", "teal", "green", "yellow", "orange", "pink", "purple", "black"] as const
export type AvatarColorName = (typeof lookColors)[number]

/** @public */
export const faceHeads = ["soft", "round", "pill", "egg", "dome", "wide", "box", "cloud"] as const
export type FaceHead = (typeof faceHeads)[number]
/** @public */
export const faceAccessories = [
  "none",
  "antenna",
  "twin",
  "sprout",
  "leaf",
  "cat",
  "beret",
  "propeller",
  "bow",
  "ears",
  "headphones",
  "glasses",
] as const
export type FaceAccessory = (typeof faceAccessories)[number]
