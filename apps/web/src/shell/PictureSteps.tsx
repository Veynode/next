import { InstallPicture, type PictureName } from "./InstallPicture"

export type Step = [picture: PictureName | undefined, what: string, detail?: string]

/** What to do outside of Veynode, one after another, with a picture of what to press where there is one. */
export const PictureSteps = ({ steps }: { steps: Step[] }) => (
  <ol className="flex w-full flex-col gap-5">
    {steps.map(([picture, what, detail], n) => (
      <li key={what} className="flex flex-col gap-2.5">
        <div className="flex gap-3">
          <span className="grid size-6 flex-none place-items-center rounded-full bg-foreground text-sm font-semibold text-background">
            {n + 1}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{what}</span>
            {detail && <span className="block text-sm text-muted-foreground">{detail}</span>}
          </span>
        </div>
        {picture && <InstallPicture of={picture} />}
      </li>
    ))}
  </ol>
)
