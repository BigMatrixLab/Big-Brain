import { createApiClient } from "@big-brain/api-client";

// The API URL comes from the build environment, never from code.
// Without NEXT_PUBLIC_API_URL the app runs on mock data. A path such as "/api"
// means the API is on the same origin as the app (production: one Worker serves both).
const configured = process.env.NEXT_PUBLIC_API_URL;
const origin = typeof window === "undefined" ? "http://localhost" : window.location.origin;
const baseUrl = configured ? new URL(configured, origin).toString().replace(/\/$/, "") : undefined;

export const api = baseUrl ? createApiClient({ mode: "http", baseUrl }) : createApiClient({ mode: "mock" });
