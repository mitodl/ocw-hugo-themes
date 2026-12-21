import type { PostHog } from "posthog-js"
import { LEARN_SEARCH_FLAG as WWW_LEARN_SEARCH_FLAG } from "../../../www/assets/js/lib/learn_search_flag"

/**
 * Course v2 renders several copies of its search links
 * (layouts/partials/search_variants.html). CSS shows the "ocw" copy unless
 * <html data-search> names another one. PostHog flags decide which copy a
 * visitor gets.
 */
export type SearchVariant = "ocw" | "learn" | "learn-topics"

/** Links course pages to MIT Learn's search: the "learn" copy. */
export const LEARN_SEARCH_FLAG = "ocw-course-v2-learn-search"

// Set before first paint by the inline script in
// course-v2/layouts/partials/extrahead.html, which hides the Topics while it's
// present and removes it itself after a short timeout in case PostHog never
// answers. Flag answers only apply while it's present.
export const LEARN_SEARCH_PENDING_ATTRIBUTE = "data-search-pending"

/**
 * The copy for a visitor's flags. WWW_LEARN_SEARCH_FLAG runs OCW's own search
 * on MIT Learn's API, which filters by Learn's topics, so course pages list
 * those: the "learn-topics" copy. The Learn search links win when both flags
 * are on.
 */
export function searchVariantFor(flags: string[]): SearchVariant {
  if (flags.includes(LEARN_SEARCH_FLAG)) return "learn"
  if (flags.includes(WWW_LEARN_SEARCH_FLAG)) return "learn-topics"
  return "ocw"
}

export function applySearchVariant(variant: SearchVariant): void {
  const root = document.documentElement
  if (variant === "ocw") {
    root.removeAttribute("data-search")
  } else {
    root.setAttribute("data-search", variant)
  }
}

export function initLearnSearch(
  posthog: Pick<PostHog, "onFeatureFlags">
): void {
  posthog.onFeatureFlags((flags, _variants, context) => {
    const root = document.documentElement
    // Each page view picks its copy once. Once the Topics show, whether after
    // an earlier answer or the fallback timeout, a late answer would swap them
    // in view.
    if (!root.hasAttribute(LEARN_SEARCH_PENDING_ATTRIBUTE)) return
    // Keep the OCW copy when flags fail to load (e.g. blocked).
    if (!context?.errorsLoading) {
      applySearchVariant(searchVariantFor(flags))
    }
    root.removeAttribute(LEARN_SEARCH_PENDING_ATTRIBUTE)
  })
}
