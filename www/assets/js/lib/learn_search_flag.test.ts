import realPostHog, {
  type FeatureFlagsCallback,
  type PostHog
} from "posthog-js"
import { LEARN_SEARCH_FLAG, shouldUseLearnSearch } from "./learn_search_flag"

/** A PostHog with no stored flags, which answers when `loadFlags` is called. */
const makePostHog = (enabledFlags: string[] = []) => {
  let loaded = false
  const callbacks: FeatureFlagsCallback[] = []
  const unsubscribe = jest.fn()
  return {
    posthog: {
      __loaded:       true,
      onFeatureFlags: jest.fn((callback: FeatureFlagsCallback) => {
        callbacks.push(callback)
        return unsubscribe
      }),
      isFeatureEnabled: jest.fn((flag: string) =>
        loaded ? enabledFlags.includes(flag) : undefined
      ) as jest.MockedFunction<PostHog["isFeatureEnabled"]>
    },
    unsubscribe,
    loadFlags: (errorsLoading = false) => {
      loaded = true
      callbacks.forEach(callback =>
        callback(enabledFlags, {}, { errorsLoading })
      )
    }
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

  // These two use the real library, since they rely on how it behaves before it
  // has loaded any flags. Fake timers make them fail if anything waits.
  it("is false right away when PostHog isn't set up", async () => {
    jest.useFakeTimers()

    expect(await shouldUseLearnSearch(realPostHog)).toBe(false)
  })

  it.each([true, false])(
    "uses a stored flag value (%s) without waiting for PostHog",
    async stored => {
      jest.useFakeTimers()
      const token = `token-${stored}`
      localStorage.setItem(
        `ph_${token}_posthog`,
        JSON.stringify({
          $active_feature_flags:  stored ? [LEARN_SEARCH_FLAG] : [],
          $enabled_feature_flags: { [LEARN_SEARCH_FLAG]: stored }
        })
      )
      // With a name, init() returns a new instance and leaves realPostHog alone
      const posthog = realPostHog.init(
        token,
        {
          persistence:                         "localStorage",
          advanced_disable_flags:              true,
          autocapture:                         false,
          capture_pageview:                    false,
          disable_session_recording:           true,
          disable_external_dependency_loading: true
        },
        token
      )

      expect(await shouldUseLearnSearch(posthog)).toBe(stored)
    }
  )

  it("is false when the flags take too long, and ignores them after", async () => {
    jest.useFakeTimers()
    const { posthog, loadFlags } = makePostHog([LEARN_SEARCH_FLAG])
    const result = shouldUseLearnSearch(posthog, 1000)
    jest.advanceTimersByTime(1000)
    loadFlags()

    expect(await result).toBe(false)
  })
})
