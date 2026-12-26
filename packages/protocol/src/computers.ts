/** Another computer of the person's account. Each may do on the other what a page here may. */
export type Computer = {
  /** Its public key. */
  id: string;
  name: string;
  online: boolean;
  /** It is only controlled: it uses no other one, so its chats cannot have their Apps. */
  controlled?: true | undefined;
};

/**
 * What these are called where one has to know which is meant: of those with the same name each has the start of its id
 * too. All of them, so that a name never comes to mean another one when a computer joins or leaves.
 */
export function distinctNames(computers: { id: string | undefined; name: string }[]): string[] {
  const times = new Map<string, number>();
  for (const { name } of computers) times.set(name.toLowerCase(), (times.get(name.toLowerCase()) ?? 0) + 1);
  return computers.map(({ id, name }) =>
    id !== undefined && times.get(name.toLowerCase())! > 1 ? `${name} (${id.slice(0, 4)})` : name,
  );
}
