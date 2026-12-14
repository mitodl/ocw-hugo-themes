import type { PostHog } from "posthog-js"

/**
 * MIT Learn's /support page returns a 404 while this flag is off, so the
 * header's heart link to it (layouts/partials/header.html) stays hidden until
 * PostHog turns the flag on. Course v3 pages share MIT Learn's PostHog
 * project, so this is the same flag the Learn app reads.
 */
export const SUPPORT_PAGE_FLAG = "support-page"

export function initSupportLink(
  posthog: Pick<PostHog, "onFeatureFlags">
): void {
  const link = document.querySelector<HTMLElement>(".mit-learn-support-button")
  if (!link) return

  posthog.onFeatureFlags((flags, _variants, context) => {
    link.hidden = context?.errorsLoading || !flags.includes(SUPPORT_PAGE_FLAG)
  })
}
