# 0002. Chat is encrypted in transit and at rest, not end-to-end

- **Status:** Accepted
- **Date:** 2026-11-18

## Context

The first idea was WhatsApp-style end-to-end encryption. Big Brain is also meant to be the company's memory: searchable, readable by new project members, and recoverable when someone leaves.

## Decision

Chat works the Slack way. Traffic is encrypted with TLS, and stored data is encrypted at rest by Cloudflare. The server can read messages, so it can search them and show history to new members.

Superadmins cannot browse private channels or DMs in the app. They can only run an audited export, and every export is written to the audit log.

## Consequences

- Search, history for new members, and a future "Ask Big Brain" assistant are all possible.
- Access control in the API is the main protection for private conversations, so it must be tested thoroughly.
- If end-to-end encryption is ever needed for DMs, it would be a separate feature with its own key management.
