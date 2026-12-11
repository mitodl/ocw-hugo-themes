import { test, expect } from "../util/fixtures"
import { CoursePage, readJsonLd } from "../util"

test("Course homepage description renders shortcodes as text", async ({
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
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
    "content",
    description ?? ""
  )
  expect((await readJsonLd(page)).description).toBe(description)
})

test("Course resource list description renders shortcodes as text", async ({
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
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
    "content",
    description
  )
  expect((await readJsonLd(page)).description).toMatch(description)
})
