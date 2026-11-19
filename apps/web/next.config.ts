import type { NextConfig } from "next";

// Static export only (decision 0004): no server rendering, no Server Actions,
// no image optimisation. Record pages read their ID from the query string.
const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  // No floating "N" dev indicator over the sidebar while developing. Build
  // errors still show in the error overlay.
  devIndicators: false,
  transpilePackages: ["@big-brain/api-client", "@big-brain/document-templates", "@big-brain/shared", "@big-brain/types", "@big-brain/ui"],
};

export default config;
