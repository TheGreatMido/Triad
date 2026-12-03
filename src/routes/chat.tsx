import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { rootRoute } from "./root";
import { chatSearchSchema } from "./chatSearchSchema";

// Re-exported for convenience; the canonical definition (and the one the hybrid
// test harness imports, to avoid pulling in ChatPage/Monaco) lives in
// ./chatSearchSchema.
export { chatSearchSchema };

export const chatRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/chat",
  component: lazyRouteComponent(() => import("../pages/chat")),
  validateSearch: chatSearchSchema,
});
