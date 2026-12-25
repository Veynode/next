/** Another computer of the person's account. Each may do on the other what a page here may. */
export type Computer = {
  /** Its public key. */
  id: string;
  name: string;
  online: boolean;
  /** It is only controlled: it uses no other one, so its chats cannot have their Apps. */
  controlled?: true | undefined;
};
