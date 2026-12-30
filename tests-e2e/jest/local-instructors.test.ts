import * as fs from "node:fs"
import * as path from "node:path"
import { IncomingMessage, ServerResponse } from "node:http"
import LocalOCW from "../LocalOcw"
import { TEST_SITES, TestSiteAlias } from "../util/test_sites"

/**
 * A course that holds its instructors as content must build from that content
 * alone: in the order each instructor's `order` value gives, with no request
 * to the static API and no page written per instructor.
 */
describe("Course with instructors as its own content", () => {
  const tmp = path.join(__dirname, "tmp-local-instructors")
  const ocw = new LocalOCW({ rootDestinationDir: tmp, fixturesPort: 4323 })
  let instructorRequests: string[] = []

  beforeAll(async () => {
    await ocw.fixturesServer.listen()
    ocw.fixturesServer.patchHandler(
      (req: IncomingMessage, res: ServerResponse) => {
        if (req.url?.includes("/instructors/")) {
          instructorRequests.push(req.url)
          res.writeHead(500)
          res.end()
        }
      }
    )
  })

  beforeEach(async () => {
    instructorRequests = []
    await fs.promises.rm(tmp, { recursive: true, force: true })
  })

  afterAll(async () => {
    ocw.fixturesServer.close()
    await fs.promises.rm(tmp, { recursive: true, force: true })
  })

  test.each<TestSiteAlias>(["course-instructors", "course-v3-instructors"])(
    "%s builds its instructors from content, in order",
    async alias => {
      await ocw.buildSite(alias)
      const dest = path.join(tmp, TEST_SITES[alias].basePath)

      const data = JSON.parse(
        fs.readFileSync(path.join(dest, "data.json"), "utf-8")
      )
      // Ordered by `order`, given as a number or a string. Those with none,
      // or with a value that is not a whole number, come last, by title.
      expect(
        data.instructors.map(
          (instructor: { title: string }) => instructor.title
        )
      ).toEqual([
        "Zero First",
        "Dr. Lead Person",
        "Prof. Zed Alpha",
        "Ten Padded",
        "Also Unordered",
        "Bad Order",
        "List Order",
        "No Order"
      ])
      expect(data.instructors[1]).toMatchObject({
        first_name:     "Lead",
        last_name:      "Person",
        middle_initial: "Q.",
        salutation:     "Dr.",
        uid:            "11111111-aaaa-4aaa-8aaa-000000000002"
      })
      expect(data.instructors[1].url).toMatch(/Lead/)

      const home = fs.readFileSync(path.join(dest, "index.html"), "utf-8")
      expect(home.indexOf("Dr. Lead Person")).toBeGreaterThan(-1)
      expect(home.indexOf("Dr. Lead Person")).toBeLessThan(
        home.indexOf("Prof. Zed Alpha")
      )

      expect(instructorRequests).toEqual([])
      expect(fs.existsSync(path.join(dest, "instructors"))).toBe(false)
      expect(
        fs.readFileSync(path.join(dest, "sitemap.xml"), "utf-8")
      ).not.toMatch(/\/instructors\//)
    }
  )
})
