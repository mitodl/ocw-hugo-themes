import { Locator, Page } from "@playwright/test"
import { test, expect } from "../util/fixtures"
import { CoursePage, COURSE_V3_CANONICAL_DOMAIN } from "../util"
import {
  LEARN_SEARCH_FLAG,
  SearchVariant
} from "../../course-v2/assets/js/learn_search"
import { LEARN_SEARCH_FLAG as WWW_LEARN_SEARCH_FLAG } from "../../www/assets/js/lib/learn_search_flag"

/**
 * Course v2 renders each search-linked block three times (see
 * course-v2/layouts/partials/search_variants.html): an OCW copy, an MIT Learn
 * copy, and a "learn-topics" copy with OCW search links and Learn's topics.
 * CSS shows the OCW copy unless <html data-search> names another, which the
 * ocw-course-v2-learn-search and ocw-www-search-learn-api PostHog flags
 * control. Offline packages only get the OCW copy.
 */

const learnSearchUrl = (query: string) =>
  `https://${COURSE_V3_CANONICAL_DOMAIN}/search/?${query}`

const hrefsOf = (links: Locator) =>
  links.evaluateAll(elements =>
    elements.map(element => element.getAttribute("href") ?? "")
  )

/** Show a copy other than OCW's, as the flags do. */
const showCopy = (page: Page, variant: SearchVariant) =>
  page.evaluate(
    variant => document.documentElement.setAttribute("data-search", variant),
    variant
  )
const showLearnCopy = (page: Page) => showCopy(page, "learn")

const homeCopy = (page: Page, variant: SearchVariant) =>
  page.locator(`.course-detail-section > [data-search-variant="${variant}"]`)

const drawerCopy = (page: Page, variant: SearchVariant) =>
  page.locator(`#desktop-course-drawer > [data-search-variant="${variant}"]`)

const drawerTopicsCopy = (page: Page, variant: SearchVariant) =>
  page.locator(
    `#desktop-course-drawer .px-3 > [data-search-variant="${variant}"]`
  )

/** Split an OCW search link into its path and its parsed query. */
const ocwLink = (href: string | null) => {
  const url = new URL(href ?? "", "https://ocw.example/")
  return {
    path:   url.pathname,
    params: Object.fromEntries(url.searchParams)
  }
}

/** Split a Learn link into its search page and its parsed query. */
const learnLink = (href: string | null) => {
  const url = new URL(href ?? "")
  return {
    page:   `${url.origin}${url.pathname}`,
    params: Object.fromEntries(url.searchParams)
  }
}

const LEARN_TOPICS = [
  "Art, Design & Architecture",
  "Business & Management",
  "Business Analytics"
]

const topicLinksOf = (copy: Locator) =>
  copy.locator("a.course-info-topic").evaluateAll(links =>
    links.map(link => ({
      text: link.textContent?.trim() ?? "",
      href: link.getAttribute("href")
    }))
  )

const TEXT_STYLES = [
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "color",
  "text-transform"
]
const BOX_STYLES = [
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left"
]

const stylesOf = (locator: Locator, properties: string[]) =>
  locator.evaluate(
    (element, names) =>
      Object.fromEntries(
        names.map(name => [
          name,
          getComputedStyle(element).getPropertyValue(name)
        ])
      ),
    properties
  )

/**
 * Computed styles of the parts of one copy's Topics list that both copies
 * share: the heading, the list, the second topic (which has subtopics in both
 * copies) with its toggle and link, and the first visible subtopic link.
 */
const topicsStyles = async (copy: Locator) => {
  const list = copy.locator("ul.pb-2")
  const secondTopic = list.locator("> li:nth-child(2) > div.position-relative")
  return {
    heading: await stylesOf(copy.locator("h3", { hasText: "Topics" }), [
      ...TEXT_STYLES,
      ...BOX_STYLES,
      "height"
    ]),
    list:     await stylesOf(list, [...TEXT_STYLES, ...BOX_STYLES]),
    topicRow: await stylesOf(secondTopic, [...BOX_STYLES, "width", "height"]),
    toggle:   await stylesOf(secondTopic.locator("button.topic-toggle"), [
      "width",
      "height",
      "top",
      "left"
    ]),
    topicLink: await stylesOf(secondTopic.locator("a.course-info-topic"), [
      ...TEXT_STYLES,
      ...BOX_STYLES,
      "height"
    ]),
    subtopicLink: await stylesOf(
      copy.locator(".subtopic-container.show a.course-info-topic").first(),
      [...TEXT_STYLES, ...BOX_STYLES, "height"]
    )
  }
}

const INSTRUCTOR_URLS = [
  learnSearchUrl("offered_by=ocw&q=Prof.+Tester+One"),
  learnSearchUrl("offered_by=ocw&q=Dr.+Tester+Two"),
  learnSearchUrl("offered_by=ocw&q=Another+Tester+Three")
]

const DEPARTMENT_URLS = [
  learnSearchUrl("department=8&offered_by=ocw"),
  learnSearchUrl("department=6&offered_by=ocw"),
  learnSearchUrl("department=18&offered_by=ocw")
]

test.describe("Learn copy of the course info", () => {
  test.beforeEach(({ siteAlias }) => {
    test.skip(siteAlias !== "course", "Online only")
  })

  test("drawer copy links instructors, departments and level to Learn search", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("/pages/section-1", { waitUntil: "domcontentloaded" })

    const links = drawerCopy(page, "learn").locator("a[href]")
    expect(await hrefsOf(links)).toEqual([
      ...INSTRUCTOR_URLS,
      ...DEPARTMENT_URLS,
      learnSearchUrl("level=graduate&offered_by=ocw"),
      learnSearchUrl("level=undergraduate&offered_by=ocw"),
      // Not in course-v3's level map, so it passes through unchanged.
      learnSearchUrl("level=Early+Childhood&offered_by=ocw")
    ])
  })

  test("home page copy links instructors and departments to Learn search", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("", { waitUntil: "domcontentloaded" })

    const links = homeCopy(page, "learn").locator(
      "a.course-info-instructor, a.course-info-department"
    )
    expect(await hrefsOf(links)).toEqual([
      ...INSTRUCTOR_URLS,
      ...DEPARTMENT_URLS
    ])
  })

  test("the OCW copy shows by default and the Learn copy is hidden", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto()

    await expect(homeCopy(page, "ocw")).toBeVisible()
    await expect(homeCopy(page, "learn")).toBeHidden()
    await expect(homeCopy(page, "learn-topics")).toBeHidden()
  })

  test("data-search=learn on <html> shows the Learn copy instead", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("/pages/section-1")
    await showLearnCopy(page)

    await expect(drawerCopy(page, "learn")).toBeVisible()
    await expect(drawerCopy(page, "ocw")).toBeHidden()
  })
})

test.describe("Learn copy of the topics", () => {
  test.beforeEach(({ siteAlias }) => {
    test.skip(siteAlias !== "course", "Online only")
  })

  test("drawer copy lists mit_learn_topics, linked to Learn search", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("/pages/section-1", { waitUntil: "domcontentloaded" })

    const links = await topicLinksOf(drawerTopicsCopy(page, "learn"))
    expect(links.map(link => link.text)).toEqual(LEARN_TOPICS)
    expect(links.map(link => learnLink(link.href))).toEqual(
      LEARN_TOPICS.map(topic => ({
        page:   `https://${COURSE_V3_CANONICAL_DOMAIN}/search/`,
        params: { offered_by: "ocw", topic }
      }))
    )
  })

  test("home page copy lists mit_learn_topics", async ({ page, siteAlias }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("", { waitUntil: "domcontentloaded" })

    const links = await topicLinksOf(homeCopy(page, "learn"))
    expect(links.map(link => link.text)).toEqual(LEARN_TOPICS)
  })
})

/** Tests for both copies that list Learn's topics. */
const LEARN_TOPICS_COPIES: SearchVariant[] = ["learn", "learn-topics"]

for (const variant of LEARN_TOPICS_COPIES) {
  test(`a Learn topic toggle in the ${variant} copy targets a unique ID and expands its list`, async ({
    page,
    siteAlias
  }) => {
    test.skip(siteAlias !== "course", "Online only")
    const course = new CoursePage(page, siteAlias)
    await course.goto("/pages/section-1")
    await showCopy(page, variant)

    const drawer = page.locator("#desktop-course-drawer")
    const toggle = drawer.getByRole("button", {
      name: "Business & Management subtopics"
    })
    const subtopic = drawer.getByRole("link", { name: "Business Analytics" })
    await expect(toggle).toHaveAttribute("aria-expanded", "false")
    await expect(subtopic).toBeHidden()

    // A shared ID would make Bootstrap toggle the hidden lists as well.
    const target = await toggle.getAttribute("aria-controls")
    await expect(page.locator(`[id="${target}"]`)).toHaveCount(1)

    await toggle.click()
    await expect(toggle).toHaveAttribute("aria-expanded", "true")
    await expect(subtopic).toBeVisible()
  })

  const layouts = [
    {
      name:  "home page",
      route: "",
      copy:  homeCopy
    },
    {
      name:  "desktop drawer",
      route: "/pages/section-1",
      copy:  drawerTopicsCopy
    }
  ]
  for (const layout of layouts) {
    test(`the ${variant} copy's topics look like the OCW topics (${layout.name})`, async ({
      page,
      siteAlias
    }) => {
      test.skip(siteAlias !== "course", "Online only")
      await page.setViewportSize({ width: 1280, height: 900 })
      const course = new CoursePage(page, siteAlias)
      await course.goto(layout.route)

      const ocw = await topicsStyles(layout.copy(page, "ocw"))

      await showCopy(page, variant)
      const learnCopy = layout.copy(page, variant)
      // Only the second Learn topic has subtopics, and it starts collapsed.
      await learnCopy
        .getByRole("button", { name: "Business & Management subtopics" })
        .click()
      await expect(learnCopy.locator(".subtopic-container.show")).toHaveCount(1)
      const learn = await topicsStyles(learnCopy)

      expect(learn).toEqual(ocw)
    })
  }
}

test.describe("Learn-topics copy", () => {
  test.beforeEach(({ siteAlias }) => {
    test.skip(siteAlias !== "course", "Online only")
  })

  test("drawer copy links instructors, departments and level to OCW search, like the OCW copy", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("/pages/section-1", { waitUntil: "domcontentloaded" })

    const ocwHrefs = await hrefsOf(drawerCopy(page, "ocw").locator("a[href]"))
    expect(ocwHrefs.length).toBeGreaterThan(0)
    expect(
      await hrefsOf(drawerCopy(page, "learn-topics").locator("a[href]"))
    ).toEqual(ocwHrefs)
  })

  test("drawer copy lists mit_learn_topics, linked to OCW search", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("/pages/section-1", { waitUntil: "domcontentloaded" })

    const links = await topicLinksOf(drawerTopicsCopy(page, "learn-topics"))
    expect(links.map(link => link.text)).toEqual(LEARN_TOPICS)
    expect(links.map(link => ocwLink(link.href))).toEqual(
      LEARN_TOPICS.map(topic => ({ path: "/search/", params: { t: topic } }))
    )
  })

  test("home page copy lists mit_learn_topics, linked to OCW search", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("", { waitUntil: "domcontentloaded" })

    const copy = homeCopy(page, "learn-topics")
    const links = await topicLinksOf(copy)
    expect(links.map(link => link.text)).toEqual(LEARN_TOPICS)
    expect(links.map(link => ocwLink(link.href).path)).toEqual(
      LEARN_TOPICS.map(() => "/search/")
    )
    // The rest of the course info links to OCW search, as the OCW copy does.
    expect(
      await hrefsOf(
        copy.locator("a.course-info-instructor, a.course-info-department")
      )
    ).toEqual(
      await hrefsOf(
        homeCopy(page, "ocw").locator(
          "a.course-info-instructor, a.course-info-department"
        )
      )
    )
  })

  test("data-search=learn-topics on <html> shows it instead of the other copies", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("/pages/section-1")
    await showCopy(page, "learn-topics")

    await expect(drawerCopy(page, "learn-topics")).toBeVisible()
    await expect(drawerTopicsCopy(page, "learn-topics")).toBeVisible()
    for (const hidden of ["ocw", "learn"] as const) {
      await expect(drawerCopy(page, hidden)).toBeHidden()
      await expect(drawerTopicsCopy(page, hidden)).toBeHidden()
    }
  })
})

/**
 * Hrefs of the header's search links whose own computed display isn't `none`.
 * The links' own display is checked, rather than visibility, because the
 * mobile menu is collapsed and the desktop header is hidden on small screens.
 * `.search-icon { display: flex }` must not beat the hide rule.
 */
const shownSearchLinks = (header: Locator) =>
  header
    .locator("a.search-icon")
    .evaluateAll(links =>
      links
        .filter(link => getComputedStyle(link).display !== "none")
        .map(link => link.getAttribute("href"))
    )

test.describe("Learn copy with an older course_v2.css", () => {
  test.beforeEach(({ siteAlias }) => {
    test.skip(siteAlias !== "course", "Online only")
  })

  // Site builds take templates from git but the webpack manifest from S3, so
  // during a release a page can get the new markup with the previous
  // release's course_v2.css. The page's own markup must still hide a copy.
  test("the page hides the Learn copy without course_v2.css", async ({
    page,
    siteAlias
  }) => {
    await page.route("**/course_v2.css", route => route.abort())
    const course = new CoursePage(page, siteAlias)
    await course.goto()

    await expect(homeCopy(page, "ocw")).toBeVisible()
    await expect(homeCopy(page, "learn")).toBeHidden()
    await expect(homeCopy(page, "learn-topics")).toBeHidden()
    expect(await shownSearchLinks(page.locator("#desktop-header"))).toEqual([
      "/search/"
    ])
  })
})

test.describe("Learn copy of the header search icon", () => {
  test.beforeEach(({ siteAlias }) => {
    test.skip(siteAlias !== "course", "Online only")
  })

  const modes: { copy: SearchVariant; href: string }[] = [
    { copy: "ocw", href: "/search/" },
    {
      copy: "learn",
      href: `https://${COURSE_V3_CANONICAL_DOMAIN}/search/?offered_by=ocw`
    },
    { copy: "learn-topics", href: "/search/" }
  ]
  for (const mode of modes) {
    test(`with the ${mode.copy} copy each header shows one search icon, linked to ${mode.href}`, async ({
      page,
      siteAlias
    }) => {
      const course = new CoursePage(page, siteAlias)
      await course.goto("")
      if (mode.copy !== "ocw") await showCopy(page, mode.copy)

      expect(await shownSearchLinks(page.locator("#desktop-header"))).toEqual([
        mode.href
      ])
      expect(await shownSearchLinks(page.locator("#mobile-header"))).toEqual([
        mode.href
      ])
    })
  }
})

test.describe("The ocw-course-v2-learn-search and ocw-www-search-learn-api flags", () => {
  test.beforeEach(({ siteAlias }) => {
    test.skip(siteAlias !== "course", "Online only")
  })

  /**
   * Answer PostHog's onFeatureFlags with these flags on, the way
   * ask-tim-v3.spec.ts does: intercept the client course-v2.tsx assigns to
   * window.posthog and replace its onFeatureFlags.
   */
  const stubFlags = (page: Page, flags: string[]) =>
    page.addInitScript(flags => {
      type FlagsCallback = (
        flags: string[],
        variants: Record<string, string | boolean>,
        context?: { errorsLoading?: boolean }
      ) => void
      let client: unknown
      Object.defineProperty(window, "posthog", {
        configurable: true,
        get:          () => client,
        set:          (value: { onFeatureFlags: unknown }) => {
          value.onFeatureFlags = (callback: FlagsCallback) => {
            window.setTimeout(() =>
              callback(flags, {}, { errorsLoading: false })
            )
            return () => undefined
          }
          client = value
        }
      })
    }, flags)

  const cases: { name: string; flags: string[]; shown: SearchVariant }[] = [
    {
      name:  "the Learn search flag shows the Learn copy",
      flags: [LEARN_SEARCH_FLAG],
      shown: "learn"
    },
    {
      name:  "the www search flag shows the learn-topics copy",
      flags: [WWW_LEARN_SEARCH_FLAG],
      shown: "learn-topics"
    },
    {
      name:  "with both flags on, the Learn copy shows",
      flags: [WWW_LEARN_SEARCH_FLAG, LEARN_SEARCH_FLAG],
      shown: "learn"
    }
  ]
  for (const { name, flags, shown } of cases) {
    test(name, async ({ page, siteAlias }) => {
      await stubFlags(page, flags)
      const course = new CoursePage(page, siteAlias)
      await course.goto()

      await expect(homeCopy(page, shown)).toBeVisible()
      for (const hidden of (["ocw", "learn", "learn-topics"] as const).filter(
        copy => copy !== shown
      )) {
        await expect(homeCopy(page, hidden)).toBeHidden()
      }
    })
  }

  test("with both flags off, the OCW copy shows", async ({
    page,
    siteAlias
  }) => {
    await stubFlags(page, [])
    const course = new CoursePage(page, siteAlias)
    await course.goto()
    await expect(
      homeCopy(page, "ocw").locator(".course-info-topics")
    ).toHaveCSS("visibility", "visible")

    await expect(homeCopy(page, "ocw")).toBeVisible()
    await expect(homeCopy(page, "learn")).toBeHidden()
    await expect(homeCopy(page, "learn-topics")).toBeHidden()
  })

  test("without the bundle, the OCW copy shows", async ({
    page,
    siteAlias
  }) => {
    // The inline script in <head> no longer picks a copy on its own, so the
    // page falls back to OCW until learn_search.ts runs.
    await page.route("**/course_v2.js", route => route.abort())
    const course = new CoursePage(page, siteAlias)
    await course.goto()

    await expect(homeCopy(page, "ocw")).toBeVisible()
    await expect(homeCopy(page, "learn")).toBeHidden()
    await expect(homeCopy(page, "learn-topics")).toBeHidden()
  })
})

test.describe("Topics while PostHog loads", () => {
  test.beforeEach(({ siteAlias }) => {
    test.skip(siteAlias !== "course", "Online only")
  })

  // The inline script in extrahead.html shows the Topics after this long if
  // PostHog never answers.
  const FALLBACK_MS = 1500

  /**
   * Stub PostHog so it answers only when the test calls
   * window.__answerFlags(enabled), and freeze the page's clock, so neither
   * PostHog nor the fallback timer can reveal the Topics on their own.
   */
  const holdFlags = async (page: Page) => {
    await page.clock.install()
    await page.clock.pauseAt(Date.now() + 1000)
    await page.addInitScript(flag => {
      type FlagsCallback = (
        flags: string[],
        variants: Record<string, string | boolean>,
        context?: { errorsLoading?: boolean }
      ) => void
      let client: unknown
      Object.defineProperty(window, "posthog", {
        configurable: true,
        get:          () => client,
        set:          (value: { onFeatureFlags: unknown }) => {
          value.onFeatureFlags = (callback: FlagsCallback) => {
            Object.assign(window, {
              __answerFlags: (enabled: boolean) =>
                callback(enabled ? [flag] : [], {}, { errorsLoading: false })
            })
            return () => undefined
          }
          client = value
        }
      })
    }, LEARN_SEARCH_FLAG)
  }

  const topics = (page: Page) =>
    homeCopy(page, "ocw").locator(".course-info-topics")

  test("the Topics stay hidden, keeping their space, until PostHog answers", async ({
    page,
    siteAlias
  }) => {
    await holdFlags(page)
    const course = new CoursePage(page, siteAlias)
    await course.goto()
    // jQuery runs $(...) ready callbacks from a zero-delay timer, so let those
    // fire (well short of the fallback) until the bundle has subscribed.
    await page.clock.runFor(10)
    await expect
      .poll(() =>
        page.evaluate(() => typeof Reflect.get(window, "__answerFlags"))
      )
      .toBe("function")

    await expect(topics(page)).toHaveCSS("visibility", "hidden")
    const box = await topics(page).boundingBox()
    expect(box?.height).toBeGreaterThan(0)
    // Only the Topics wait; the rest of the course info shows at once.
    await expect(
      homeCopy(page, "ocw").locator(".course-info-instructor").first()
    ).toBeVisible()

    await page.evaluate(() =>
      (
        window as unknown as { __answerFlags: (on: boolean) => void }
      ).__answerFlags(false)
    )
    await expect(topics(page)).toHaveCSS("visibility", "visible")
  })

  test("the Topics show after the fallback when PostHog never answers", async ({
    page,
    siteAlias
  }) => {
    await holdFlags(page)
    const course = new CoursePage(page, siteAlias)
    await course.goto()

    await page.clock.runFor(FALLBACK_MS - 100)
    await expect(topics(page)).toHaveCSS("visibility", "hidden")
    await page.clock.runFor(100)
    await expect(topics(page)).toHaveCSS("visibility", "visible")
  })

  test("a flag that turns on after the fallback keeps the OCW copy", async ({
    page,
    siteAlias
  }) => {
    await holdFlags(page)
    const course = new CoursePage(page, siteAlias)
    await course.goto()
    await page.clock.runFor(FALLBACK_MS)
    await expect(topics(page)).toHaveCSS("visibility", "visible")
    await expect
      .poll(() =>
        page.evaluate(() => typeof Reflect.get(window, "__answerFlags"))
      )
      .toBe("function")

    await page.evaluate(() =>
      (
        window as unknown as { __answerFlags: (on: boolean) => void }
      ).__answerFlags(true)
    )

    await expect(homeCopy(page, "ocw")).toBeVisible()
    await expect(homeCopy(page, "learn")).toBeHidden()
    await expect(homeCopy(page, "learn-topics")).toBeHidden()
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-search",
      "learn"
    )
  })
})

test.describe("Learn copy without JavaScript", () => {
  test.use({ javaScriptEnabled: false })

  test("the OCW copy shows and the Learn copy is hidden", async ({
    page,
    siteAlias
  }) => {
    test.skip(siteAlias !== "course", "Online only")
    const course = new CoursePage(page, siteAlias)
    await course.goto()

    await expect(homeCopy(page, "ocw")).toBeVisible()
    await expect(homeCopy(page, "learn")).toBeHidden()
    await expect(homeCopy(page, "learn-topics")).toBeHidden()
    // Nothing would ever reveal hidden Topics without JavaScript.
    await expect(
      homeCopy(page, "ocw").locator(".course-info-topics")
    ).toHaveCSS("visibility", "visible")
  })
})

test("offline packages render only the OCW course info, without wrappers", async ({
  page,
  siteAlias
}) => {
  test.skip(siteAlias !== "course-offline", "Offline only")
  const course = new CoursePage(page, siteAlias)
  await course.goto("", { waitUntil: "domcontentloaded" })

  await expect(page.locator("[data-search-variant]")).toHaveCount(0)
  await expect(page.locator(".search-variant")).toHaveCount(0)
  await expect(
    page.locator(".course-detail-section .course-info-instructor")
  ).toHaveCount(3)
  // Offline pages never get the inline script, so their Topics never wait.
  await expect(
    page.locator(".course-detail-section .course-info-topics")
  ).toHaveCSS("visibility", "visible")
})
