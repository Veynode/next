import { z } from "zod";

import { directory } from "./account";

/** What a computer hears on its line: a call, or which devices its account has now. */
export const relayNews = z.union([z.object({ call: z.string().regex(/^[\w-]{1,64}$/) }), z.object({ directory })]);
export type RelayNews = z.infer<typeof relayNews>;
