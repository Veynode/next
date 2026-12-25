import { createRouter } from "@tanstack/react-router";

import { NotFound } from "./routes/404";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => createRouter({ routeTree, defaultNotFoundComponent: NotFound });

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
