const path = require("path")

// Image imports resolve to their file name in tests, where webpack would give
// the emitted URL.
module.exports = {
  /**
   * @param {string} _sourceText
   * @param {string} sourcePath
   */
  process(_sourceText, sourcePath) {
    return {
      code: `module.exports = ${JSON.stringify(path.basename(sourcePath))}`
    }
  }
}
