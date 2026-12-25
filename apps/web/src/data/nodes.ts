import { type Computer, distinctNames, OLDEST_PROTOCOL, type Session, yoursOf } from "@veynode/protocol"

import { type KeptChats, keptChats } from "./kept-chats"
import { onlyTalksOf } from "./kept-talks"
import type { NodeStore } from "./node"
import type { NodeView, Reach } from "./node-view"
import { unsent } from "./unsent"

/** A computer whose chats the pages show. */
export type Place = {
  /** Undefined: the one this page comes from. */
  id: string | undefined
  /** What the other computers of the account know it by. Undefined: it is in none, or has not said so. */
  device: string | undefined
  /** It uses no other computer. */
  isControlled: boolean
  /** The person sits at it. Never so on a phone, whichever computer the page comes from. */
  isHere: boolean
  /** What it is called: by the person, or else by its system. Of two called the same each has more: `distinctNames`. */
  name: string
  node: NodeStore
  view: NodeView
  /** Without the node of the one this page comes from there is no way to another one's: then it is as far as that. */
  reach: Reach
}

/** Gone for so long that nobody knows what goes on there now. */
export const isGone = ({ reach }: Pick<Place, "reach">): boolean => reach === "away" || reach === "off"

const REST = { asking: undefined, takeover: undefined, background: undefined, unseen: undefined }
const rested = new WeakMap<Session[], Session[]>()
/** Its chats without what they were doing. The same ones give the same again. */
function atRest(sessions: Session[]): Session[] {
  const known = rested.get(sessions)
  if (known) return known
  const all = sessions.map((session) =>
    session.status === "idle" && !session.background && !session.unseen
      ? session
      : { ...session, status: "idle" as const, ...REST },
  )
  rested.set(sessions, all)
  return all
}

/** Whether what is known of it is still shown: it is connected, or was until just now and is tried again. */
export const isHeld = ({ status, reach, understood }: NodeView): boolean =>
  status === "online" || (understood && (reach === "lapse" || reach === "reconnecting"))
/** The same, where another computer is reached through the one this page comes from. */
export const isPlaceHeld = ({ view, reach }: Place): boolean => isHeld({ ...view, reach })

/** Whether its screen can be shown here: the person is not in front of it, and it has one. */
export const showsDesktop = ({ isHere, view }: Place): boolean => !isHere && view.hasDesktop !== false

/** The person's own browser on that computer, when they chose it to show the pages of the tabs. */
export const yoursAt = ({ view }: Place): { id: string; name: string } | undefined =>
  view.webEngines ? yoursOf(view.webEngines, view.config.web) : undefined

/** Which of the two is too old for the other: the page, or Veynode there. Undefined while they understand each other. */
export const tooOld = ({ status, protocol }: NodeView): "page" | "computer" | undefined =>
  status !== "outdated" ? undefined : protocol < OLDEST_PROTOCOL ? "computer" : "page"

/** Whether there is a newer version than its own for this computer. One that is too old may not have looked for it yet. */
export const hasUpdate = ({ view }: Place): boolean =>
  tooOld(view) === "computer" || (view.status === "online" && view.update?.next !== undefined)

/** In place of an id, of the computer this page comes from. */
export const OWN = "main"

/** Of a computer in the address of a page. */
export const placeKey = ({ id }: Place): string => id ?? OWN

/**
 * Whether a page with this host is open on the computer it comes from. A node listens to its own computer only, so to
 * any other the page is passed on, under another name. To ask 127.0.0.1 would tell less: browsers ask the person first,
 * or refuse, and a node that answers may be another one.
 */
export const isOwnHost = (host: string): boolean => /^(localhost|127(\.\d+){3}|\[::1\])$/.test(host)

type View = {
  /** This one first, then the others it knows. A gateway's page has only these, or none. */
  places: Place[]
  /** The chats of all of them, the newest first. */
  sessions: Session[]
}

type Listener = () => void
type Connect = (computerId: string, kept: KeptChats) => NodeStore

/** This computer's node and those of the computers it knows, each with a connection of its own. */
export class Nodes {
  readonly #own: NodeStore
  readonly #connect: Connect
  readonly #isOpenHere: (() => boolean) | undefined
  readonly #others = new Map<string, { node: NodeStore; leave: () => void; isThere: boolean }>()
  readonly #listeners = new Set<Listener>()
  #started = false
  /** The others as this computer named them last. */
  #known: Computer[] | undefined
  #view: View
  /** For what is still on the page when the last computer goes. */
  readonly #nowhere: Place

  /**
   * `isOpenHere`: whether the page is open on the computer it comes from. It is asked once a page wants to know.
   * Undefined: it comes from none, and `own` is no place but only knows which there are.
   */
  constructor(own: NodeStore, connect: Connect, isOpenHere: (() => boolean) | undefined) {
    this.#own = own
    this.#connect = connect
    this.#isOpenHere = isOpenHere
    this.#view = this.#read()
    this.#nowhere = {
      id: undefined,
      device: undefined,
      isControlled: false,
      isHere: false,
      name: "",
      node: own,
      view: own.view(),
      reach: own.view().reach,
    }
  }

  /** Connects when the first page wants to know, so never while a page is built. */
  subscribe = (listener: Listener): (() => void) => {
    this.#listeners.add(listener)
    if (!this.#started) {
      this.#started = true
      this.#own.subscribe(() => this.#follow())
      // It may have answered already: the splash asks it before the first page does.
      this.#follow()
    }
    return () => this.#listeners.delete(listener)
  }
  view = (): View => this.#view

  /** Where a session is. Its id is its own on every computer. One that nobody knows is looked for here. */
  of(sessionId: string): Place {
    const { places } = this.#view
    return places.find(({ node }) => node.has(sessionId)) ?? places[0] ?? this.#nowhere
  }

  /** The computer that others know by this id: whose an App beside a chat is. */
  at = (device: string): Place | undefined => this.#view.places.find((one) => one.device === device)

  /** The others are those that this computer's node tells of. */
  #follow(): void {
    const { status, computers } = this.#own.view()
    // Not before it has said which there are.
    if (status === "online" && computers !== this.#known) {
      this.#known = computers
      const ids = computers.map(({ id }) => id)
      keptChats.only(ids)
      void onlyTalksOf([OWN, ...ids])
      void import("./app-storage").then(
        ({ onlyAppsOf }) => onlyAppsOf([OWN, ...ids]),
        () => {},
      )
      // Whoever uses this browser next has nothing to do with what was written to computers that are gone.
      if (ids.length === 0 && !this.#isOpenHere) unsent.clear()
    }
    for (const [id, { node, leave }] of this.#others) {
      if (computers.some((one) => one.id === id)) continue
      this.#others.delete(id)
      leave()
      node.end()
    }
    for (const { id, online } of computers) {
      const isThere = online && status === "online"
      const known = this.#others.get(id)
      if (known) {
        if (isThere !== known.isThere) known.node.expect(isThere)
        known.isThere = isThere
        continue
      }
      const node = this.#connect(id, keptChats.of(id))
      // One that is off is not tried every few seconds: this computer says when it is back.
      node.expect(isThere)
      let last = node.view()
      const leave = node.subscribe(() => {
        const now = node.view()
        const isNew =
          now.sessions !== last.sessions || now.folderIcons !== last.folderIcons || now.config !== last.config
        last = now
        if (isNew && now.status === "online") keptChats.keep(id, now)
        this.#tell()
      })
      this.#others.set(id, { node, isThere, leave })
    }
    this.#tell()
  }

  #tell(): void {
    this.#view = this.#read()
    for (const listener of this.#listeners) listener()
  }

  #read(): View {
    const own = this.#own.view()
    const last = this.#view?.places ?? []
    /** The same one as long as nothing of it changed: another computer's news draws nothing again. */
    const place = ({ id, device, node, isControlled }: (typeof all)[number], name: string): Place => {
      const view = node.view()
      const isHere = id === undefined && (!this.#started || this.#isOpenHere!())
      const reach = own.reach === "there" ? view.reach : own.reach
      const before = last.find((one) => one.node === node)
      return before?.view === view &&
        before.name === name &&
        before.isHere === isHere &&
        before.reach === reach &&
        before.isControlled === isControlled
        ? before
        : { id, device, isControlled, isHere, name, node, view, reach }
    }
    /** `known` is as it was when the two connected. One that is too old does not say what the person calls it. */
    const nameOf = ({ view }: NodeStore, known: string) => {
      const { config, status, name } = view()
      return config.name ?? (status === "online" ? name || known : known || name)
    }
    const all = [
      ...(this.#isOpenHere
        ? [{ id: undefined, device: own.here, name: nameOf(this.#own, own.name), node: this.#own, isControlled: false }]
        : []),
      ...own.computers.flatMap(({ id, name, controlled: isControlled = false }) => {
        const node = this.#others.get(id)?.node
        return node ? [{ id, device: id, name: nameOf(node, name), node, isControlled }] : []
      }),
    ]
    // The nodes give them the same, for the agents.
    const names = distinctNames(all.map(({ device, name }) => ({ id: device, name })))
    const places = all.map((one, i) => place(one, names[i]!))
    const sessions = places.flatMap((one) => (isGone(one) ? atRest(one.view.sessions) : one.view.sessions))
    return { places, sessions: sessions.toSorted((a, b) => b.createdAt - a.createdAt) }
  }
}
