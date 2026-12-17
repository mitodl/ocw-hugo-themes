# ocw-ci-test-course-instructors

A minimal course that holds its instructors as its own content
(`content/instructors/*.md`) and has no instructor list in `data/course.json`.
It is built by `tests-e2e/jest/local-instructors.test.ts` to check that such a
course gets its instructors without a static API request.
