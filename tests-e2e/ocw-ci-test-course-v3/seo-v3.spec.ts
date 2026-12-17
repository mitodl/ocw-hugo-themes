import { env } from "../../env"
import { test, expect } from "../util/fixtures"
import {
  CoursePage,
  COURSE_V3_CANONICAL_DOMAIN,
  readJsonLd,
  siteUrl
} from "../util"

const CANONICAL_COURSE_URL = `https://${COURSE_V3_CANONICAL_DOMAIN}/courses/o/ocw-ci-test-course/`
const SITE_NAME = "MIT Learn"
const FALLBACK_DESCRIPTION =
  "Study subjects in depth with free MIT courses, from approachable introductions to rigorous academic materials."

test.describe("Course v3 SEO", () => {
  test("Course v3 homepage emits expected social metadata", async ({
    page,
    siteAlias
  }) => {
    const courseImageUrl = `${CANONICAL_COURSE_URL}example_jpg.jpg`
    const course = new CoursePage(page, siteAlias)

    await course.goto("/")

    const metaShareImage = page.locator('meta[property="og:image"]')
    const metaShareImageAlt = page.locator('meta[property="og:image:alt"]')
    const metaTwitterImage = page.locator('meta[name="twitter:image:src"]')
    const metaTwitterCard = page.locator('meta[name="twitter:card"]')

    await expect(metaShareImage).toHaveAttribute("content", courseImageUrl)
    await expect(metaShareImageAlt).toHaveAttribute(
      "content",
      "OCW CI Test Course"
    )
    await expect(metaTwitterImage).toHaveAttribute("content", courseImageUrl)
    await expect(metaTwitterCard).toHaveAttribute(
      "content",
      "summary_large_image"
    )
    await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute(
      "content",
      SITE_NAME
    )
    await expect(page).toHaveTitle(/ \| MIT Learn$/)
  })

  test("Course v3 pages name the OCW X account and have no keywords", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)

    for (const route of ["/", "pages/syllabus/"]) {
      await course.goto(route, { waitUntil: "domcontentloaded" })
      await expect(page.locator('meta[name="twitter:site"]')).toHaveAttribute(
        "content",
        "@mitocw"
      )
      await expect(page.locator('meta[name="keywords"]')).toHaveCount(0)
    }
  })

  test("Course v3 homepage description renders shortcodes as text", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("/")

    const description = await page
      .locator('meta[name="description"]')
      .getAttribute("content")
    expect(description).toMatch(
      /On Github at\s+https:\/\/github\.mit\.edu\/ocw-content-rc\/ocw-ci-test-course\s/
    )
    expect(description).not.toMatch(/\{\{[%<]|resource_link/)
    expect(description).not.toMatch(/\s$/)
    await expect(
      page.locator('meta[property="og:description"]')
    ).toHaveAttribute("content", description ?? "")
    expect((await readJsonLd(page)).description).toBe(description)
  })

  test("Course v3 resource list description renders shortcodes as text", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)
    await course.goto("/lists/a-resource-list")

    const description =
      /^Please refer to the syllabus to see where the “problem sets" fall in the class schedule\.$/
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      description
    )
    await expect(
      page.locator('meta[property="og:description"]')
    ).toHaveAttribute("content", description)
    expect((await readJsonLd(page)).description).toMatch(description)
  })

  test("Course v3 pages name the canonical domain as their own URL", async ({
    page,
    siteAlias
  }) => {
    test.skip(siteAlias !== "course-v3", "Online only")

    const course = new CoursePage(page, siteAlias)

    for (const route of ["/", "pages/syllabus/"]) {
      const expectedUrl = `${CANONICAL_COURSE_URL}${route.replace(/^\//, "")}`
      await course.goto(route)

      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        expectedUrl
      )
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
        "content",
        expectedUrl
      )
      expect((await readJsonLd(page)).url).toBe(expectedUrl)
    }
  })

  test("Course v3 JSON-LD names MIT Learn as publisher", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)

    for (const route of ["/", "pages/syllabus/"]) {
      await course.goto(route, { waitUntil: "domcontentloaded" })
      expect((await readJsonLd(page)).publisher).toEqual({
        "@type": "CollegeOrUniversity",
        name:    SITE_NAME,
        url:     `https://${COURSE_V3_CANONICAL_DOMAIN}`
      })
    }
  })

  test("Course v3 JSON-LD name is plain text", async ({ page, siteAlias }) => {
    const course = new CoursePage(page, siteAlias)

    // The fixture title has an apostrophe, an ampersand and double quotes.
    await course.goto("/resources/quoted_title_pdf", {
      waitUntil: "domcontentloaded"
    })
    expect((await readJsonLd(page)).name).toBe(
      `Cramer's Rule & "Inverse" Matrix Notes | OCW CI Test Course | Physics | ${SITE_NAME}`
    )
  })

  test("Course v3 pages without a description use the generic fallback copy", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)

    // example_pdf has no description in its front matter.
    await course.goto("/resources/example_pdf", {
      waitUntil: "domcontentloaded"
    })
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      FALLBACK_DESCRIPTION
    )
    expect((await readJsonLd(page)).description).toBe(FALLBACK_DESCRIPTION)
  })

  test("Course v3 JSON-LD states each page's own license", async ({
    page,
    siteAlias
  }) => {
    const course = new CoursePage(page, siteAlias)

    await course.goto("/pages/syllabus")
    expect((await readJsonLd(page)).license).toBe(
      "https://creativecommons.org/licenses/by-nc-sa/4.0/"
    )

    await course.goto("/resources/open_textbook_chapter_pdf")
    expect((await readJsonLd(page)).license).toBe(
      "https://creativecommons.org/licenses/by/4.0/"
    )

    // The reprint makes the whole course All Rights Reserved.
    for (const route of ["/resources/journal_article_reprint_pdf", "/"]) {
      await course.goto(route)
      const allRightsReserved = await readJsonLd(page)
      expect(allRightsReserved["@type"]).toBe("WebPage")
      expect(allRightsReserved).not.toHaveProperty("license")
    }
  })

  test("Course v3 sitemap lists only canonical domain URLs", async ({
    request,
    siteAlias
  }) => {
    test.skip(siteAlias !== "course-v3", "Online only")

    const response = await request.get(siteUrl(siteAlias, "sitemap.xml"))
    expect(response.ok()).toBeTruthy()

    const locs = [
      ...(await response.text()).matchAll(/<loc>(.*?)<\/loc>/g)
    ].map(match => match[1])
    expect(locs).toContain(CANONICAL_COURSE_URL)
    expect(locs.filter(loc => !loc.startsWith(CANONICAL_COURSE_URL))).toEqual(
      []
    )
  })

  test("Course v3 robots.txt allows crawling by default", async ({
    page,
    siteAlias
  }) => {
    const sitemapDomain = env.SITEMAP_DOMAIN ?
      env.SITEMAP_DOMAIN :
      "live-qa.ocw.mit.edu"
    const course = new CoursePage(page, siteAlias)

    const response = await course.goto("/robots.txt")

    expect(response?.ok()).toBeTruthy()
    await expect(page.locator("body")).toContainText(
      `Sitemap: https://${sitemapDomain}/sitemap.xml`
    )
    await expect(page.locator("body")).toContainText("Allow: /")
  })
})
