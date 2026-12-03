import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { rootRoute } from "@/routes/root";

interface ProviderSettingsParams {
  provider: string;
}

export const providerSettingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/providers/$provider",
  params: {
    parse: (params: { provider: string }): ProviderSettingsParams => ({
      provider: params.provider,
    }),
  },
  component: lazyRouteComponent(
    () =>
      import("@/components/settings/ProviderSettingsPage").then((m) => ({
        default: function ProviderSettingsRouteComponent() {
          const { provider } = providerSettingsRoute.useParams();
          return <m.ProviderSettingsPage provider={provider} />;
        },
      })),
    "default",
  ),
});
