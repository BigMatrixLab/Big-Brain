import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";

// A short hash of the generated theme stylesheets. It goes on their URLs (?v=) so a deploy always loads fresh CSS,
// whatever a browser, the service worker or the CDN still holds under the old name.
function themeRevision(): string {
  try {
    const hash = createHash("sha256");
    for (const theme of ["standard", "fui"]) {
      for (const file of ["tokens.css", "components.css"]) hash.update(readFileSync(join(process.cwd(), "public", "themes", theme, file)));
    }
    return hash.digest("hex").slice(0, 10);
  } catch {
    return "";
  }
}

// Static export only (decision 0004): no server rendering, no Server Actions,
// no image optimisation. Record pages read their ID from the query string.
const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  env: { NEXT_PUBLIC_THEME_REV: themeRevision() },
  // No floating "N" dev indicator over the sidebar while developing. Build
  // errors still show in the error overlay.
  devIndicators: false,
  transpilePackages: ["@big-brain/api-client", "@big-brain/document-templates", "@big-brain/shared", "@big-brain/types", "@big-brain/ui"],
};

export default config;
