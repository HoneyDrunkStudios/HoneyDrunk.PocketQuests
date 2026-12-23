const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const ts = require("typescript");

// Load the app's actual registration and renderer without Metro's asset transform.
function loadAvatarModules(assetUrl) {
  for (const extension of [".ts", ".tsx"]) {
    require.extensions[extension] = (module, filename) => {
      const { outputText } = ts.transpileModule(
        readFileSync(filename, "utf8"),
        {
          fileName: filename,
          compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            jsx: ts.JsxEmit.ReactJSX,
            target: ts.ScriptTarget.ES2022,
          },
        },
      );
      module._compile(outputText, filename);
    };
  }
  require.extensions[".png"] = (module, filename) => {
    module.exports = { uri: assetUrl(filename) };
  };
  return createRequire(require.resolve("../package.json"));
}

module.exports = { loadAvatarModules };
