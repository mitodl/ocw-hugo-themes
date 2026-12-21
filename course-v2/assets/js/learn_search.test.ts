import type { PostHog } from "posthog-js"
import { LEARN_SEARCH_FLAG as WWW_LEARN_SEARCH_FLAG } from "../../../www/assets/js/lib/learn_search_flag"
import {
  LEARN_SEARCH_FLAG,
  LEARN_SEARCH_PENDING_ATTRIBUTE,
  applySearchVariant,
  initLearnSearch,
  searchVariantFor
} from "./learn_search"

type FeatureFlagsCallback = Parameters<PostHog["onFeatureFlags"]>[0]

const makePostHog = () => {
  let callback: FeatureFlagsCallback | undefined
  const posthog = {
    onFeatureFlags: jest.fn((nextCallback: FeatureFlagsCallback) => {
      callback = nextCallback
      return () => undefined
    })
  }
  const sendFlags = (flags: string[], context?: { errorsLoading?: boolean }) =>
    callback?.(flags, {}, context)
  return { posthog, sendFlags }
}

const learnShown = () =>
  document.documentElement.getAttribute("data-search") === "learn"
const shownCopy = () =>
  document.documentElement.getAttribute("data-search") ?? "ocw"

describe("learn_search", () => {
  afterEach(() => {
    document.documentElement.removeAttribute("data-search")
    document.documentElement.removeAttribute(LEARN_SEARCH_PENDING_ATTRIBUTE)
  })

  test("applySearchVariant switches between the copies", () => {
    applySearchVariant("learn")
    expect(shownCopy()).toBe("learn")

    applySearchVariant("learn-topics")
    expect(shownCopy()).toBe("learn-topics")

    applySearchVariant("ocw")
    expect(document.documentElement.hasAttribute("data-search")).toBe(false)
  })

  test.each([
    { flags: [], expected: "ocw" },
    { flags: [LEARN_SEARCH_FLAG], expected: "learn" },
    { flags: [WWW_LEARN_SEARCH_FLAG], expected: "learn-topics" },
    // The Learn search links win.
    { flags: [WWW_LEARN_SEARCH_FLAG, LEARN_SEARCH_FLAG], expected: "learn" },
    { flags: ["some-other-flag"], expected: "ocw" }
  ])("searchVariantFor($flags) is $expected", ({ flags, expected }) => {
    expect(searchVariantFor(flags)).toBe(expected)
  })

  // The inline script in extrahead.html sets this before first paint.
  const startPending = () =>
    document.documentElement.setAttribute(LEARN_SEARCH_PENDING_ATTRIBUTE, "")

  test.each([
    {
      name:     "the Learn search flag",
      flags:    [LEARN_SEARCH_FLAG],
      expected: "learn"
    },
    {
      name:     "the www search flag",
      flags:    [WWW_LEARN_SEARCH_FLAG],
      expected: "learn-topics"
    },
    { name: "no flags", flags: [], expected: "ocw" }
  ])(
    "initLearnSearch shows the $expected copy for $name",
    ({ flags, expected }) => {
      startPending()
      const { posthog, sendFlags } = makePostHog()
      initLearnSearch(posthog)

      sendFlags(flags)

      expect(shownCopy()).toBe(expected)
    }
  )

  test("initLearnSearch keeps the OCW copy when flags fail to load", () => {
    startPending()
    const { posthog, sendFlags } = makePostHog()
    initLearnSearch(posthog)

    sendFlags([LEARN_SEARCH_FLAG], { errorsLoading: true })

    expect(learnShown()).toBe(false)
  })

  test("initLearnSearch ignores answers after the first", () => {
    startPending()
    const { posthog, sendFlags } = makePostHog()
    initLearnSearch(posthog)
    sendFlags([LEARN_SEARCH_FLAG])

    sendFlags([])

    expect(learnShown()).toBe(true)
  })

  test("initLearnSearch keeps the OCW copy when PostHog answers after the fallback", () => {
    // The fallback timer has already removed the pending attribute.
    const { posthog, sendFlags } = makePostHog()
    initLearnSearch(posthog)

    sendFlags([LEARN_SEARCH_FLAG])

    expect(learnShown()).toBe(false)
  })

  test.each([
    { name: "with the flag on", flags: [LEARN_SEARCH_FLAG], context: {} },
    { name: "with the flag off", flags: [], context: {} },
    {
      name:    "when flags fail to load",
      flags:   [],
      context: { errorsLoading: true }
    }
  ])(
    "initLearnSearch reveals the Topics once PostHog answers, $name",
    ({ flags, context }) => {
      startPending()
      const { posthog, sendFlags } = makePostHog()
      initLearnSearch(posthog)
      expect(
        document.documentElement.hasAttribute(LEARN_SEARCH_PENDING_ATTRIBUTE)
      ).toBe(true)

      sendFlags(flags, context)

      expect(
        document.documentElement.hasAttribute(LEARN_SEARCH_PENDING_ATTRIBUTE)
      ).toBe(false)
    }
  )
})
