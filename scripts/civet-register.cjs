const { register } = require("node:module")
const { pathToFileURL } = require("node:url")

register("@danielx/civet/esm", pathToFileURL(__filename).href, {
  data: {
    parseOptions: {
      autoLet: true,
      coffeeBooleans: true,
      coffeeComment: true,
    },
  },
})
