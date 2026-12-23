/** The events of one fling come closer together than this. */
const PAUSE_MS = 120;

export interface WheelFling {
  /** Tell it of every wheel event. True: that is still the fling that was ended, and not the person. */
  heard(event: Pick<WheelEvent, "timeStamp" | "deltaY">): boolean;
  /** Ends what is left of a fling, if there is one. */
  end(): void;
  /** The area scrolls by hand again. */
  free(): void;
}

/**
 * The fling of a trackpad, whose events go on after the person has asked for another place. They cannot be refused once
 * the first was let through. So the area does not scroll by hand until they pause, turn round or get stronger again:
 * a fling only gets weaker.
 */
export function wheelFling(area: HTMLElement): WheelFling {
  let last = { at: Number.NEGATIVE_INFINITY, px: 0 };
  let least = 0;
  let stronger = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let undo: (() => void) | undefined;
  const free = (): void => {
    clearTimeout(timer);
    undo?.();
    undo = undefined;
  };
  const wait = (): void => {
    clearTimeout(timer);
    timer = setTimeout(free, PAUSE_MS);
  };
  return {
    heard({ timeStamp, deltaY }) {
      const turned = deltaY * last.px < 0;
      last = { at: timeStamp, px: deltaY };
      if (!undo) return false;
      const px = Math.abs(deltaY);
      // A busy page gets the events of some frames as one, but not time after time.
      stronger = px > 2 * least + 4 ? stronger + 1 : 0;
      least = Math.min(least, px);
      if (turned || stronger > 2) free();
      else wait();
      return undo !== undefined;
    },
    end() {
      if (undo || performance.now() - last.at > PAUSE_MS) return;
      const { style, clientWidth } = area;
      const [value, priority] = [style.getPropertyValue("overflow-y"), style.getPropertyPriority("overflow-y")];
      // The engine does the same for a finger's fling, and puts back what it found.
      if (priority !== "") return;
      style.setProperty("overflow-y", "hidden", "important");
      undo = () => style.setProperty("overflow-y", value, priority);
      // Its scrollbar took room, and all rows would get another width.
      if (area.clientWidth !== clientWidth) return free();
      least = Math.abs(last.px);
      stronger = 0;
      wait();
    },
    free,
  };
}
