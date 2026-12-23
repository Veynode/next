import { BotFace, Sticker, type FaceLook, type Mood, type StickerKind } from "@veynode/ui"

/** Who is talking: a Bot has a face; an agent is a tool, so it has a sticker and no moods. */
export type ChatSpeaker = FaceLook | { sticker: StickerKind }

export const isAgent = (speaker: ChatSpeaker): speaker is { sticker: StickerKind } => "sticker" in speaker

export function SpeakerMark({ speaker, mood, size }: { speaker: ChatSpeaker; mood: Mood; size: number }) {
  return isAgent(speaker) ? (
    <Sticker kind={speaker.sticker} size={size} />
  ) : (
    <BotFace look={speaker} mood={mood} size={size} />
  )
}
