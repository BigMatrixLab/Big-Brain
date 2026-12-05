# Document Hub: library, file viewer, storage meter and export (build plan)

Product rules: `feature-plan.md`, sections "Document Hub" (Library, Storage meter and export, Viewing files). Decision: `docs/17-decisions/0018-library-storage-on-r2-with-export.md`.

Built in three slices, each one tested and committed before the next. Every slice: typecheck, unit tests, API permission tests (Member, Admin, Superadmin, a member outside the project), an e2e spec on the mock build, and docs (`docs/07-api`, `docs/08-database`, `CHANGELOG.md`). Both themes use the shared components; no theme-specific code.

## Slice A: file viewer and safe file serving (whole app)

**API** (`apps/api/src/modules/files/routes.ts`)

- `GET /v1/files/:id/blob`:
  - sends `inline` only for `application/pdf`, `image/png`, `image/jpeg`, `image/webp`, `image/gif` and `image/avif`;
  - every other type, and any request with `dl=1`, gets `attachment`;
  - always adds `x-content-type-options: nosniff`;
  - filename: an ASCII fallback plus `filename*=UTF-8''...`.
- Tests:
  - a PDF is inline, and a PDF with `dl=1` is an attachment;
  - HTML, SVG and octet-stream files are attachments;
  - `nosniff` is on every response.

**Web** (`apps/web/src/shared/files/`)

- `file-kind.ts`: `pdf | image | other`, decided by content type, then by extension. SVG and HEIC count as `other`.
- `useOpenFile()` keeps `open(key, name, getUrl)`, so the 9 existing call sites still work, and gains `download(...)`:
  - `open` shows PDFs and images in the viewer;
  - `open` on any other type, and `download` on anything, run a download with `dl=1`. `blob:` URLs from the mock build are used as they are.
- A `FileViewerProvider` is mounted once in the app providers.
- `file-viewer.tsx` is a large `Modal`: up to 1100px by 90dvh, full screen below 640px.
  - Header: file name, a **Download** button, an **Open in new tab** button and Close.
  - Images: `<img>` with `object-contain`.
  - PDFs: `pdfjs-dist`, imported only when a PDF opens. Each page goes to a canvas sized for devicePixelRatio, in a vertical scroll, with "Page x of n".
  - The pdf.js worker must load in the static export. If bundling it fails, copy it into `public/`.
  - Loading shows a skeleton. Errors show Retry and Download. "This file cannot be shown here" shows Download.
  - A fresh signed URL is fetched each time the viewer opens.
- Separate download icons call `download`. Affected files: documents `uploads-panel`, fund-tracker `opportunity-files`, projects `project-tabs` and `card-sections`.
- e2e test, `file-viewer.spec.ts`:
  - a PDF and an image open in the viewer;
  - Download fires a download event;
  - Escape closes the viewer and returns focus;
  - a non-viewable file downloads without opening a dialog.

## Slice B: library

**Database** (migration `0013_document_library.sql`, schema in `packages/db/src/schema/documents.ts`)

- `files.bucket`: text, not null, default `'r2-main'`.
- `library_categories`:
  - columns: id, name, position, retired_at, created_at, created_by;
  - seeded with MoU, NDA, Contract, Funding application, Funding document, Disbursement form, Invoice, Other.
- `library_documents`:
  - columns:
    - id, title, category_id;
    - `entity_scope` (`solutions` | `lab` | null for both);
    - counterparty, project_id (null), opportunity_id (null);
    - signed_on and expires_on (`YYYY-MM-DD`, null);
    - tags (JSON array), notes, `confidential` (0 or 1), current_file_id;
    - created_by, created_at, updated_by, updated_at, archived_at, archived_by.
  - Indexes: category, project, expires_on, archived_at.
- `library_document_files`: id, document_id, file_id, version, note, uploaded_by, uploaded_at. One row per version; the highest version is the current one.
- `library_document_history`: id, document_id, action, old_value, new_value, changed_by, changed_at. Written in the same batch as each change.

**Access**

- Admins and Superadmins can do everything.
- A Member reads only documents that are linked to a project they belong to and are not confidential. Members never write.
- `registerFileAccess("library", ...)` applies the same rule, and `library` is added to the upload `ownerModule` enum.
- These go to the audit log, in the same batch:
  - a view (URL issued) of a confidential document;
  - archive and restore.

**API** (`apps/api/src/modules/documents/library-*.ts`, every route checks level and membership on the server)

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET | `/v1/library` | M (filtered), A, S | List, 50 per page. Filters: q, category, entity, project, tag, `expiring=30`, archived |
| GET | `/v1/library/:id` | M (if allowed), A, S | Detail with versions and history |
| POST | `/v1/library` | A, S | Create from metadata and an uploaded `fileId` (confirmed, the viewer's own upload, `ownerModule` library, not yet linked) |
| PATCH | `/v1/library/:id` | A, S | Edit metadata |
| POST | `/v1/library/:id/versions` | A, S | Add a new file version |
| POST | `/v1/library/:id/archive`, `/restore` | A, S | Archive or restore (soft) |
| GET, POST, PATCH | `/v1/library/categories` | read: all; write: A, S | Categories (add, rename, reorder, retire) |

**Web** (`apps/web/src/modules/documents/`, route `/documents/library/`)

- The Documents nav gets a "Library" entry. Members see it only when they have access to at least one document; the API decides that.
- Library page:
  - search plus filter chips (category, Company or Lab, project, expiring);
  - a table on desktop, cards on phones;
  - expiry status as an icon and a word ("Expired", "Expires in 12 days");
  - loading, empty and error states.
- Document sheet:
  - metadata and a versions list, each version opening in the viewer;
  - Edit, Upload new version, Archive with Undo;
  - history.
- "Add document" modal:
  - file drop, up to 25 MB;
  - JPG and PNG over 1 MB are shrunk in the browser (longest side 2400px, quality 0.85);
  - title (defaults to the file name), category, entity, counterparty, project, opportunity, dates, tags, notes, confidential.
- Settings gets a "Library categories" section for Admins and Superadmins.
- `packages/api-client`: a library module with a mock implementation and fixtures (one document per category, two expiring soon, one confidential, one linked to `prj_scriptor`).

## Slice C: storage meter and export (Superadmin)

**API**

- `GET /v1/admin/storage` (S): one `SUM(size_bytes) GROUP BY owner_module` over confirmed files. Returns `{ totalBytes, byModule, limitBytes: 10 GB, warnBytes: 8 GB }`.
- `GET /v1/admin/files/manifest?cursor=` (S): 500 rows per page.
  - Each row has: id, filename, contentType, sizeBytes, sha256, module, bucket, r2Key, createdAt, uploadedBy, and `path`.
  - `path` for library files: `Library/<Company|Lab|Both>/<category>/<title> (v<n>).<ext>`.
  - `path` for other files: `<Module>/<yyyy-mm>/<id>-<filename>`.
  - At most 4 queries a page.
- `POST /v1/admin/files/urls` (S): up to 50 file ids in, signed download URLs out. One audit row per call.
- Audit: file list downloaded, export started (with the file count).

**Web** (Settings > Storage, Superadmin only)

- A meter bar with the used and free space and a list by module. A banner when usage passes 8 GB.
- **Download file list**: pages through the manifest, then saves CSV or JSON.
- **Export all files**:
  - `showDirectoryPicker`, then for each row: request signed URLs in batches of 50, fetch with `dl=1`, and write to `path`;
  - files that already exist with the same size are skipped;
  - shows progress, can be cancelled, and summarises errors at the end;
  - unsupported browsers see "Use Chrome or Edge on a computer" and can still download the file list.
- `docs/13-operations/file-export.md` covers the rclone copy, `wrangler d1 export` and restore notes.

## Not in these slices

- The Superadmin activity email.
- Expiry reminder notifications.
- A second bucket (Backblaze).
- The two-account proxy (decision 0019).
