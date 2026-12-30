# 0025. GIFs come from KLIPY, called from the browser

- **Status:** Accepted
- **Date:** 2026-12-30

## Context

The team wants Bangladeshi and Indian memes. GIPHY, used until now, has few: on 30 December 2026 it showed nothing for "mosharraf karim". KLIPY showed him, other Bangla cinema and natok scenes, and Hera Pheri. Tenor closed its API in 2026. GIPHY keys above 100 requests an hour are reported to be paid; KLIPY says production keys are free of limits.

KLIPY's integration requirements forbid sending requests through our server without written approval. They also forbid reordering, filtering or mixing results, and storing copies of the pictures.

## Decision

1. The GIF tab uses KLIPY only. GIPHY is no longer called. GIPHY GIFs already in chat keep showing.
2. The browser calls `api.klipy.com` itself. This is an exception to "the web app talks only to our API".
3. `GET /v1/chat/gifs/key` gives the app key to signed-in people. It stays a Worker secret, so it is never in the code or the public web files, but anyone signed in can read it. It can only read the GIF library and use up the hourly limit, and it can be replaced in the Partner Panel.
4. Searches are sent with the strictest content filter. No person id is sent and no ads are asked for.
5. The search box says "Search KLIPY", as their terms require. Results are shown as they come. A message stores only the picture's address.

## Consequences

- KLIPY sees the internet address and the searches of people who open the GIF tab, and the address of everyone who sees a GIF. It never sees messages.
- If KLIPY removes a GIF, the message shows its title instead.
- To hide more, block words in the Partner Panel, not in our code.
