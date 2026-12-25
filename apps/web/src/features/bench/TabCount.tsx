/** How many tabs there are, as an icon: the frame that browsers on phones have for it. */
export const TabCount = ({ count }: { count: number }) => (
  <span className="grid h-[18px] min-w-[18px] place-items-center rounded-[6px] border-[1.5px] border-current px-[3px] text-[11px] leading-none font-semibold tabular-nums max-md:h-[21px] max-md:min-w-[21px] max-md:rounded-[7px] max-md:border-[1.75px] max-md:px-1 max-md:text-xs">
    {count}
  </span>
)
