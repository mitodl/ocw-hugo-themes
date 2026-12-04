import posthog from "posthog-js"

declare global {
  interface Window {
    posthog?: typeof posthog
  }
}

export function initPostHog(): typeof posthog {
  const posthogEnv = process.env.POSTHOG_ENV
  const posthogEnabled = process.env.POSTHOG_ENABLED === "true"
  const posthogApiHost = process.env.POSTHOG_API_HOST
  const posthogUiHost =
    process.env.POSTHOG_UI_HOST || process.env.POSTHOG_API_HOST
  const posthogApiKey = process.env.POSTHOG_PROJECT_API_KEY

  if (posthogEnabled && posthogApiKey) {
    posthog.init(posthogApiKey, {
      api_host:                     posthogApiHost,
      ui_host:                      posthogUiHost,
      capture_pageview:             true,
      autocapture:                  true,
      opt_out_capturing_by_default: false,
      // Scope the posthog cookie to this site's exact domain. Posthog defaults
      // this to true, which sets the cookie on the root domain (e.g. mit.edu),
      // sharing it with every other site there.
      cross_subdomain_cookie:       false,
      persistence:                  "localStorage+cookie",
      // OCW never calls posthog.identify(), so "always" would create a person
      // profile for every anonymous visitor and bill each of their events as
      // an identified event.
      person_profiles:              "identified_only",
      loaded:                       function() {
        // Browsers that visited while person_profiles was "always" keep a
        // saved $epp flag, which makes PostHog keep their person profile.
        // Clear it here, before the first pageview.
        posthog.unregister("$epp")
        posthog.reloadFeatureFlags()
        console.log("PostHog loaded successfully")
      }
    })
    posthog.register({ environment: posthogEnv })
  } else if (posthogEnabled) {
    console.warn("PostHog enabled but API key is missing")
  } else {
    console.log("PostHog disabled")
  }

  return posthog
}

export function isFeatureEnabled(
  flagKey: string,
  defaultValue = false
): boolean {
  if (window.posthog && typeof window.posthog.isFeatureEnabled === "function") {
    return window.posthog.isFeatureEnabled(flagKey) ?? defaultValue
  }
  return defaultValue
}
