/** Whose password a form asks for, for a password manager: the person sees no field for it. */
export const Whose = ({ email }: { email: string }) => (
  <input type="text" name="email" autoComplete="username" value={email} readOnly hidden />
)

/** What is in a password field, read when the form is sent: what a password manager filled in, a page may not hear of before. */
export const passwordIn = (form: HTMLFormElement, name = "password") => new FormData(form).get(name) as string
