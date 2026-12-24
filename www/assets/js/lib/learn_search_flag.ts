import type { PostHog } from "posthog-js"

/**
 * Switches the search page from open.mit.edu to MIT Learn's search API
 * (lib/learn_search.ts).
 */
export const LEARN_SEARCH_FLAG = "ocw-www-search-learn-api"

/**
 * How long to wait for PostHog's flags before showing the default search, as
 * course-v2's Learn search links do (course-v2/layouts/partials/extrahead.html).
 */
export const LEARN_SEARCH_FLAG_TIMEOUT_MS = 1500

/**
 * Whether the search page should use MIT Learn's search, once PostHog has
 * loaded its flags. False when PostHog isn't set up, its flags fail to load
 * (e.g. blocked), or they take longer than `timeoutMs`. The page picks its
 * search once, so later flag reloads are ignored.
 */
export async function shouldUseLearnSearch(
  posthog: Pick<PostHog, "onFeatureFlags" | "isFeatureEnabled">,
  timeoutMs = LEARN_SEARCH_FLAG_TIMEOUT_MS
): Promise<boolean> {
  let unsubscribe = () => undefined as void
  const learnSearch = await new Promise<boolean>(resolve => {
    const timer = setTimeout(() => resolve(false), timeoutMs)
    // PostHog calls back right away, with errorsLoading, when it isn't set up.
    unsubscribe = posthog.onFeatureFlags((_flags, _variants, context) => {
      clearTimeout(timer)
      resolve(
        !context?.errorsLoading &&
          posthog.isFeatureEnabled(LEARN_SEARCH_FLAG) === true
      )
    })
  })
  unsubscribe()
  return learnSearch
}
