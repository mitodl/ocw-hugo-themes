import type { PostHog } from "posthog-js"

/**
 * MIT Learn's /support page returns a 404 while this flag is off, so the
 * header's heart links to it (layouts/partials/header.html) stay hidden until
 * PostHog turns the flag on. Course v3 pages share MIT Learn's PostHog
 * project, so this is the same flag the Learn app reads.
 */
export const SUPPORT_PAGE_FLAG = "support-page"

export function initSupportLink(
  posthog: Pick<PostHog, "onFeatureFlags">
): void {
  // One link each in the desktop and mobile header.
  const links = Array.from(
    document.querySelectorAll<HTMLElement>(".mit-learn-support-button")
  )
  if (links.length === 0) return

  posthog.onFeatureFlags((flags, _variants, context) => {
    const hidden = context?.errorsLoading || !flags.includes(SUPPORT_PAGE_FLAG)
    for (const link of links) {
      link.hidden = hidden
    }
  })
}
