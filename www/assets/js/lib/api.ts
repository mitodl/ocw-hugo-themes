import { isApiSuccessful } from "./util"
import { captureException } from "@sentry/browser"
import { SearchQueryParams } from "@mitodl/course-search-utils"
import {
  buildLearnSearchUrl,
  learnResponseToSearchResults
} from "./learn_search"

export const search = async (params: SearchQueryParams) => {
  // for now
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let results: any = {}

  try {
    const response = await fetch(buildLearnSearchUrl(params), {
      headers: new Headers({ Accept: "application/json" })
    })

    if (isApiSuccessful(response.status)) {
      results = learnResponseToSearchResults(await response.json(), params)
    } else {
      const additionalData = {
        tags: {
          "search-url":      window.location.href,
          "api-status":      response?.status,
          "api-status-text": response?.statusText
        },
        level: "error",
        extra: { "Search Query Params": JSON.stringify(params) }
      }
      captureException(new Error("Search API failed"), additionalData)
      results["apiFailed"] = true
    }
  } catch (e) {
    captureException(e)
    results["apiFailed"] = true
  }

  return results
}
