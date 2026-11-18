# 0006. Chat messages are stored in Durable Objects

- **Status:** Accepted
- **Date:** 2026-11-18

## Context

A free D1 database is capped at 500 MB. Chat produces far more rows than every other module combined and needs live WebSocket delivery.

## Decision

- Each conversation (project channel, general channel or DM) is one Durable Object. It holds the open WebSocket connections and stores that conversation's messages, threads and reactions in its own SQLite storage.
- D1 keeps only conversation metadata: the conversation list, members, and each member's last-read position.
- File attachments go to R2; the message stores only the file reference.

## Consequences

- The main D1 database stays small and fast.
- Chat history can grow up to the 5 GB Durable Objects storage allowance.
- Search across all conversations needs a separate index. For launch, search runs per conversation; a cross-conversation index can be added in D1 later.
- Writes are shared: Durable Objects allow 100,000 SQLite row writes per day on the free plan, far above what a team this size sends.
