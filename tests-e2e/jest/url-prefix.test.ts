import { execFile } from "node:child_process"
import * as fs from "node:fs/promises"
import * as os from "node:os"
import * as path from "node:path"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)
const repoRoot = path.resolve(__dirname, "../..")
const hugoCli = path.join(
  path.dirname(require.resolve("hugo-bin-extended")),
  "bin/cli.js"
)

const buildUrls = async (baseURL: string, urlPrefix?: string) => {
  const source = await fs.mkdtemp(path.join(os.tmpdir(), "ocw-url-prefix-"))
  try {
    await fs.mkdir(path.join(source, "layouts"))
    await fs.mkdir(path.join(source, "data"))
    await fs.writeFile(
      path.join(source, "data/course.json"),
      JSON.stringify({ site_short_id: "short-id" })
    )
    await fs.writeFile(
      path.join(source, "layouts/index.json"),
      `{{- dict
  "about" (partial "site_root_url.html" "/about")
  "home" (partial "site_root_url.html" "/")
  "relPermalink" (partial "site_root_url.html" .RelPermalink)
  "webpack" (partial "webpack_url.html" (dict "url" "/previews/pr-1/static_shared/js/www.js"))
  "resource" (partial "resource_url.html" (dict "url" "https://bucket.example/courses/foo/file.pdf"))
  "download" (partial "get_course_download_url.html" .)
  "search" (partial "get_search_url.html" (dict "key" "topic" "value" "Computer Science"))
  | jsonify -}}`
    )
    await fs.writeFile(
      path.join(source, "hugo.json"),
      JSON.stringify({
        baseURL,
        outputs:      { home: ["JSON"] },
        disableKinds: ["taxonomy", "term", "RSS", "sitemap"],
        security:     {
          funcs: { getenv: ["RESOURCE_BASE_URL", "STATIC_API_BASE_URL"] }
        },
        module: {
          mounts: [
            { source: "layouts", target: "layouts" },
            { source: "data", target: "data" },
            {
              source:       path.join(repoRoot, "base-theme/data"),
              target:       "data",
              includeFiles: "search_query_keys.json"
            },
            {
              source:       path.join(repoRoot, "course-v3/layouts/partials"),
              target:       "layouts/partials",
              includeFiles: "resource_url.html"
            },
            {
              source:       path.join(repoRoot, "course-v2/layouts/partials"),
              target:       "layouts/partials",
              includeFiles: "get_course_download_url.html"
            },
            {
              source:       path.join(repoRoot, "base-theme/layouts/partials"),
              target:       "layouts/partials",
              includeFiles: [
                "site_root_url.html",
                "webpack_url.html",
                "get_search_url.html"
              ]
            }
          ]
        }
      })
    )

    await execFileAsync(process.execPath, [hugoCli, "--source", source], {
      env: {
        ...process.env,
        HUGO_PARAMS_URLPREFIX: urlPrefix ?? "",
        RESOURCE_BASE_URL:     "https://resources.example/",
        STATIC_API_BASE_URL:   "https://static.example/"
      }
    })

    return JSON.parse(
      await fs.readFile(path.join(source, "public/index.json"), "utf8")
    )
  } finally {
    await fs.rm(source, { recursive: true, force: true })
  }
}

test("root URLs are unchanged without a prefix", async () => {
  expect(await buildUrls("/courses/foo/")).toEqual({
    about:        "/about",
    home:         "/",
    relPermalink: "/courses/foo/index.json",
    webpack:      "/previews/pr-1/static_shared/js/www.js",
    resource:     "https://resources.example/courses/foo/file.pdf",
    download:     "https://static.example/courses/foo/short-id.zip",
    search:       "/search/?t=Computer+Science"
  })
})

test("root URLs get the prefix, and URLs on other hosts do not", async () => {
  expect(
    await buildUrls("/previews/pr-1/courses/foo/", "/previews/pr-1")
  ).toEqual({
    about:        "/previews/pr-1/about",
    home:         "/previews/pr-1/",
    relPermalink: "/previews/pr-1/courses/foo/index.json",
    webpack:      "/previews/pr-1/static_shared/js/www.js",
    resource:     "https://resources.example/courses/foo/file.pdf",
    download:     "https://static.example/courses/foo/short-id.zip",
    search:       "/previews/pr-1/search/?t=Computer+Science"
  })
})

test("a fully qualified baseURL keeps its host and gets the prefix", async () => {
  expect(
    await buildUrls("https://test.example/previews/pr-1/", "/previews/pr-1")
  ).toMatchObject({
    about:   "https://test.example/previews/pr-1/about",
    home:    "https://test.example/previews/pr-1/",
    webpack: "https://test.example/previews/pr-1/static_shared/js/www.js"
  })
})
