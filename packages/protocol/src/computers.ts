/** Another computer with Veynode, which this one knows. Each may do on the other what a page here may. */
export type Computer = {
  /** Its public key. */
  id: string;
  name: string;
  online: boolean;
};

/** The browsers that may control this computer from anywhere, and the one that asks for it now. */
export type Browsers = {
  known: Computer[];
  /** `number`: that browser shows the same one, unless somebody is between the two. `name`: what it calls itself. */
  asking: { name: string; number: string } | null;
};
