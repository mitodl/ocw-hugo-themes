/* eslint-disable camelcase */
import {
  LearningResourceType,
  SearchQueryParams
} from "@mitodl/course-search-utils"

import { COURSENUM_SORT_FIELD } from "./constants"
import {
  buildLearnSearchUrl,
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

/** A Learn course with only the fields the adapter reads. */
const learnCourse = (overrides: Partial<LearnCourse> = {}) =>
  ({
    id:             1,
    readable_id:    "5.95J+fall_2015",
    title:          "Teaching College-Level Science and Engineering",
    image:          { url: "https://ocw.mit.edu/courses/5-95j-fall-2015/cover.jpg" },
    ocw_topics:     ["Education", "Engineering"],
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
  } as LearnCourse)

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
    it("asks Learn for every OCW match of a text search, unfiltered", () => {
      const url = buildLearnSearchUrl({ text: " linear algebra " })
      const { endpoint, query } = parse(url)

      expect(endpoint).toBe(
        `${API_BASE_URL}/api/v0/vector_learning_resources_search/`
      )
      expect(Object.fromEntries(query)).toEqual({
        platform:      "ocw",
        resource_type: "course",
        q:             "linear algebra",
        hybrid_search: "true"
      })
      // Its pages, filters and counts all come from the one response
      expect(
        buildLearnSearchUrl({
          text:         "linear algebra",
          from:         20,
          size:         10,
          activeFacets: { department_name: ["Mathematics"] },
          aggregations: ["department_name"]
        })
      ).toBe(url)
    })

    it("has Learn page, filter and count when there's no search text", () => {
      const { endpoint, query } = parse(
        buildLearnSearchUrl({
          text:         "   ",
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

      expect(endpoint).toBe(
        `${API_BASE_URL}/api/v0/vector_learning_resources_search/`
      )
      expect(query.get("platform")).toBe("ocw")
      expect(query.get("resource_type")).toBe("course")
      expect(query.has("q")).toBe(false)
      expect(query.has("hybrid_search")).toBe(false)
      expect(query.get("offset")).toBe("20")
      expect(query.get("limit")).toBe("10")
      // "Music and Theater Arts" is an old open.mit.edu name with no Learn number
      expect(query.getAll("department")).toEqual(["18"])
      expect(query.getAll("level")).toEqual(["graduate", "noncredit"])
      // Topics are OCW's own, which Learn stores as OCW topics
      expect(query.getAll("ocw_topic")).toEqual([
        "Mathematics",
        "Linear Algebra"
      ])
      expect(query.has("topic")).toBe(false)
      expect(query.getAll("course_feature")).toEqual(["Lecture Videos"])
      expect(query.getAll("aggregations")).toEqual([
        "department",
        "level",
        "ocw_topic",
        "course_feature"
      ])
      // Learn's vector search has no MIT course number sort
      expect(query.has("sortby")).toBe(false)
      expect(query.has("offered_by")).toBe(false)
      expect(query.has("type")).toBe(false)
    })

    it("ignores filters for the removed Resources tab", () => {
      const { query } = parse(
        buildLearnSearchUrl({
          activeFacets: {
            type:          [LearningResourceType.ResourceFile],
            resource_type: ["Lecture Notes"]
          }
        })
      )

      expect(query.get("resource_type")).toBe("course")
      expect(query.has("content_feature_type")).toBe(false)
    })
  })

  describe("learnResponseToSearchResults", () => {
    it("leaves out runs without a slug", () => {
      const [run] = learnCourse().runs ?? []
      const results = learnResponseToSearchResults(
        {
          count:   2,
          results: [
            learnCourse({
              runs: [{ ...run, id: 8, slug: null }, run]
            }),
            learnCourse({ id: 2, runs: [{ ...run, slug: null }] })
          ]
        },
        { activeFacets: { type: [LearningResourceType.Course] } }
      )

      const [withSlug, withoutSlug] = results.hits.hits.map(hit =>
        toLearningResource(hit._source)
      )
      expect(withSlug.url).toBe("/courses/5-95j-fall-2015/")
      expect(withoutSlug.url).toBeNull()
    })

    it("handles the nulls Learn's API allows", () => {
      const [run] = learnCourse().runs ?? []
      const results = learnResponseToSearchResults(
        {
          count:   3,
          results: [
            learnCourse({ runs: null, image: null, course_feature: null }),
            learnCourse({ runs: [{ ...run, instructors: null }] }),
            learnCourse({
              course: {
                course_numbers: [
                  { value: "ES.1", listing_type: "primary", department: null }
                ]
              }
            })
          ]
        },
        { activeFacets: { department_name: ["Mathematics"] } }
      )

      const [noRuns, noInstructors, noDepartment] = results.hits.hits.map(hit =>
        toLearningResource(hit._source)
      )
      expect(noRuns.url).toBeNull()
      expect(noInstructors.instructors).toEqual([])
      expect(noDepartment.coursenum).toBe("ES.1")
    })

    it("gives a course without a level a null level, as open.mit.edu does", () => {
      const [run] = learnCourse().runs ?? []
      const results = learnResponseToSearchResults(
        {
          count:   1,
          results: [learnCourse({ runs: [{ ...run, level: [] }] })]
        },
        {}
      )

      const [course] = results.hits.hits.map(hit =>
        toLearningResource(hit._source)
      )
      expect(course.level).toBeNull()
    })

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
              level:          [{ key: "noncredit", doc_count: 2 }],
              ocw_topic:      [{ key: "Engineering", doc_count: 5 }],
              course_feature: [{ key: "Exams", doc_count: 4 }]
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
        topics:              [{ name: "Education" }, { name: "Engineering" }],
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

    it("cuts the requested page from a text search's full list of matches", () => {
      const courses = [1, 2, 3, 4, 5].map(id => learnCourse({ id }))
      const ids = (from: number, size: number) =>
        learnResponseToSearchResults(
          { count: 5, results: courses },
          { text: "algebra", from, size }
        ).hits.hits.map(hit => hit._source.id)

      expect(ids(0, 2)).toEqual([1, 2])
      expect(ids(2, 2)).toEqual([3, 4])
      expect(ids(4, 2)).toEqual([5])
      expect(ids(0, 10)).toEqual([1, 2, 3, 4, 5])
      // nothing is left past the end, even when the whole list fits one page
      expect(ids(10, 10)).toEqual([])
    })

    describe("filtering a text search", () => {
      const course = (
        id: number,
        departments: string[],
        level: string,
        ocw_topics: string[] = [],
        course_feature: string[] = []
      ) => {
        const [run] = learnCourse().runs ?? []
        const runWithLevel = { ...run, level: [{ code: level, name: level }] }
        return learnCourse({
          id,
          departments: departments.map(department_id => ({
            department_id
          })) as LearnCourse["departments"],
          // Two runs at one level still count as one course
          runs: [runWithLevel, runWithLevel] as LearnCourse["runs"],
          ocw_topics,
          course_feature
        })
      }
      const courses = [
        course(1, ["18"], "undergraduate", ["Algebra"], ["Exams"]),
        course(2, ["18", "8"], "graduate", ["Algebra", "Physics"]),
        course(3, ["8"], "undergraduate", ["Physics"], ["Exams"]),
        course(4, ["6"], "graduate")
      ]
      const search = (
        activeFacets: SearchQueryParams["activeFacets"],
        params: SearchQueryParams = {}
      ) => {
        const { hits, aggregations } = learnResponseToSearchResults(
          { count: courses.length, results: courses },
          {
            text:         "algebra",
            aggregations: [
              "department_name",
              "level",
              "topics",
              "course_feature_tags"
            ],
            activeFacets,
            ...params
          }
        )
        return {
          total:  hits.total,
          ids:    hits.hits.map(hit => hit._source.id),
          counts: Object.fromEntries(
            Object.entries(aggregations).map(([facet, { buckets }]) => [
              facet,
              Object.fromEntries(
                buckets.map(({ key, doc_count }) => [key, doc_count])
              )
            ])
          )
        }
      }

      it("counts every result when nothing is selected", () => {
        expect(search({})).toEqual({
          total:  4,
          ids:    [1, 2, 3, 4],
          counts: {
            department_name: {
              Mathematics:                                   2,
              Physics:                                       2,
              "Electrical Engineering and Computer Science": 1
            },
            level:               { Undergraduate: 2, Graduate: 2 },
            topics:              { Algebra: 2, Physics: 2 },
            course_feature_tags: { Exams: 2 }
          }
        })
      })

      it("gives as many results as the count next to each filter", () => {
        const { counts } = search({})
        Object.entries(counts).forEach(([facet, values]) =>
          Object.entries(values).forEach(([value, count]) =>
            expect([value, search({ [facet]: [value] }).total]).toEqual([
              value,
              count
            ])
          )
        )
      })

      it("matches any value of a filter, and every filter", () => {
        const eecsOrPhysics = [
          "Physics",
          "Electrical Engineering and Computer Science"
        ]
        expect(search({ department_name: eecsOrPhysics }).ids).toEqual([
          2, 3, 4
        ])
        expect(
          search({ department_name: eecsOrPhysics, level: ["Graduate"] }).ids
        ).toEqual([2, 4])
      })

      it("ignores a filter's own selection in its counts", () => {
        const { counts } = search({ department_name: ["Physics"] })
        expect(counts.department_name).toEqual(
          search({}).counts.department_name
        )
        expect(counts.level).toEqual({ Undergraduate: 1, Graduate: 1 })
        expect(counts.course_feature_tags).toEqual({ Exams: 1 })
      })

      it("pages through the filtered results", () => {
        const physics = { department_name: ["Physics"] }
        expect(search(physics, { from: 0, size: 1 })).toMatchObject({
          total: 2,
          ids:   [2]
        })
        expect(search(physics, { from: 1, size: 1 }).ids).toEqual([3])
      })

      it("gives no results when none match, and ignores unknown departments", () => {
        expect(search({ topics: ["Poetry"] })).toMatchObject({
          total: 0,
          ids:   []
        })
        expect(search({ department_name: ["Philosophy"] }).total).toBe(4)
      })
    })

    it("uses the page Learn cut when there's no search text", () => {
      const results = learnResponseToSearchResults(
        { count: 40, results: [21, 22].map(id => learnCourse({ id })) },
        { text: " ", from: 20, size: 2 }
      )

      expect(results.hits.hits.map(hit => hit._source.id)).toEqual([21, 22])
    })
  })
})
