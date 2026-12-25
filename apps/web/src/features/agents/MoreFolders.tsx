import { SettingButton } from "@veynode/chat"
import { XIcon } from "lucide-react"

import type { Place } from "../../data/nodes"
import { FolderIcon } from "../../shell/FolderIcon"
import { folderName } from "./folder-name"
import { FolderPicker } from "./FolderPicker"

const RECENT = 5

type FoldersProps = {
  place: Place
  /** The one it works in first of all. */
  cwd: string
  folders: string[]
  /** Folders used before, the last one first. */
  recent: string[]
  onChange: (folders: string[]) => void
}

/** The other folders an agent works in, each with what takes it away, and a + for one more. */
export function MoreFolders({ folders, onChange, ...rest }: FoldersProps) {
  return (
    <>
      {folders.map((path) => (
        <SettingButton
          key={path}
          className="gap-1.5"
          title={path}
          aria-label={`Leave out ${folderName(path)}`}
          onClick={() => onChange(folders.filter((one) => one !== path))}
        >
          <FolderIcon place={rest.place} path={path} size={20} flat={false} />
          <span className="truncate">{folderName(path)}</span>
          <XIcon />
        </SettingButton>
      ))}
      <AddFolder {...rest} folders={folders} onChange={onChange} />
    </>
  )
}

function AddFolder({ place, cwd, folders, recent, onChange }: FoldersProps) {
  const there = [cwd, ...folders]
  return (
    <FolderPicker
      place={place}
      value={undefined}
      adds="Add a folder"
      recent={recent.filter((path) => !there.includes(path)).slice(0, RECENT)}
      onChange={(path) => path !== undefined && !there.includes(path) && onChange([...folders, path])}
    />
  )
}
