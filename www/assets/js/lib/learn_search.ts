/* eslint-disable camelcase */

/**
 * Runs the search page's course searches against MIT Learn's vector search
 * API, the one learn.mit.edu's own search page uses.
 *
 * The search page and course-search-utils were built for the open.mit.edu
 * search API: they describe a search as `SearchQueryParams` and read results
 * shaped like an Elasticsearch response of open.mit.edu documents. This module
 * turns those params into a request to Learn's vector search endpoint, and
 * turns Learn's response back into that shape, so the rest of the page is
 * unchanged.
 */
import {
  Aggregation,
  LearningResourceType,
  SearchQueryParams
} from "@mitodl/course-search-utils"

import departments from "../../../../base-theme/data/departments.json"
import { OCW_PLATFORM } from "./constants"

/**
 * Learn's vector search refuses requests past its first 1,000 results
 * (offset + limit), so the page stops loading more results there.
 */
export const LEARN_RESULT_WINDOW = 1000

/**
 * Our facet name -> Learn's filter and aggregation name. Topics are OCW's own,
 * which Learn stores for OCW courses alongside its own topic list.
 */
const COURSE_FACETS: Record<string, string> = {
  department_name:     "department",
  level:               "level",
  topics:              "ocw_topic",
  course_feature_tags: "course_feature"
}

/** We show level and department names; Learn uses codes and department numbers. */
const LEVEL_CODES: Record<string, string> = {
  Undergraduate: "undergraduate",
  Graduate:      "graduate",
  "Non-Credit":  "noncredit",
  "High School": "high_school"
}
const DEPARTMENT_NUMBERS: Record<string, string> = Object.fromEntries(
  Object.entries(departments).map(([number, { title }]) => [title, number])
)

const invert = (map: Record<string, string>) =>
  Object.fromEntries(Object.entries(map).map(([key, value]) => [value, key]))

const TO_LEARN_VALUES: Record<string, Record<string, string>> = {
  department_name: DEPARTMENT_NUMBERS,
  level:           LEVEL_CODES
}
const FROM_LEARN_VALUES: Record<string, Record<string, string>> = {
  department: invert(DEPARTMENT_NUMBERS),
  level:      invert(LEVEL_CODES)
}

/**
 * The Learn API URL for a course search. Learn's vector search has no MIT
 * course number sort, so any sort the page asks for is left out.
 */
export const buildLearnSearchUrl = (params: SearchQueryParams): string => {
  const { text, from, size, activeFacets = {}, aggregations = [] } = params
  const searchText = text?.trim()

  const query = new URLSearchParams({
    platform:      "ocw",
    resource_type: "course"
  })
  if (searchText) {
    query.append("q", searchText)
    // Keyword and meaning-based matching together, as on learn.mit.edu.
    query.append("hybrid_search", "true")
  }
  query.append("offset", String(from ?? 0))
  if (size) {
    query.append("limit", String(size))
  }

  Object.entries(activeFacets).forEach(([facet, values]) => {
    const learnName = COURSE_FACETS[facet]
    if (!learnName || !values) {
      return
    }
    values.forEach((value: string) => {
      const learnValue = TO_LEARN_VALUES[facet] ?
        TO_LEARN_VALUES[facet][value] :
        value
      if (learnValue) {
        query.append(learnName, learnValue)
      }
    })
  })

  aggregations.forEach(facet => {
    if (COURSE_FACETS[facet]) {
      query.append("aggregations", COURSE_FACETS[facet])
    }
  })

  const baseUrl = (process.env.MIT_LEARN_API_BASE_URL ?? "").replace(/\/$/, "")
  return `${baseUrl}/api/v0/vector_learning_resources_search/?${query}`
}

interface LearnBucket {
  key: string
  doc_count: number
}

interface LearnCourseNumber {
  value: string
  listing_type: string
  department: { department_id: string } | null
}

interface LearnRun {
  id: number
  slug: string | null
  published: boolean
  semester: string | null
  year: number | null
  level: { code: string; name: string }[]
  instructors: {
    first_name: string | null
    last_name: string | null
    full_name: string | null
  }[]
}

export interface LearnCourse {
  id: number
  readable_id: string
  title: string
  description: string | null
  image: { url: string } | null
  /** OCW's own topics, at every level. Learn's topics are in `topics`. */
  ocw_topics: string[] | null
  course_feature: string[] | null
  course: { course_numbers: LearnCourseNumber[] } | null
  runs: LearnRun[]
}

export interface LearnSearchResponse<Result> {
  count: number
  results: Result[]
  metadata?: {
    aggregations?: Record<string, LearnBucket[]>
    suggest?: string[]
  }
}

/**
 * Learn links OCW pages and images with absolute ocw.mit.edu URLs, where
 * open.mit.edu gave paths. Drop the OCW host so links stay on the current site
 * (QA, draft, local) and images get RESOURCE_BASE_URL as before.
 */
const toSitePath = (url: string | null | undefined): string => {
  if (!url) {
    return ""
  }
  try {
    const { hostname, pathname, search, hash } = new URL(url)
    const isOcw =
      hostname === "ocw.mit.edu" || hostname.endsWith(".ocw.mit.edu")
    return isOcw ? `${pathname}${search}${hash}` : url
  } catch {
    return url
  }
}

/**
 * Learn's descriptions are HTML; open.mit.edu's were plain text, which is what
 * the result cards show. Parsing in an inert document runs no scripts.
 */
const toPlainText = (html: string | null | undefined): string => {
  if (!html) {
    return ""
  }
  const spaced = html.replace(/<\/(p|div|li|h[1-6])>|<br\s*\/?>/gi, "$& ")
  const text =
    new DOMParser().parseFromString(spaced, "text/html").body.textContent ?? ""
  return text.replace(/\s+/g, " ").trim()
}

/** Single-digit departments sort zero-padded ("6.006" as "06.006"), as MIT orders course numbers. */
const sortableCourseNumber = (number: string) =>
  /^\d\./.test(number) ? `0${number}` : number

/**
 * The course number a result shows. As open.mit.edu did, with departments
 * selected this is the course's number in those departments (5.95J shows as
 * 18.094J under Mathematics), the lowest first when it has several.
 */
const displayedCourseNumber = (
  numbers: LearnCourseNumber[],
  departmentNumbers: string[]
): string => {
  const [inSelectedDepartment] = numbers
    .filter(
      number =>
        number.department &&
        departmentNumbers.includes(number.department.department_id)
    )
    .map(number => number.value)
    .sort((a, b) =>
      sortableCourseNumber(a) < sortableCourseNumber(b) ? -1 : 1
    )
  const primary =
    numbers.find(number => number.listing_type === "primary") ?? numbers[0]
  return inSelectedDepartment ?? primary?.value ?? ""
}

/** A Learn course as an open.mit.edu course document, with the fields lib/search.ts reads. */
const hasSlug = (run: LearnRun): run is LearnRun & { slug: string } =>
  Boolean(run.slug)

const toCourseDocument = (
  course: LearnCourse,
  departmentNumbers: string[]
) => ({
  id:                course.id,
  object_type:       LearningResourceType.Course,
  platform:          OCW_PLATFORM,
  title:             course.title,
  image_src:         toSitePath(course.image?.url),
  short_description: toPlainText(course.description),
  coursenum:         displayedCourseNumber(
    course.course?.course_numbers ?? [],
    departmentNumbers
  ),
  course_id:           course.readable_id,
  topics:              course.ocw_topics ?? [],
  course_feature_tags: course.course_feature ?? [],
  // The page links each card to a run's slug, so runs without one are left
  // out. A course with no runs left gets no link.
  runs:                course.runs.filter(hasSlug).map(run => ({
    id:          run.id,
    slug:        run.slug,
    published:   run.published,
    semester:    run.semester,
    year:        run.year,
    level:       run.level.map(level => level.name),
    instructors: run.instructors.map(
      instructor =>
        instructor.full_name ||
        [instructor.first_name, instructor.last_name].filter(Boolean).join(" ")
    )
  }))
})

const toAggregations = (
  learnAggregations: Record<string, LearnBucket[]>
): Record<string, Aggregation> =>
  Object.fromEntries(
    Object.entries(COURSE_FACETS)
      .filter(([, learnName]) => learnAggregations[learnName])
      .map(([facet, learnName]) => [
        facet,
        {
          buckets: learnAggregations[learnName].map(({ key, doc_count }) => ({
            key: FROM_LEARN_VALUES[learnName]?.[key] ?? key,
            doc_count
          }))
        }
      ])
  )

/**
 * With search text, Learn's vector search ignores offset and limit and
 * returns every match at once, so the page's pages are cut from that.
 */
const pageOfResults = (
  results: LearnCourse[],
  { from = 0, size }: SearchQueryParams
): LearnCourse[] =>
  size && results.length > size ? results.slice(from, from + size) : results

/** Learn's response in the shape of an open.mit.edu search response. */
export const learnResponseToSearchResults = (
  data: LearnSearchResponse<LearnCourse>,
  params: SearchQueryParams
) => {
  const departmentNumbers = (params.activeFacets?.department_name ?? [])
    .map(title => DEPARTMENT_NUMBERS[title])
    .filter(Boolean)
  const hits = pageOfResults(data.results, params).map(course => ({
    _source: toCourseDocument(course, departmentNumbers)
  }))

  return {
    hits:         { total: data.count, hits },
    aggregations: toAggregations(data.metadata?.aggregations ?? {}),
    suggest:      data.metadata?.suggest ?? []
  }
}
