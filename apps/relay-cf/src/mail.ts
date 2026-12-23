type MailEnv = { EMAIL?: SendEmail; MAIL_FROM?: string; ORIGIN: string };

/** Mails a code. In development it is printed instead. */
export function mailer({ EMAIL, MAIL_FROM, ORIGIN }: MailEnv): (to: string, code: string) => Promise<void> {
  if (ORIGIN.startsWith("http://127.0.0.1:")) return async (to, code) => console.log(`The code for ${to} is ${code}`);
  return async (to, code) => {
    if (!EMAIL || !MAIL_FROM) throw new Error("EMAIL or MAIL_FROM is not set");
    await EMAIL.send({
      from: { name: "Veynode", email: MAIL_FROM },
      to,
      subject: `${code} is your Veynode code`,
      text: `Your code is ${code}. It works once, for ten minutes.\n\nIf you did not ask for it, somebody may have typed your address by mistake. Give the code to nobody.\n`,
    });
  };
}
