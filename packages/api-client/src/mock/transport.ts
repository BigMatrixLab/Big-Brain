import { ApiError } from "../errors";
import { getMockSettings } from "./scenario";

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Resolves a mock response after the configured delay, honouring the scenario:
 * "empty" returns the empty value, "error" throws a server error.
 */
export async function mockRespond<T>(data: () => T, empty: () => T): Promise<T> {
  const { scenario, delayMs } = getMockSettings();
  if (delayMs > 0) await wait(delayMs);
  if (scenario === "error") {
    throw new ApiError("server_error", "The server could not answer. Try again in a moment.", 500);
  }
  return structuredClone(scenario === "empty" ? empty() : data());
}
