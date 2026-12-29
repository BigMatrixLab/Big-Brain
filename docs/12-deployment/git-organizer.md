# Git Organizer: GitHub token

The Git Organizer reads the organization's repository list from GitHub. Without a token the page says "Not connected to GitHub yet".

1. On GitHub, open Settings, Developer settings, Personal access tokens, Fine-grained tokens, Generate new token.
2. **Resource owner:** the organization, not your own account. If it is not in the list, an organization owner must allow fine-grained tokens first (organization Settings, Personal access tokens).
3. **Repository access:** All repositories. **Permissions:** Repository, Metadata, Read-only. Nothing else.
4. Choose an expiry and note the date. An organization owner may have to approve the token.
5. In the `Big-Brain` repository on GitHub, open Settings, Secrets and variables, Actions, New repository secret. Name it `ORG_GITHUB_TOKEN` and paste the token. Never commit it or paste it in chat.
6. Run the **Deploy** workflow (Actions, Deploy, Run workflow). It copies the token to the API Worker as `GITHUB_TOKEN`. Every push to `main` does the same.

Then press Refresh on the page to read the list the first time. After that it is read every hour. When the token expires, update the repository secret and run Deploy again.

To set it from a computer instead, run this in `apps/api` and paste the token when asked. If `ORG_GITHUB_TOKEN` also exists on GitHub, the next deploy overwrites it.

```sh
npx tsx scripts/backend-setup.ts wrangler secret put GITHUB_TOKEN --config wrangler.backend.jsonc
```

The organization is `BigMatrixLab`. To read another one, set the Worker variable `GITHUB_ORG`.
