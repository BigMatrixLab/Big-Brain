// Relative until @big-brain/validation is a dependency of apps/web (it needs package.json, next.config.ts
// and the lockfile, which this change does not touch). Same file the API and the mock client use.
// When the dependency is added, replace this file's body with:
//   export { createLibraryCategoryBody, createLibraryDocumentBody } from "@big-brain/validation";
export { createLibraryCategoryBody, createLibraryDocumentBody } from "../../../../../../packages/validation/src/library";
