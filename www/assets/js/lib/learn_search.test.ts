/* eslint-disable camelcase */
import { LearningResourceType } from "@mitodl/course-search-utils"

import { COURSENUM_SORT_FIELD } from "./constants"
import {
  buildLearnSearchUrl,
  LearnContentFile,
  LearnCourse,
  learnResponseToSearchResults
} from "./learn_search"
import { getCoverImageUrl, searchResultToLearningResource } from "./search"
import { LearningResourceResult } from "../LearningResources"

const API_BASE_URL = "https://api.learn.example.com"

const parse = (url: string) => {
  const { origin, pathname, searchParams } = new URL(url)
  return { endpoint: `${origin}${pathname}`, query: searchParams }
}

const learnCourse = (overrides: Partial<LearnCourse> = {}): LearnCourse => ({
  id:             1,
  readable_id:    "5.95J+fall_2015",
  title:          "Teaching College-Level Science and Engineering",
  description:    "<p>How to&nbsp;teach.</p><p>Second paragraph.</p>",
  image:          { url: "https://ocw.mit.edu/courses/5-95j-fall-2015/cover.jpg" },
  topics:         [{ name: "Education & Teaching" }, { name: "Engineering" }],
  course_feature: ["Lecture Notes"],
  course:         {
    course_numbers: [
      {
        value:        "5.95J",
        listing_type: "primary",
        department:   { department_id: "5" }
      },
      {
        value:        "18.094J",
        listing_type: "cross-listed",
        department:   { department_id: "18" }
      },
      {
        value:        "2.978J",
        listing_type: "cross-listed",
        department:   { department_id: "2" }
      }
    ]
  },
  runs: [
    {
      id:          7,
      slug:        "courses/5-95j-fall-2015",
      published:   true,
      semester:    "Fall",
      year:        2015,
      level:       [{ code: "graduate", name: "Graduate" }],
      instructors: [
        {
          first_name: "Janet",
          last_name:  "Rankin",
          full_name:  "Dr. Janet Rankin"
        },
        { first_name: "Ann", last_name: "Lee", full_name: null }
      ]
    }
  ],
  ...overrides
})

const learnFile = (
  overrides: Partial<LearnContentFile> = {}
): LearnContentFile => ({
  id:            9,
  title:         "Lecture 8: Fourier Transform",
  content_title: "Lecture 8: Fourier Transform",
  description:   "<p><strong>Topics covered:</strong> transforms</p>",
  url:           "https://ocw.mit.edu/courses/res-6-007-spring-2011/resources/lecture-8/",
  content_type:  "video",
  image_src:     "https://i.ytimg.com/vi/abc/hqdefault.jpg",
  course_number: ["RES.6-007"],
  run_title:     "Signals and Systems",
  run_slug:      "courses/res-6-007-spring-2011",
  topics:        [{ name: "Engineering" }],
  ...overrides
})

const toLearningResource = (source: unknown) =>
  searchResultToLearningResource(source as LearningResourceResult)

describe("Learn search adapter", () => {
  beforeEach(() => {
    process.env.MIT_LEARN_API_BASE_URL = `${API_BASE_URL}/`
  })

  afterEach(() => {
    delete process.env.MIT_LEARN_API_BASE_URL
  })

  describe("buildLearnSearchUrl", () => {
    it("searches OCW courses with Learn's filters, counts and sort", () => {
      const { endpoint, query } = parse(
        buildLearnSearchUrl({
          text:         " linear algebra ",
          from:         20,
          size:         10,
          sort:         { field: COURSENUM_SORT_FIELD, option: "desc" },
          activeFacets: {
            type:                [LearningResourceType.Course],
            offered_by:          ["OCW"],
            department_name:     ["Mathematics", "Music and Theater Arts"],
            level:               ["Graduate", "Non-Credit"],
            topics:              ["Mathematics", "Linear Algebra"],
            course_feature_tags: ["Lecture Videos"]
          },
          aggregations: [
            "department_name",
            "level",
            "topics",
            "course_feature_tags"
          ]
        })
      )

      expect(endpoint).toBe(`${API_BASE_URL}/api/v1/learning_resources_search/`)
      expect(query.get("platform")).toBe("ocw")
      expect(query.get("resource_type")).toBe("course")
      expect(query.get("q")).toBe("linear algebra")
      expect(query.get("offset")).toBe("20")
      expect(query.get("limit")).toBe("10")
      // "Music and Theater Arts" is an old open.mit.edu name with no Learn number
      expect(query.getAll("department")).toEqual(["18"])
      expect(query.getAll("level")).toEqual(["graduate", "noncredit"])
      // Learn topics filter as topics; OCW's own topic names (older links) as OCW topics
      expect(query.getAll("topic")).toEqual(["Mathematics"])
      expect(query.getAll("ocw_topic")).toEqual(["Linear Algebra"])
      expect(query.getAll("course_feature")).toEqual(["Lecture Videos"])
      expect(query.getAll("aggregations")).toEqual([
        "department",
        "level",
        "topic",
        "course_feature"
      ])
      expect(query.get("sortby")).toBe("-mitcoursenumber")
      expect(query.get("search_mode")).toBe("best_fields")
      expect(query.get("min_score")).toBe("0")
      expect(query.get("yearly_decay_percent")).toBe("0")
      expect(query.get("max_incompleteness_penalty")).toBe("0")
      expect(query.has("offered_by")).toBe(false)
      expect(query.has("type")).toBe(false)
    })

    it("leaves out the text settings and unsupported sorts when there's no text", () => {
      const { query } = parse(
        buildLearnSearchUrl({
          text:         "   ",
          from:         0,
          size:         50,
          sort:         { field: "runs.best_start_date", option: "desc" },
          activeFacets: { type: [LearningResourceType.Course] }
        })
      )

      expect(query.has("q")).toBe(false)
      expect(query.has("sortby")).toBe(false)
      expect(query.has("search_mode")).toBe(false)
      expect(query.get("limit")).toBe("50")
    })

    it("searches content files on the Resources tab", () => {
      const { endpoint, query } = parse(
        buildLearnSearchUrl({
          text:         "fourier",
          from:         0,
          size:         10,
          sort:         { field: COURSENUM_SORT_FIELD, option: "asc" },
          activeFacets: {
            type:          [LearningResourceType.ResourceFile],
            offered_by:    ["OCW"],
            resource_type: ["Lecture Notes"],
            topics:        ["Mathematics"]
          },
          aggregations: ["resource_type", "topics"]
        })
      )

      expect(endpoint).toBe(`${API_BASE_URL}/api/v1/content_file_search/`)
      expect(query.get("platform")).toBe("ocw")
      expect(query.get("q")).toBe("fourier")
      expect(query.has("resource_type")).toBe(false)
      expect(query.getAll("content_feature_type")).toEqual(["Lecture Notes"])
      expect(query.getAll("topic")).toEqual(["Mathematics"])
      expect(query.getAll("aggregations")).toEqual([
        "content_feature_type",
        "topic"
      ])
      // content_file_search rejects the course text settings and sorts
      expect(query.has("sortby")).toBe(false)
      expect(query.has("search_mode")).toBe(false)
    })

    it("lists the newest files first when browsing resources without text", () => {
      const { query } = parse(
        buildLearnSearchUrl({
          activeFacets: { type: [LearningResourceType.ResourceFile] }
        })
      )

      expect(query.get("sortby")).toBe("-id")
    })
  })

  describe("learnResponseToSearchResults", () => {
    it("returns courses, counts and suggestions in the open.mit.edu shape", () => {
      const results = learnResponseToSearchResults(
        {
          count:    42,
          results:  [learnCourse()],
          metadata: {
            aggregations: {
              department: [
                { key: "18", doc_count: 3 },
                { key: "21M", doc_count: 1 }
              ],
              level:                [{ key: "noncredit", doc_count: 2 }],
              topic:                [{ key: "Engineering", doc_count: 5 }],
              course_feature:       [{ key: "Exams", doc_count: 4 }],
              content_feature_type: [{ key: "Readings", doc_count: 1 }]
            },
            suggest: ["engineering"]
          }
        },
        { activeFacets: { type: [LearningResourceType.Course] } }
      )

      expect(results.hits.total).toBe(42)
      expect(results.suggest).toEqual(["engineering"])
      expect(results.aggregations).toEqual({
        department_name: {
          buckets: [
            { key: "Mathematics", doc_count: 3 },
            { key: "Music", doc_count: 1 }
          ]
        },
        level:               { buckets: [{ key: "Non-Credit", doc_count: 2 }] },
        topics:              { buckets: [{ key: "Engineering", doc_count: 5 }] },
        course_feature_tags: { buckets: [{ key: "Exams", doc_count: 4 }] }
      })

      const course = toLearningResource(results.hits.hits[0]._source)
      expect(course).toMatchObject({
        id:                  1,
        title:               "Teaching College-Level Science and Engineering",
        object_type:         LearningResourceType.Course,
        url:                 "/courses/5-95j-fall-2015/",
        coursenum:           "5.95J",
        level:               ["Graduate"],
        instructors:         ["Dr. Janet Rankin", "Ann Lee"],
        topics:              [{ name: "Education & Teaching" }, { name: "Engineering" }],
        description:         "How to teach. Second paragraph.",
        course_feature_tags: ["Lecture Notes"]
      })
      expect(getCoverImageUrl(course)).toBe(
        "http://resources-galore.example.com/courses/5-95j-fall-2015/cover.jpg"
      )
    })

    it("shows a course's number in the selected departments", () => {
      const coursenum = (department_name: string[]) =>
        learnResponseToSearchResults(
          { count: 1, results: [learnCourse()] },
          {
            activeFacets: {
              type: [LearningResourceType.Course],
              department_name
            }
          }
        ).hits.hits[0]._source.coursenum

      expect(coursenum(["Mathematics"])).toBe("18.094J")
      // single-digit departments sort first, as in the MIT course # sort
      expect(coursenum(["Mathematics", "Mechanical Engineering"])).toBe(
        "2.978J"
      )
      expect(coursenum(["Physics"])).toBe("5.95J")
    })

    it("returns resources in the open.mit.edu shape, skipping untitled files", () => {
      const results = learnResponseToSearchResults(
        {
          count:   3,
          results: [
            learnFile(),
            learnFile({ id: 10, title: null, content_title: null }),
            learnFile({
              id:           11,
              title:        "Syllabus",
              content_type: "page",
              url:          "https://live-qa.ocw.mit.edu/courses/res-6-007-spring-2011/pages/syllabus/",
              image_src:    null
            })
          ],
          metadata: {
            aggregations: {
              content_feature_type: [{ key: "Lecture Videos", doc_count: 3 }],
              topic:                [{ key: "Engineering", doc_count: 3 }]
            }
          }
        },
        { activeFacets: { type: [LearningResourceType.ResourceFile] } }
      )

      expect(results.suggest).toEqual([])
      expect(results.aggregations).toEqual({
        resource_type: { buckets: [{ key: "Lecture Videos", doc_count: 3 }] },
        topics:        { buckets: [{ key: "Engineering", doc_count: 3 }] }
      })
      const [video, page] = results.hits.hits.map(hit =>
        toLearningResource(hit._source)
      )
      expect(results.hits.hits).toHaveLength(2)
      expect(video).toMatchObject({
        object_type:   LearningResourceType.ResourceFile,
        content_title: "Lecture 8: Fourier Transform",
        url:           "/courses/res-6-007-spring-2011/resources/lecture-8/",
        image_src:     "https://i.ytimg.com/vi/abc/hqdefault.jpg",
        coursenum:     "RES.6-007",
        run_title:     "Signals and Systems",
        run_slug:      "courses/res-6-007-spring-2011",
        content_type:  "video",
        description:   "Topics covered: transforms",
        topics:        [{ name: "Engineering" }]
      })
      expect(page.url).toBe("/courses/res-6-007-spring-2011/pages/syllabus/")
    })
  })
})
