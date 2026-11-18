# @big-brain/api-client

Client used by `apps/web` to call `apps/api`. Pages never call `fetch` themselves.

## Modes

- `http`: calls the API with the session cookie. The base URL comes from the app's environment (`NEXT_PUBLIC_API_URL`), never from code. It is the app origin plus `/api` (`https://brain.example.com/api`); module paths such as `/v1/me` and `/auth/sign-in` are appended to it, and chat WebSockets open at the origin's `/ws/*` (`docs/07-api/README.md`).
- `mock`: answers from in-memory fixtures after a delay (300 ms by default), so pages can be built and clicked through before the API exists.

```ts
const api = createApiClient({ mode: "mock" });
const people = await api.people.list();
```

## The mock switch

`setMockSettings({ scenario })` changes every mock response:

| Scenario | Result |
| --- | --- |
| `normal` | Fixture data |
| `empty` | Empty lists, to check empty states |
| `error` | Throws `ApiError` with code `server_error`, to check error states and Retry |

The setting is kept in `localStorage` under `bb.mock`. Fixtures use invented people only (see `HANDOFF.md`).

Errors always arrive as `ApiError` with the `code`, `message` and `details` of the shared error format (`docs/07-api/README.md`).
