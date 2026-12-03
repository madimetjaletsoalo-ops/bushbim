# BushBIM

Construction collaboration for luxury resort developments across Africa: document control, field management and project administration in one place.

The workflows follow the established BIM 360 / Autodesk Construction Cloud model. BushBIM adds features users have long asked Autodesk for, plus features for remote, low-bandwidth African sites. See [docs/RESEARCH.md](docs/RESEARCH.md) for the feature research and [BACKLOG.md](BACKLOG.md) for what's next.

## Status

| Module | State |
| --- | --- |
| Project Admin: projects, members, companies, roles, service permissions, activity log, CSV bulk invite, **add one person to many projects at once** | ✅ Built |
| Document Control: Plans / Project Files folders, subfolders, multi-file upload with progress, automatic versioning (V2, V3…), version history with downloads, list/grid views with sorting | ✅ Built (item 1) |
| Document Control: folder permissions (View → Manage per user, role or company, inherited by subfolders, private folders) | ✅ Built (item 2) |
| Document Control: in-browser viewer for PDFs and images (pages, zoom), markups (pen, rectangle, cloud, arrow, text) kept private or published, scale calibration with length and area measuring, **PDF export with published markups flattened** | ✅ Built (item 3) |
| Document Control: sheets (each page of a PDF under Plans, number and title read from a configurable title-block region, editable), Sets (e.g. "Tender", "IFC Rev B") with a Folders/Sets toggle, version comparison side by side and as a red/blue overlay | ✅ Built (item 4) |
| Document Control: reviews and approval workflows (1–5 steps, reviewers by user, role or company, renameable statuses, initiators), per-file decisions with comments and markups, **auto-start on upload to a folder**, **text search**, **approved files copied to a chosen folder**, **closed reviews exported to PDF with markups** | ✅ Built (item 7) |
| Document Control: transmittals (send chosen versions to members or external emails, a no-login download link per recipient with an expiry, revoke, a log of who downloaded what and when, **text search of the log**) | ✅ Built (item 8) |
| Field Management: issues (type and subtype, assignee by user, role or company, due date, location tree, root cause, custom attributes, watchers, comments, activity), **custom statuses per project with sub-statuses**, filter panel, coloured status-bar table, CSV export; Creators edit only their own issues, assignees update status | ✅ Built (item 5) |
| Field Management: issue pins on sheets in the viewer (status-coloured, "New issue here" from the sheet), issue photos compressed in the browser to a JPEG at most 1600 px wide with thumbnails, **project photo gallery under Issues and inside Document Control** | ✅ Built (item 6) |
| Field Management: checklists (template builder with sections and yes/no/N/A, text, number, date, signature and photo items; starter templates "Villa handover snag list (luxury finishes)", "Thatch roof inspection" and "Pool commissioning"; assigned to a person or company at a location; who answered and who completed, and when; one-click issue from a failed item; PDF of the result) | ✅ Built (item 9) |
| Field Management: daily logs (one per day; weather auto-filled from Open-Meteo for the project's coordinates and editable; labour per company with man-hour totals, equipment, visitors, work log, notes and photos; **custom checklist items on the log template**; **mandatory work log option**; **subcontractors fill in their own company's labour and work**; publishing locks the log, reopen within 24 h, then Managers only; PDF export) | ✅ Built (item 10) |
| Platform: full-text search (text read in the background from PDFs, **OCR of scanned PDFs and photos of documents with tesseract**, Word and Excel, indexed with Postgres `tsvector`); one search across documents, issues, reviews and transmittals with highlighted snippets, phrases, OR and exclusions; **naming-pattern and regular-expression filters on names, including "doesn't match" to find files off the naming convention**; results respect folder and module access | ✅ Built (item 11) |
| Platform: **installable app (PWA) that works offline**: sheets, issues and checklists opened recently (plus Issues, New issue and Checklists, kept ahead of time) open without a connection; new issues, checklist answers and photos made offline are kept on the device and sync when the connection is back, applied once each, with **conflict notices** (keep theirs or use mine) when someone else changed the same thing; notifications (issue or checklist assigned, issue status changed, new comment) by email and **WhatsApp (Cloud API, opt-in per user, STOP to opt out)** | ✅ Built (item 12) |
| Platform: email (SMTP or Resend, set by environment variables): **invites are emailed** with the join link when someone is added (one email listing every project when added to several at once; "Email again" on the members page, with each invite's delivery status), people who already have an account hear they were added, **transmittal recipients get their own download link by email** (status and "Email again" per recipient), **reviewers are emailed when a review reaches their step**; every user can choose a **daily digest**: one email each morning instead of one per message | ✅ Built (item 13) |
| Platform: reports and exports: a **project dashboard** with counts (open, overdue and closed issues with a status bar; checklists completed, in progress, not started and overdue; today's log, logs this month, man-hours and missing logs over 7 days; documents, open reviews and transmittals), an **issue summary** by status, company (the assignee's company) and location, **checklist completion** by template, company and location (with items answered), and a **daily log range** (day by day, labour per company, days without a log); each downloads as CSV or PDF for a chosen date range, counts only what the member could see in the module, and is written to the activity log | ✅ Built (item 14) |
| Platform: **project templates**: an account admin marks any project as a template (Project Admin › Template); "Start from" on the new-project form copies its subfolders and folder permissions, service permissions for roles and companies, issue types, statuses (with sub-statuses), root causes and custom attributes, active checklist templates, daily log settings and custom items, and title-block regions, and optionally its members (with their company, roles, access, services and personal grants, each invited or notified); documents, issues, checklists, logs and locations are never copied; the template page lists what it holds and the projects made from it | ✅ Built (item 15) |
| Field Management: **locations tree** for the resort (Site › Zone › Villa or Suite › Room, plus Area), on its own Locations tab: add, rename, set the type, move and delete places; **import from CSV** (level columns, a Type column, indented outlines or "Site > Zone > Villa" paths; all or nothing with the bad lines listed; importing again adds only what is new) and **export to CSV** that imports back unchanged; issues, checklists and the photo gallery **filter by a place including everything inside it**; project photos record where they were taken (chosen on upload, changeable later), photos on issues and checklists follow their record; each place shows its issue and checklist counts with links | ✅ Built (item 16) |
| Document Control: **holding area per folder**: a folder (and the subfolders that follow it) can quarantine uploads, so files from anyone below Manage are stored but not published (not in the folder, search, sheets, reviews or transmittals) until a document controller approves them; controllers approve and publish (a same-named file stacks as the next version) or reject with a reason, one file or many at once, from the folder or the project-wide **Holding area** page with its waiting count; uploaders see their waiting files and can withdraw them; controllers are emailed when files arrive and uploaders when they are decided; the setting is copied by project templates | ✅ Built (item 17) |

## Stack

Next.js 15 (App Router, server actions) · TypeScript · Tailwind CSS 4 · PostgreSQL + Prisma · signed-cookie sessions (`jose` + `bcryptjs`) · Zod · Vitest · Playwright.

## Getting started

```bash
cp .env.example .env            # then set SESSION_SECRET
docker compose up -d            # Postgres (+ MinIO for later)
npm install
npx prisma migrate dev
npm run seed                    # demo org: admin@bushbim.test / bushbim123
npm run dev                     # http://localhost:3000
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` / `npm start` | Production build / serve |
| `npm run lint` · `npm run typecheck` | ESLint · `tsc --noEmit` |
| `npm test` | Vitest unit tests (`tests/unit`) |
| `npm run e2e` | Playwright end-to-end (`tests/e2e`); needs `npm run build` first. Set `CHROMIUM_PATH` to use a preinstalled Chromium. |
| `npm run seed` | Demo data |

## Layout

```
prisma/schema.prisma        data model
src/lib/permissions.ts      single permission model (can / effectiveLevel), pure + unit tested
src/lib/auth.ts             current user, project context, admin guards
src/lib/session.ts          signed session cookie
src/lib/storage.ts          file storage: presigned S3/MinIO URLs, or local disk (.storage/) when S3_BUCKET is unset
src/modules/admin/          Project Admin server actions
src/modules/offline/       Offline sync: change schemas, sync order, answer merging and conflict detection (pure + unit tested), server sync actions with an idempotency ledger
src/modules/notifications/ Notifications: phone numbers, WhatsApp payloads, recipients, SMTP settings, digest/invite/transmittal email text (pure + unit tested), mailer (SMTP or Resend), email/WhatsApp sender, events, invites, daily digest job, preferences
src/components/offline/    Browser side of offline: IndexedDB outbox, sync engine, offline bar, offline changes page, sign-out that clears cached pages
public/sw.js               Service worker: caches recently opened pages, sheets and photos (network first), build assets, offline fallback page
src/modules/search/         Full-text search: query parsing, name patterns, DOCX/XLSX readers, PNG wrapper for OCR (pure + unit tested), extractor (pdf.js text, tesseract OCR), background indexer, search queries
src/modules/daily-logs/     Daily Logs: access, publishing rules, labour totals, input schemas, Open-Meteo request/parse (pure + unit tested), server actions, photos, PDF export
src/modules/checklists/     Checklists: access, answers, progress, starter templates (pure + unit tested), server actions, photo items, PDF export
src/modules/issues/         Issues: access rules, statuses, filters, dates, attributes and CSV (pure + unit tested), server actions, defaults; pins and photos (media*.ts)
src/modules/transmittals/   Transmittals: recipient parsing, signed link tokens, expiry and search (pure + unit tested), server actions, public link resolver
src/modules/locations/      Locations: tree building, kinds, moves, CSV import planning and export (pure + unit tested), server context, actions
src/modules/reports/        Reports: date ranges, issue/checklist/daily log summaries and CSV (pure + unit tested), PDF layouts, loaders and dashboard counts that reuse each module's visibility rules
src/modules/reviews/        Reviews: workflow/step logic (pure + unit tested), server actions, auto-start, copy approved, PDF export
src/modules/docs/           Document Control: server actions, folder permissions (pure resolver + per-request access check), folder/sort/version logic, signed upload tokens, holding area (pure rules + approve/reject/withdraw actions), shared publish step
src/app/(auth)/             login, signup, invite acceptance
src/app/(app)/projects/[projectId]/{admin,docs,reviews,transmittals,issues,checklists,daily-logs,locations,search,reports}/   modules
src/app/(public)/t/[token]  no-login transmittal download page (files via /api/t/[token]/[fileId])
```

## Permission model

- **Account admin**: owns the organisation, creates projects, and can add people across projects.
- **Project admin**: full control of one project. Has Manager level on every service.
- **Project member**: can open only the services enabled for them (Document Control, Issues, Checklists, Daily Logs). On each one they are a Viewer unless a grant to their user, role or company raises them to Creator or Manager. The highest applicable grant wins.

Document Control adds **folder permissions** on top (`src/modules/docs/folder-permissions.ts`):

| Level | Can |
| --- | --- |
| View | see the folder, its files and versions (no download) |
| View + Download | also download |
| Upload | also upload files and new versions |
| Edit | also create subfolders |
| Manage | also rename, delete and change the folder's permissions |

- With no folder grants, Viewers get View + Download and Creators get Edit everywhere.
- A grant to "Project members", a user, a role or a company applies to that folder and its subfolders until a subfolder sets its own grant for the same subject. A member's level is the highest of the grants that apply to them.
- Set "Project members" to "No access" on a folder to make it private, then grant who needs it. Project admins and Document Control Managers always have Manage.
- The Plans and Project Files roots can't be renamed or deleted.
- Sheets follow their folder's access. Editing a sheet's number or title needs Upload; creating sets and adding sheets needs Document Control Creator; deleting a set needs Document Control Manager; title-block settings are for project admins and Document Control Managers.
- In the viewer, anyone with View can open a file and add private markups. Publishing markups and setting a page's scale need Upload; deleting someone else's markup needs Manage. Export PDF is a download, so it needs View + Download. View-only people can't download the original, but the viewer still sends the file to their browser to display it.

Every module checks access through `can(member, service, action, grants)` in `src/lib/permissions.ts`.

## Deploying (Vercel + Supabase)

1. In Supabase, open **Connect** and copy two connection strings:
   - **Transaction pooler** (port 6543). Add `?pgbouncer=true&connection_limit=1&schema=bushbim` to the end.
   - **Session pooler / direct** (port 5432). Add `?schema=bushbim` to the end.
   The `bushbim` schema keeps BushBIM's tables apart from anything else in the database.
2. In the Vercel project, open **Settings → Environment Variables** and add:
   - `DATABASE_URL`: the transaction-pooler URL
   - `DIRECT_URL`: the session/direct URL
   - `SESSION_SECRET`: 32+ random characters
   - `CRON_SECRET`: 16+ random characters. Vercel's cron (see `vercel.json`) then calls `/api/jobs/index-text` nightly to finish any search indexing left over, and `/api/jobs/email-digest` at 04:00 UTC (06:00 in South Africa) to send the daily digests.
   - Email: `EMAIL_FROM` (e.g. `BushBIM <noreply@yourdomain>`), plus either `RESEND_API_KEY`, or SMTP: `SMTP_HOST`, `SMTP_PORT` (default 587, STARTTLS), `SMTP_SECURE=true` for port 465, `SMTP_USER`, `SMTP_PASS`. SMTP is used when both are set. Set `APP_URL` to the public address so links in emails point at it.
   - optional `OCR=off`: skip OCR (scanned PDFs and images are then found by name only).
   - optional `SEED_DEMO=1`: loads the demo organisation (login `admin@bushbim.test` / `bushbim123`). Remove it, and change that password, before real use.
3. File storage for Document Control (required on Vercel, which has no persistent disk). Any S3-compatible bucket works, including Supabase Storage (Project Settings → Storage → S3 connection):
   - `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`
   - `S3_ENDPOINT` for non-AWS providers (e.g. `https://<ref>.storage.supabase.co/storage/v1/s3`, the direct storage host, which is faster for large files); path-style addressing is then used automatically
   - The bucket must allow CORS `PUT` and `GET` from the app's origin with the `Content-Type` header, because browsers upload straight to the bucket.
4. Deploy. The `vercel-build` script runs `prisma migrate deploy` before `next build`, so the database schema is always up to date.

Reviews (`src/modules/reviews/`):

- Project admins and Document Control Managers define workflows: 1–5 steps, each with reviewers (people, roles or companies), "any one responds" or "all respond", and days to review; which of Approved / Approved with comments / Revise & resubmit / Rejected are offered and what they're called; who may start reviews (none chosen: any Document Control Creator); an optional folder whose uploads start a review automatically; and an optional folder that approved files are copied to when the review closes. Used workflows can be deactivated but not deleted.
- Starting a review needs View on every file's folder. Each step must have at least one reviewer who can open Document Control.
- A reviewer of the current step picks a status and comment for every file. A step's result for a file is the worst status it received; when the last step completes the review closes with that result.
- Reviewers open files in the viewer through their normal folder access. While they are reviewing a file they may publish markups on it even without Upload.
- A review is visible to its initiator, anyone named as a reviewer, Document Control Managers, and anyone who can view all its files. Export PDF (closed reviews) includes a file's pages only where the user has View + Download.

Transmittals (`src/modules/transmittals/`):

- Sending needs Document Control Creator and View + Download on every file's folder, because a transmittal hands files to people outside the app. Any version can be sent, not only the latest. Folder pages with files have a "Send transmittal" shortcut.
- Recipients are project members and/or any email addresses. Each one gets their own link, `/t/<recipient id>.<signature>`, which works without signing in until the expiry (1–30 days, default 14) or until the sender or a manager revokes the transmittal. The signature is an HMAC of the recipient id with `SESSION_SECRET`, so no link secret is stored in the database. Changing `SESSION_SECRET` invalidates every outstanding link.
- Each recipient is emailed their own link when the transmittal is sent. The recipients table shows whether the email went (hover a failure for the reason); the sender or a manager can **Email again**, at most once a minute per recipient. The link can still be copied by hand, e.g. when email isn't set up.
- Every download through a link is recorded (recipient, file and version, time), along with when each recipient first opened their link. A download by a project member also goes in the activity log. External recipients have no user account, so their downloads are recorded only in the transmittal log.
- The log and each transmittal are visible to the sender, project admins, Document Control Managers, and member recipients. Member recipients see only their own link and downloads. The log searches subject, message, file names, sender and recipients, and `T-n` numbers.
- File names and version numbers are copied into the transmittal, so the log still reads correctly if a file is deleted later. The file then shows as no longer available.

Issues (`src/modules/issues/`):

- Viewers see issues and can comment and watch. Creators also raise issues, and edit every field of the issues **they created**. Issues Managers (and project admins) edit any issue and open **Settings**.
- The assignee (the user, any member of the role, or anyone in the company) can change an issue's status even as a Viewer, with an optional comment.
- ⭐ Statuses are per project. Each project starts with Draft, Open, Answered, Work completed, Ready to inspect, Not approved, In dispute, Closed and Void; Managers can rename, recolour, reorder and add statuses, nest one level of sub-statuses (filtering on a status includes its sub-statuses), and choose the status new issues start in. A **closed** status stamps `closedAt` and stops the overdue flag; issues in a **draft** status are visible only to their creator and Managers. A status in use can't be deleted.
- Managers also maintain types and subtypes (deactivated ones stay on existing issues), root causes, custom attributes (list, text, number or date) and the location tree (Site › Zone › Villa › Room; CSV import comes with backlog item 16).
- The list has a text/#ID search and a filter panel (type, status, created by, created on, assignee, custom attributes). Export CSV downloads exactly the filtered list, with custom attributes as extra columns; cells that a spreadsheet would treat as formulas are prefixed with `'`.
- Due and created-on dates follow the project's time zone. Every change is in the issue's activity panel and the project activity log.
- **Pins**: the viewer's *Pin issue* tool places an issue on a page of a sheet (one pin per issue; pinning again moves it), or starts *New issue here* already pinned. Pins take the issue's status colour (faded once closed) and link to the issue; the issue shows "Open sheet at pin". Pinning needs edit rights on the issue and View on the sheet's folder; pins only show to people who can see the issue.
- **Photos**: added on an issue (its Creators/Managers or assignee) or to the project gallery (Issues or Document Control Creators). The browser re-encodes each photo as a JPEG at most 1600 px wide plus a 320 px thumbnail before upload; the server checks the stored files really are JPEGs within those widths. ⭐ The gallery (*Photos*) appears under Issues and inside Document Control, filtered to photos on issues the member can see plus project photos. The uploader or a Manager can delete a photo.

Checklists (`src/modules/checklists/`):

- Checklists Managers build **templates** under *Templates*: sections holding items answered Yes / No / N/A, text, a number, a date, a drawn signature or photos, each optionally required. Items and sections can be renamed and reordered; templates are archived rather than deleted. Every project starts with three templates: "Villa handover snag list (luxury finishes)", "Thatch roof inspection" and "Pool commissioning".
- Creators start a checklist from a template, assigned to a person or a company, at a location from the project location tree, with an optional due date. The checklist copies the template, so later template edits don't change it.
- Viewers see every checklist. The assignee (the person, or anyone in the company), the checklist's creator and Managers answer items; each answer records who and when. **Complete** needs every required item answered, records who and when, and locks the answers until the creator or a Manager reopens it. Managers can delete a checklist.
- An item answered **No** is marked failed: anyone with Issues Creator access can **Raise issue** in one click. The issue is titled after the item, placed at the checklist's location, assigned like the checklist, and links back to it. The note on the item is copied into its description.
- Photo items use the same on-device compression as issue photos (at most 1600 px wide JPEG). Their photos appear in the gallery under *On checklists*. Signatures are stored as small PNGs (at most 80 KB).
- **Download PDF** produces the result: details, every answer with who and when, notes, raised issues, signatures and photo thumbnails.

Daily Logs (`src/modules/daily-logs/`):

- One log per project per calendar day in the project's time zone; future days can't be started. *Today* in the side menu opens today's log, and any earlier day can be opened from the list.
- Starting a log fetches the day's weather (conditions, min/max °C, rain, wind) from Open-Meteo for the project's coordinates, set by Daily Logs Managers under *Settings*. The forecast API is used for the last 90 days and the archive API before that. Site teams can edit the reading or fetch it again; an edited reading is marked "Entered on site". Set `OPEN_METEO_URL=off` to switch the lookup off.
- Sections: labour and work per company or crew (trade, headcount, hours each, work carried out, with headcount and man-hour totals), equipment, visitors (times in and out), the work log, notes and photos (compressed on the device like issue photos; they also appear in the gallery under *On daily logs*).
- Viewers read logs. Creators start logs, edit every section of a draft and publish. ⭐ A Viewer who belongs to a company is treated as a subcontractor: on a draft they add and edit **their own company's** labour and work rows and add photos, without broader rights.
- ⭐ Managers add custom checklist items (Yes / No / N/A, text or number, optionally required) to the log template; new logs copy them. ⭐ Managers can make the work log mandatory: publishing then needs the work log, or a company's work description, filled in. Required items must be answered before publishing.
- Publishing locks the log. Creators can reopen it within 24 hours of publishing; after that only Daily Logs Managers (and project admins) can. Managers can delete a log.
- **Download PDF** produces the day's log with weather, labour and work, equipment, visitors, the checklist, notes and photo thumbnails.

Search (`src/modules/search/`):

- *Search* in the project bar searches everything the member can open: documents (latest versions, in folders they have View on), issues (drafts only for their creator and Managers), reviews and transmittals (same rules as their pages).
- Uploads are queued for indexing and read in the background right after the upload finishes (Next.js `after`). PDFs use their text layer; a PDF whose pages carry almost no text counts as scanned and its page images (JPEG or Flate gray/RGB; up to 40 pages) are read with tesseract OCR, as are JPEG/PNG uploads. Word (.docx) and Excel (.xlsx) text is unzipped and read from their XML with size limits. Other files are found by name. Up to 300,000 characters per file are kept.
- Each version's text goes into `DocumentText.search` (a `tsvector`, GIN-indexed; file name weighted above content). Issues, reviews and transmittals are matched with `to_tsvector` at query time, which is quick at project scale.
- Query syntax: words are ANDed and match their beginnings and word forms (*waterproof* finds *waterproofing*); `"exact phrase"`; codes like `KLV-ARC-101` match as a phrase; `OR`; `-word` excludes; `#12` or `T-3` finds by number.
- ⭐ Name filters apply to file names, issue titles, review names and transmittal subjects: a naming pattern (`#` digit, `@` letter, `?` any character, `*` anything; the extension is optional) or a regular expression (run by Postgres with a 5-second limit). Tick "don't match" to list names that break the convention. A name filter works with or without search words.
- Project admins see the index status (indexed, queued, name only, failed with the reason) and can index queued files now or re-index the whole project. A failed file is retried up to 3 times.

Email (`src/modules/notifications/`):

- **Provider**: SMTP when `SMTP_HOST` is set, otherwise Resend when `RESEND_API_KEY` is set; `EMAIL_FROM` is needed either way. Without a provider every email is still recorded (shown as "Not sent"), and invite and transmittal links can be copied by hand as before. Emails are plain text to keep them small, and are sent after the response so a slow mail server never holds up the page.
- **Invites**: adding someone who hasn't joined yet (Add member, CSV bulk invite, or *Add to projects* across several projects, which sends one email naming them all) emails their one-time join link straight away. The members page shows each invite's state (emailed, failed with the reason on hover, or not set up) next to *Copy invite link*, and *Email again* resends it (at most once a minute). Someone who already has an account gets an "added to project" notification instead, which follows their preferences.
- **Assignments**: issue and checklist assignments, issue status changes and comments are emailed as before (item 12). Reviews now notify the reviewers of each step when a review starts (by hand or automatically on upload) and when it moves to their step.
- ⭐ **Daily digest**: under *Account › Notifications* each user can choose "Send one daily digest instead of an email for each message". Their notification emails are then held (shown as "In the next digest") and go out together at about 06:00 South African time, grouped by project with a link to each item. WhatsApp messages, invites and test messages are never held. Nothing is sent on a day with nothing new, a digest is never sent twice within 12 hours, and a failed send is retried on the next two runs.
