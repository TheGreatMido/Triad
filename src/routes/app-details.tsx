import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { rootRoute } from "./root";
import { appDetailsSearchSchema } from "./appDetailsSearchSchema";

export const appDetailsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/app-details",
  component: lazyRouteComponent(() => import("../pages/app-details")),
  validateSearch: appDetailsSearchSchema,
});
