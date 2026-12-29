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
import type {
  CourseNumber,
  CourseResource,
  LearningResourceRun
} from "@mitodl/mit-learn-api-axios/v0"

import departments from "../../../../base-theme/data/departments.json"
import { OCW_PLATFORM } from "./constants"

/**
 * Learn's vector search refuses requests past its first 1,000 results
 * (offset + limit), so the page stops loading more results there.
 */
export const LEARN_RESULT_WINDOW = 1000

/**
 * How far below the best match a text search's results may score, as a fraction
 * of its score. Learn's default, 0.1, gives about 20-40 courses, too few to
 * filter: most filters would leave one or two.
 */
const TEXT_SEARCH_SCORE_CUTOFF_RATIO = "0.03"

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
 * Whether a search has search text. With text, Learn's vector search ignores
 * offset and limit and returns every match at once.
 */
export const hasSearchText = ({ text }: SearchQueryParams): boolean =>
  Boolean(text?.trim())

/**
 * The selected filters by Learn's names and values. Names Learn has no value
 * for, such as an old department name in a saved link, are left out.
 */
const learnFilters = ({
  activeFacets = {}
}: SearchQueryParams): Record<string, string[]> =>
  Object.fromEntries(
    Object.entries(COURSE_FACETS)
      .map(([facet, learnName]): [string, string[]] => {
        const values: string[] =
          activeFacets[facet as keyof typeof activeFacets] ?? []
        const learnValues = TO_LEARN_VALUES[facet]
        return [
          learnName,
          learnValues ?
            values.map(value => learnValues[value]).filter(Boolean) :
            values
        ]
      })
      .filter(([, values]) => values.length > 0)
  )

const learnAggregationNames = ({
  aggregations = []
}: SearchQueryParams): string[] =>
  aggregations.map(facet => COURSE_FACETS[facet]).filter(Boolean)

/**
 * The Learn API URL for a course search. A text search's URL depends only on
 * its text: its one response holds every page, and the page filters and counts
 * it (see `filterTextSearch`). Learn's vector search has no MIT course number
 * sort, so any sort the page asks for is left out.
 */
export const buildLearnSearchUrl = (params: SearchQueryParams): string => {
  const { text, from, size } = params

  const query = new URLSearchParams({
    platform:      "ocw",
    resource_type: "course"
  })
  if (text && hasSearchText(params)) {
    query.append("q", text.trim())
    // Keyword and meaning-based matching together, as on learn.mit.edu.
    query.append("hybrid_search", "true")
    query.append("score_cutoff_ratio", TEXT_SEARCH_SCORE_CUTOFF_RATIO)
  } else {
    query.append("offset", String(from ?? 0))
    if (size) {
      query.append("limit", String(size))
    }
    Object.entries(learnFilters(params)).forEach(([learnName, values]) =>
      values.forEach(value => query.append(learnName, value))
    )
    learnAggregationNames(params).forEach(learnName =>
      query.append("aggregations", learnName)
    )
  }

  const baseUrl = (process.env.MIT_LEARN_API_BASE_URL ?? "").replace(/\/$/, "")
  return `${baseUrl}/api/v0/vector_learning_resources_search/?${query}`
}

interface LearnBucket {
  key: string
  doc_count: number
}

/**
 * The generated type says every course number has a department, but Learn
 * returns null for some.
 */
type LearnCourseNumber = Omit<CourseNumber, "department"> & {
  department: CourseNumber["department"] | null
}

export type LearnCourse = Omit<CourseResource, "course"> & {
  course: { course_numbers: LearnCourseNumber[] | null }
}

/**
 * Not the generated response type: that one calls `suggest` "suggestions", and
 * its results can be any kind of resource, where we only ask for courses.
 */
export interface LearnSearchResponse {
  count: number
  results: LearnCourse[]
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

const hasSlug = (
  run: LearningResourceRun
): run is LearningResourceRun & { slug: string } => Boolean(run.slug)

/**
 * A Learn course as an open.mit.edu course document, with the fields the
 * result cards show. Course cards have no description, so it's left out.
 */
const toCourseDocument = (
  course: LearnCourse,
  departmentNumbers: string[]
) => ({
  id:          course.id,
  object_type: LearningResourceType.Course,
  platform:    OCW_PLATFORM,
  title:       course.title,
  image_src:   toSitePath(course.image?.url),
  coursenum:   displayedCourseNumber(
    course.course.course_numbers ?? [],
    departmentNumbers
  ),
  course_id:           course.readable_id,
  topics:              course.ocw_topics ?? [],
  course_feature_tags: course.course_feature ?? [],
  // The page links each card to a run's slug, so runs without one are left
  // out. A course with no runs left gets no link.
  runs:                (course.runs ?? []).filter(hasSlug).map(run => ({
    id:          run.id,
    slug:        run.slug,
    published:   run.published,
    semester:    run.semester,
    year:        run.year,
    level:       run.level.map(level => level.name),
    instructors: (run.instructors ?? []).map(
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

/** A course's values for each of Learn's filters. */
const COURSE_VALUES: Record<
  string,
  (course: LearnCourse) => string[] | null | undefined
> = {
  department: course =>
    course.departments?.map(department => department.department_id),
  level: course =>
    course.runs?.flatMap(run => run.level.map(level => level.code)),
  ocw_topic:      course => course.ocw_topics,
  course_feature: course => course.course_feature
}

const courseValues = (course: LearnCourse, learnName: string): string[] =>
  COURSE_VALUES[learnName](course) ?? []

/**
 * Filters and counts a text search's results here rather than in Learn. Learn
 * applies filters before it ranks, so a filtered text search brings in courses
 * that weren't in the unfiltered results, and the count shown next to a filter
 * wouldn't match what selecting it gives.
 *
 * Courses match any selected value of a filter, and every filter that has one.
 * Each filter's counts ignore its own selection, so its other values can still
 * be added.
 */
const filterTextSearch = (
  courses: LearnCourse[],
  params: SearchQueryParams
) => {
  const filters = Object.entries(learnFilters(params))
  const matching = (ignoredFilter?: string) =>
    courses.filter(course =>
      filters.every(
        ([learnName, selected]) =>
          learnName === ignoredFilter ||
          courseValues(course, learnName).some(value =>
            selected.includes(value)
          )
      )
    )

  const countValues = (learnName: string): LearnBucket[] => {
    const counts = new Map<string, number>()
    matching(learnName).forEach(course =>
      new Set(courseValues(course, learnName)).forEach(value =>
        counts.set(value, (counts.get(value) ?? 0) + 1)
      )
    )
    return Array.from(counts, ([key, doc_count]) => ({ key, doc_count })).sort(
      (a, b) => b.doc_count - a.doc_count || a.key.localeCompare(b.key)
    )
  }

  return {
    courses:      matching(),
    aggregations: Object.fromEntries(
      learnAggregationNames(params).map(learnName => [
        learnName,
        countValues(learnName)
      ])
    )
  }
}

/** The page's courses, with the total and counts for the whole search. */
const pageOfResults = (
  data: LearnSearchResponse,
  params: SearchQueryParams
) => {
  if (!hasSearchText(params)) {
    return {
      courses:      data.results,
      total:        data.count,
      aggregations: data.metadata?.aggregations ?? {}
    }
  }
  const { from = 0, size } = params
  const { courses, aggregations } = filterTextSearch(data.results, params)
  return {
    courses: courses.slice(from, size ? from + size : undefined),
    total:   courses.length,
    aggregations
  }
}

/** Learn's response in the shape of an open.mit.edu search response. */
export const learnResponseToSearchResults = (
  data: LearnSearchResponse,
  params: SearchQueryParams
) => {
  const departmentNumbers = learnFilters(params).department ?? []
  const { courses, total, aggregations } = pageOfResults(data, params)

  return {
    hits: {
      total,
      hits: courses.map(course => ({
        _source: toCourseDocument(course, departmentNumbers)
      }))
    },
    aggregations: toAggregations(aggregations),
    suggest:      data.metadata?.suggest ?? []
  }
}
