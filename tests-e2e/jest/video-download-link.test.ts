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
const archiveUrl = "https://archive.example/video.mp4"
const videos = {
  bundled: {
    file:           "https://files.example/course/bundled.mp4",
    video_files:    { archive_url: archiveUrl },
    video_metadata: { youtube_id: "test-video" }
  },
  missing: {
    file:           "/course/missing.mp4",
    video_files:    { archive_url: archiveUrl },
    video_metadata: { youtube_id: "missing-video" }
  },
  unavailable: { file: "/course/missing.mp4" },
  archive:     {
    video_files:    { archive_url: archiveUrl },
    video_metadata: { youtube_id: " \t" }
  },
  empty: {}
}

test.each([true, false])(
  "offline playback and download links reflect the packaged files (bundle present: %s)",
  async hasBundle => {
    const source = await fs.mkdtemp(path.join(os.tmpdir(), "ocw-video-links-"))
    try {
      await fs.mkdir(path.join(source, "layouts"))
      await fs.writeFile(
        path.join(source, "layouts/index.html"),
        `{{- range $name, $params := site.Params.videos -}}
  {{- $resource := dict "Params" $params "RelPermalink" "/courses/offline/resources/video/" -}}
  {{- $download := partial "get_video_download_link.html" (dict "context" $resource "resource" $resource) -}}
  <section id="{{ $name }}" data-download="{{ $download }}">
    {{ partial "video_player.html" (dict "context" $resource "downloadLink" $download "archiveUrl" $params.video_files.archive_url "youtubeKey" $params.video_metadata.youtube_id) }}
    {{ partial "video_youtube_link.html" (dict "context" $resource "downloadLink" $download) }}
  </section>
{{- end -}}`
      )
      await fs.writeFile(
        path.join(source, "hugo.json"),
        JSON.stringify({
          baseURL:      "https://example.test/courses/offline/",
          disableKinds: ["taxonomy", "term", "RSS", "sitemap"],
          params:       { videos },
          module:       {
            mounts: [
              { source: "content", target: "content" },
              { source: "layouts", target: "layouts" },
              {
                source: path.join(repoRoot, "base-offline/layouts/partials"),
                target: "layouts/partials"
              },
              {
                source:       path.join(repoRoot, "base-theme/layouts/partials"),
                target:       "layouts/partials",
                includeFiles: [
                  "local_video_player.html",
                  "video_youtube_link_classes.html"
                ]
              }
            ]
          }
        })
      )
      if (hasBundle) {
        const bundle = path.join(source, "content/static_resources")
        await fs.mkdir(bundle, { recursive: true })
        await fs.writeFile(
          path.join(bundle, "index.md"),
          "---\nheadless: true\n---\n"
        )
        await fs.writeFile(path.join(bundle, "bundled.mp4"), "bundled video")
      }

      await execFileAsync(process.execPath, [hugoCli, "--source", source])

      const doc = new DOMParser().parseFromString(
        await fs.readFile(path.join(source, "public/index.html"), "utf8"),
        "text/html"
      )
      const outcomes = Array.from(doc.querySelectorAll("section"), section => [
        section.id,
        {
          download: section.dataset.download,
          source:
            section.querySelector("video source")?.getAttribute("src") ?? null,
          watch:
            section
              .querySelector(".video-youtube-link")
              ?.getAttribute("href") ?? null
        }
      ])
      const localUrl = "../../static_resources/bundled.mp4"
      expect(Object.fromEntries(outcomes)).toEqual({
        bundled: {
          download: hasBundle ? localUrl : archiveUrl,
          source:   hasBundle ? localUrl : null,
          watch:    hasBundle ? null : "https://www.youtube.com/watch?v=test-video"
        },
        missing: {
          download: archiveUrl,
          source:   null,
          watch:    "https://www.youtube.com/watch?v=missing-video"
        },
        unavailable: { download: "", source: null, watch: null },
        archive:     { download: archiveUrl, source: null, watch: null },
        empty:       { download: "", source: null, watch: null }
      })
      expect(doc.getElementById("archive")?.textContent?.trim()).toBe("")
      if (hasBundle) {
        expect(
          await fs.readFile(
            path.join(source, "public/static_resources/bundled.mp4"),
            "utf8"
          )
        ).toBe("bundled video")
      }
    } finally {
      await fs.rm(source, { recursive: true, force: true })
    }
  }
)
