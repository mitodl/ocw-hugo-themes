/* eslint-disable camelcase */

/**
 * Runs the search page's searches against MIT Learn's search API.
 *
 * The search page and course-search-utils were built for the open.mit.edu
 * search API: they describe a search as `SearchQueryParams` and read results
 * shaped like an Elasticsearch response of open.mit.edu documents. This module
 * turns those params into a request to Learn's v1 search endpoints, and turns
 * Learn's response back into that shape, so the rest of the page is unchanged.
 */
import {
  Aggregation,
  LearningResourceType,
  SearchQueryParams
} from "@mitodl/course-search-utils"

import departments from "../../../../base-theme/data/departments.json"
import { COURSENUM_SORT_FIELD, LEARN_TOPICS, OCW_PLATFORM } from "./constants"

/** Our facet name -> Learn's filter and aggregation name, per endpoint. */
const COURSE_FACETS: Record<string, string> = {
  department_name:     "department",
  level:               "level",
  topics:              "topic",
  course_feature_tags: "course_feature"
}
const RESOURCE_FACETS: Record<string, string> = {
  resource_type: "content_feature_type",
  topics:        "topic"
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

const LEARN_TOPIC_NAMES = new Set(LEARN_TOPICS)

/**
 * Learn's defaults for text searches (phrase matching, a minimum score, and
 * lower rankings for older or less complete OCW courses) find far fewer courses
 * than open.mit.edu did: 76 instead of 1,370 for "linear algebra". These
 * settings match open's any-word matching and unweighted ranking.
 */
const COURSE_TEXT_SEARCH_SETTINGS: Record<string, string> = {
  search_mode:                "hybrid",
  min_score:                  "0",
  yearly_decay_percent:       "0",
  max_incompleteness_penalty: "0"
}

const isResourceSearch = ({ activeFacets }: SearchQueryParams): boolean =>
  activeFacets?.type?.includes(LearningResourceType.ResourceFile) ?? false

/** The Learn API URL for a search: course search, or content file search on the Resources tab. */
export const buildLearnSearchUrl = (params: SearchQueryParams): string => {
  const {
    text,
    from,
    size,
    sort,
    activeFacets = {},
    aggregations = []
  } = params
  const resourceSearch = isResourceSearch(params)
  const facets = resourceSearch ? RESOURCE_FACETS : COURSE_FACETS
  const searchText = text?.trim()

  const query = new URLSearchParams({ platform: "ocw" })
  if (!resourceSearch) {
    query.append("resource_type", "course")
  }
  if (searchText) {
    query.append("q", searchText)
  }
  query.append("offset", String(from ?? 0))
  if (size) {
    query.append("limit", String(size))
  }

  Object.entries(activeFacets).forEach(([facet, values]) => {
    const learnName = facets[facet]
    if (!learnName || !values) {
      return
    }
    values.forEach((value: string) => {
      if (facet === "topics") {
        // Links from course pages still use OCW's own topic names.
        query.append(
          LEARN_TOPIC_NAMES.has(value) ? "topic" : "ocw_topic",
          value
        )
        return
      }
      const learnValue = TO_LEARN_VALUES[facet] ?
        TO_LEARN_VALUES[facet][value] :
        value
      if (learnValue) {
        query.append(learnName, learnValue)
      }
    })
  })

  aggregations.forEach(facet => {
    if (facets[facet]) {
      query.append("aggregations", facets[facet])
    }
  })

  if (resourceSearch) {
    if (!searchText) {
      // With no search text Learn's default order starts with about 200
      // untitled course files; newest first avoids them.
      query.append("sortby", "-id")
    }
  } else {
    if (sort?.field === COURSENUM_SORT_FIELD) {
      query.append(
        "sortby",
        sort.option === "desc" ? "-mitcoursenumber" : "mitcoursenumber"
      )
    }
    if (searchText) {
      Object.entries(COURSE_TEXT_SEARCH_SETTINGS).forEach(([key, value]) =>
        query.append(key, value)
      )
    }
  }

  const endpoint = resourceSearch ?
    "content_file_search" :
    "learning_resources_search"
  const baseUrl = (process.env.MIT_LEARN_API_BASE_URL ?? "").replace(/\/$/, "")
  return `${baseUrl}/api/v1/${endpoint}/?${query}`
}

interface LearnBucket {
  key: string
  doc_count: number
}

interface LearnTopic {
  name: string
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
  topics: LearnTopic[]
  course_feature: string[] | null
  course: { course_numbers: LearnCourseNumber[] } | null
  runs: LearnRun[]
}

export interface LearnContentFile {
  id: number
  title: string | null
  content_title: string | null
  description: string | null
  url: string | null
  content_type: string
  image_src: string | null
  course_number: string[] | null
  run_title: string | null
  run_slug: string | null
  topics: LearnTopic[]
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

/** Single-digit departments sort zero-padded ("6.006" as "06.006"), as in Learn's MIT course # sort. */
const sortableCourseNumber = (number: string) =>
  /^\d\./.test(number) ? `0${number}` : number

/**
 * The course number a result shows. As open.mit.edu did, with departments
 * selected this is the course's number in those departments (5.95J shows as
 * 18.094J under Mathematics), which is also what MIT course # sorts by.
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
  topics:              course.topics.map(topic => topic.name),
  course_feature_tags: course.course_feature ?? [],
  runs:                course.runs.map(run => ({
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

/** A Learn content file as an open.mit.edu resource file document. */
const toResourceDocument = (file: LearnContentFile) => ({
  id:                file.id,
  object_type:       LearningResourceType.ResourceFile,
  title:             file.title || file.content_title || "",
  content_title:     file.content_title || file.title || "",
  short_description: toPlainText(file.description),
  url:               toSitePath(file.url),
  content_type:      file.content_type,
  image_src:         toSitePath(file.image_src),
  coursenum:         file.course_number?.[0] ?? "",
  run_title:         file.run_title ?? "",
  run_slug:          file.run_slug ?? "",
  topics:            file.topics.map(topic => topic.name)
})

const toAggregations = (
  learnAggregations: Record<string, LearnBucket[]>,
  facets: Record<string, string>
): Record<string, Aggregation> =>
  Object.fromEntries(
    Object.entries(facets)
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

/** Learn's response in the shape of an open.mit.edu search response. */
export const learnResponseToSearchResults = (
  data: LearnSearchResponse<LearnCourse | LearnContentFile>,
  params: SearchQueryParams
) => {
  const resourceSearch = isResourceSearch(params)
  const departmentNumbers = (params.activeFacets?.department_name ?? [])
    .map(title => DEPARTMENT_NUMBERS[title])
    .filter(Boolean)
  const hits = resourceSearch ?
    (data.results as LearnContentFile[])
    // A few Learn content files (mostly course .md files) have no title.
      .filter(file => file.title || file.content_title)
      .map(file => ({ _source: toResourceDocument(file) })) :
    (data.results as LearnCourse[]).map(course => ({
      _source: toCourseDocument(course, departmentNumbers)
    }))

  return {
    hits:         { total: data.count, hits },
    aggregations: toAggregations(
      data.metadata?.aggregations ?? {},
      resourceSearch ? RESOURCE_FACETS : COURSE_FACETS
    ),
    suggest: data.metadata?.suggest ?? []
  }
}
