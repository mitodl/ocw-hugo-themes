import type { PostHog } from "posthog-js"
import { SUPPORT_PAGE_FLAG, initSupportLink } from "./support_link"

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

const supportLinks = () =>
  Array.from(
    document.querySelectorAll<HTMLAnchorElement>(".mit-learn-support-button")
  )

describe("support_link", () => {
  beforeEach(() => {
    // The header renders a desktop and a mobile layout copy, both hidden.
    document.body.innerHTML = `
      <a href="/support" class="mit-learn-support-button" hidden></a>
      <a href="/support" class="mit-learn-support-button" hidden></a>
    `
  })

  afterEach(() => {
    document.body.innerHTML = ""
  })

  test("shows every copy of the link when the flag is on", () => {
    const { posthog, sendFlags } = makePostHog()
    initSupportLink(posthog)

    sendFlags([SUPPORT_PAGE_FLAG])

    expect(supportLinks()).toHaveLength(2)
    expect(supportLinks().every(link => !link.hidden)).toBe(true)
  })

  test("keeps the link hidden when the flag is off", () => {
    const { posthog, sendFlags } = makePostHog()
    initSupportLink(posthog)

    sendFlags(["some-other-flag"])

    expect(supportLinks().every(link => link.hidden)).toBe(true)
  })

  test("keeps the link hidden when flags fail to load", () => {
    const { posthog, sendFlags } = makePostHog()
    initSupportLink(posthog)

    sendFlags([SUPPORT_PAGE_FLAG], { errorsLoading: true })

    expect(supportLinks().every(link => link.hidden)).toBe(true)
  })

  test("hides the link again when a later answer turns the flag off", () => {
    const { posthog, sendFlags } = makePostHog()
    initSupportLink(posthog)

    sendFlags([SUPPORT_PAGE_FLAG])
    sendFlags([])

    expect(supportLinks().every(link => link.hidden)).toBe(true)
  })

  test("does not ask for flags when the page has no link", () => {
    document.body.innerHTML = ""
    const { posthog } = makePostHog()

    initSupportLink(posthog)

    expect(posthog.onFeatureFlags).not.toHaveBeenCalled()
  })
})
