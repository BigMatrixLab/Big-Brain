import { createApiClient } from "@big-brain/api-client";

// The API URL comes from the build environment, never from code.
// Without NEXT_PUBLIC_API_URL the app runs on mock data.
const baseUrl = process.env.NEXT_PUBLIC_API_URL;

export const api = baseUrl ? createApiClient({ mode: "http", baseUrl }) : createApiClient({ mode: "mock" });
