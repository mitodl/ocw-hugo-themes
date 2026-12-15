import { test, expect } from "@playwright/test"
import { readJsonLd, siteUrl } from "../util"

test("Collection description renders markdown and drops video embeds", async ({
  page
}) => {
  await page.goto(siteUrl("www", "collections/introductory-science-and-math/"))

  const description =
    /^Some of OCW’s most widely used courses are introductions to science and math, which together form MIT’s Science Core\.\s+Physics\s+The Physics GIR is described in the following video\.\s+Most MIT students take 8\.01SC Physics I: Classical Mechanics\.$/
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

test("Course list description renders markdown", async ({ page }) => {
  await page.goto(siteUrl("www", "course-lists/featured-courses-homepage/"))

  const description =
    /^These courses introduce principles of computer science\. Learn more in this MIT news article\.$/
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
