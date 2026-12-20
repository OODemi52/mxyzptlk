import { readFile } from "node:fs/promises";
import ts from "typescript";

// Run dependency-free application helpers on the project's supported Node
// versions using the TypeScript compiler already installed for the build.
export async function loadModule(url) {
  const source = await readFile(url, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.ESNext,
    },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}
