export { createApiClient, type ApiClient, type ApiClientOptions } from "./client";
export { ApiError } from "./errors";
export { getGuestToken, setGuestToken } from "./http";
export type { FileUrlOptions } from "./files";
export {
  DEFAULT_VIEWER_ID,
  getMockSettings,
  setMockSettings,
  subscribeMockSettings,
  type MockScenario,
  type MockSettings,
} from "./mock/scenario";
/** Fixture people, for the dev "Signed in as" switch only. Pages read people through the client. */
export { people as mockPeople } from "./mock/fixtures";
