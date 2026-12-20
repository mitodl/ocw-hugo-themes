import type { FeatureFlagsCallback } from "posthog-js"
import { LEARN_SEARCH_FLAG, shouldUseLearnSearch } from "./learn_search_flag"

const makePostHog = (enabledFlags: string[] = []) => {
  const callbacks: FeatureFlagsCallback[] = []
  const unsubscribe = jest.fn()
  return {
    posthog: {
      onFeatureFlags: jest.fn((callback: FeatureFlagsCallback) => {
        callbacks.push(callback)
        return unsubscribe
      }),
      isFeatureEnabled: jest.fn((flag: string) => enabledFlags.includes(flag))
    },
    unsubscribe,
    loadFlags: (errorsLoading = false) =>
      callbacks.forEach(callback =>
        callback(enabledFlags, {}, { errorsLoading })
      )
  }
}

describe("shouldUseLearnSearch", () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  it("is true once the flag loads as enabled", async () => {
    const { posthog, loadFlags, unsubscribe } = makePostHog([LEARN_SEARCH_FLAG])
    const result = shouldUseLearnSearch(posthog)
    loadFlags()

    expect(await result).toBe(true)
    expect(posthog.isFeatureEnabled).toHaveBeenCalledWith(LEARN_SEARCH_FLAG)
    expect(unsubscribe).toHaveBeenCalled()
  })

  it("is false when the flag is off", async () => {
    const { posthog, loadFlags } = makePostHog(["some-other-flag"])
    const result = shouldUseLearnSearch(posthog)
    loadFlags()

    expect(await result).toBe(false)
  })

  it("is false when the flags fail to load", async () => {
    const { posthog, loadFlags } = makePostHog([LEARN_SEARCH_FLAG])
    const result = shouldUseLearnSearch(posthog)
    loadFlags(true)

    expect(await result).toBe(false)
  })

  it("is false right away when PostHog isn't set up", async () => {
    // An uninitialized PostHog calls back immediately with errorsLoading.
    const unsubscribe = jest.fn()
    const posthog = {
      onFeatureFlags: jest.fn((callback: FeatureFlagsCallback) => {
        callback([], {}, { errorsLoading: true })
        return unsubscribe
      }),
      isFeatureEnabled: jest.fn()
    }

    expect(await shouldUseLearnSearch(posthog)).toBe(false)
    expect(posthog.isFeatureEnabled).not.toHaveBeenCalled()
    expect(unsubscribe).toHaveBeenCalled()
  })

  it("is false when the flags take too long, and ignores them after", async () => {
    jest.useFakeTimers()
    const { posthog, loadFlags } = makePostHog([LEARN_SEARCH_FLAG])
    const result = shouldUseLearnSearch(posthog, 1000)
    jest.advanceTimersByTime(1000)
    loadFlags()

    expect(await result).toBe(false)
  })
})
