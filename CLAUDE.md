# OMNI NYC Homes - Agent Guide

## ⚠️ Keep this file in sync

**Whenever you change the site, update this file in the same task.** This is a hard requirement, not optional. After editing any of the following, reflect the change here before finishing:
- **Routes / pages** → update the Routes table and Key Paths.
- **Components / hooks** → update the Components list and Key Paths.
- **Services, contact info, brand copy, colors, or assets** → update the Content & Brand Reference section.
- **Email / API behavior, env vars, build, or deploy config** → update Architecture Notes and Commands.
- **New conventions or patterns** → update Conventions.

Keep edits concise and factual — this file is the project's single source of truth for agents. If a change makes something here wrong, fix it; don't just append.

## Project Overview

Professional property management company website for OMNI NYC Homes. Static React SPA showcasing real estate management services across NYC's five boroughs.

## Tech Stack

- **Framework**: React 18 + TypeScript (loose tsconfig, no strict mode)
- **Build**: Vite 5 with SWC plugin
- **Styling**: Tailwind CSS 3 + custom CSS variables (navy/gold/cream brand colors)
- **UI Components**: shadcn/ui (49 components, Radix UI primitives)
- **Routing**: react-router-dom v6 (BrowserRouter)
- **State**: useState + React Query (configured but unused — all data is static)
- **Testing**: Vitest + Testing Library + jsdom (configured, no tests written yet)
- **Icons**: lucide-react
- **Email**: Microsoft Graph API (app-only OAuth2) via Vercel serverless functions
- **PDF**: `pdf-lib` + `@pdf-lib/fontkit` (jobs application is emailed as a generated PDF)
- **Deployment**: Vercel (SPA rewrites in vercel.json; `jobs.` subdomain serves a static form)

## Key Paths

```
src/
├── pages/          # Route pages (Index, About, Services, Industry Expertise, Contact, QuickQuote, NotFound)
├── components/     # Layout, Navbar, Footer, NavLink, ScrollToTop
├── components/ui/  # shadcn/ui primitives (do not edit manually)
├── contexts/       # MobileMenuContext — shared mobile hamburger-menu open state
├── hooks/          # use-toast, use-mobile
├── lib/utils.ts    # cn() utility
├── assets/         # Static images (hero, about, logos)
├── index.css       # Global styles, CSS variables, font imports
└── App.tsx         # Router + QueryClient setup
public/
├── jobs.html       # Standalone employment-application form (served on the jobs. subdomain & /jobs)
└── email/          # Static images for external email campaigns (e.g. omni-logo.png) — served as-is, not referenced by the app
api/
├── contact.ts      # Vercel serverless endpoint — contact form (Graph API, rate-limited)
├── quickquote.ts   # Vercel serverless endpoint — /quickquote short form (phone + email required; Graph API, rate-limited)
├── apply.ts        # Vercel serverless endpoint — job application → PDF + email (Graph API, rate-limited)
├── schedule-email.ts # Vercel serverless endpoint — emails the work-order app's schedule / work order / event from info@omnipropm.com (admin-only, CORS-restricted)
├── wo-photo.ts     # Vercel serverless endpoint — returns one resized work-order photo (JPEG, via sharp) to the work-order app's PDF export
└── event-file.ts   # Vercel serverless endpoint — returns one attached file of a schedule event or work order (image → resized JPEG, PDF as-is) for the app's print/PDF
```

### Components
- **Layout** — wraps `<Navbar /> <main pt-[80px] md:pt-[96px]> {children} </main> <Footer />`.
- **Navbar** — fixed, white bg, blur; logo (`omni_logo.png`) left, gold italic tagline "Built on Trust, Driven by Excellence." center, nav links (Industry Expertise has a click-to-open dropdown for its two sub-sections) + Client Login button right; mobile hamburger reads open/close state from `useMobileMenu()` (`src/contexts/MobileMenuContext.tsx`) instead of local state, so other components can open it; shows a "Menu" label with a chevron underneath that flips when open.
- **Footer** — navy bg; brand + Quick Links + Industry Expertise (hash anchors) + Services (hash anchors); dynamic copyright; Privacy Policy / Terms of Use open a `LegalModal`.
- **NavLink** — `forwardRef` wrapper over RR `NavLink`, composes `className`/`activeClassName`/`pendingClassName` via `cn()`.
- **ScrollToTop** — renders `null`; scrolls to top on pathname change (skips when a hash is present).

### Contexts
- **MobileMenuContext** (`src/contexts/MobileMenuContext.tsx`) — provides `{ isOpen, setIsOpen, toggle }` for the mobile hamburger menu. **Provided in `App.tsx`, wrapping `<Routes>`, not in `Layout`** — a page component (e.g. Index) calls `useMobileMenu()` in its own top-level render, i.e. it's the parent that renders `<Layout>`, so the provider must sit above the page in the tree or the hook throws and the page renders blank. Lets a page trigger the menu itself — used by Index's mobile quick-access bar ("More" button).

## Routes

| Route | File | Purpose |
|-------|------|---------|
| `/` | `src/pages/Index.tsx` | Home — hero, highlights, CTA. On mobile, a quick-access bar sits under the navbar (Industry Expertise / Client Login / More — More opens the hamburger menu via `MobileMenuContext`) |
| `/about` | `src/pages/About.tsx` | Company story, values, expertise |
| `/services` | `src/pages/Services.tsx` | 6 service offerings with hash scroll navigation |
| `/industry-expertise` | `src/pages/IndustryExpertise.tsx` | Nonprofit Organizations (approved NYC vendor, partner logo grid) and Commercial & Residential sub-sections with hash scroll navigation |
| `/contact` | `src/pages/Contact.tsx` | Contact form (sends email via API) + contact info |
| `/quickquote` | `src/pages/QuickQuote.tsx` | Standalone branded quick-quote card (no navbar/footer; logo + navy/gold). Fields: name, organization, phone*, email*, message (only phone and email required). Posts to `/api/quickquote` |
| `*` | `src/pages/NotFound.tsx` | 404 page |

**Jobs form** is **not** a React route — it's the standalone static page `public/jobs.html` (own styling, 5-language switcher EN/ES/RU/UK/KA, no navbar/footer). Sections: 1 Personal Information, 2 Position, 3 Work Authorization, a **Send Details Quickly** button (submits whatever is filled in; all required fields live in sections 1–3), 4 Previous Employment (most recent employer only), 5 Additional Information, 6 Upload. Every visible string is translated in the `translations` object in all 5 languages — add new text to all five. Served at the root of the `jobs.omnipropm.com` subdomain and at `/jobs` on the main site, via host/path rewrites in `vercel.json`. It posts to `/api/apply`.

## Commands

```bash
npm run dev          # Dev server on port 8080
npm run build        # Production build (outputs to dist/)
npm run preview      # Preview production build
npm run lint         # ESLint
npm run test         # Vitest (single run)
npm run test:watch   # Vitest (watch mode)
```

## Architecture Notes

- **All page data is static** — hardcoded in page components. No database.
- **Contact form** submits to `/api/contact` (Vercel serverless function) which sends email via the **Microsoft Graph API** (`/users/{mailbox}/sendMail`, app-only OAuth2 token from Entra ID). Requires `M365_TENANT_ID`, `M365_CLIENT_ID`, `M365_CLIENT_SECRET`, and `NAMECHEAP_EMAIL` (the licensed mailbox that sends, e.g. `info@omnipropm.com`) env vars. Optional `CONTACT_RECIPIENT` overrides the recipient (defaults to the mailbox itself) — used to redirect to a test inbox locally. Rate-limited to 3 requests per IP per 60s (in-memory). Field caps: name/email 200, subject 500, message 5000.
- **Quick quote form** (`/quickquote`) submits to `/api/quickquote`, which reuses the same Graph API mailbox/env vars and recipient logic as `/api/contact` (`M365_*`, `NAMECHEAP_EMAIL`, optional `CONTACT_RECIPIENT`); subject `[OMNI Quick Quote] <organization|name|email>`. Server requires only `phone` (≥7 digits) and `email`; caps: name/organization/email 200, phone 50, message 5000. Rate-limited 3/IP/60s.
- **Schedule email** (`/api/schedule-email`) is called cross-origin by the separate Firebase work-order app (`https://omni-management-81ded.web.app`, source `C:\omni-workorders\index.html`, not in this repo) from its Schedule → Email button. It is **not** an open relay: CORS allows only that app's origins, and it requires a Firebase ID token whose `users/{uid}` doc (read via Firestore REST with the user's own token, so forged/expired tokens fail) has `role == "admin"`. Body: `{idToken, to[1–8 emails — the app's saved Email Groups hold up to 8], title, property, items[≤300 of {date,time,label,desc,loc,type}], eventId?, occDate?, docTitle?, subject?, pdf?}`; `subject` (≤150 chars, control chars stripped) is the email subject line built by the app — schedule: `<property> - Maintenance Schedule <period>`, work order: `Work Order - <property> - <last 4 digits>`, event: `<Inspection|Scheduled Work> - <property> - <title> (MM/DD/YYYY)`; when omitted the server falls back to `<docTitle> — <property> — <title>`; `docTitle` (≤40 chars, default "Work Schedule") is the heading/subject word (the app sends "Work Order" when emailing a work order); `pdf` = `{name: "*.pdf", data: base64}` is a ready-made PDF the app generated (its work-order PDF) that the server validates (name pattern, base64, `%PDF-` header, ≤3.6M base64 chars ≈ 2.7 MB) and attaches; when `eventId` is given (single schedule event emailed from the app; `occDate` = YYYY-MM-DD of the occurrence) the server reads `scheduleEvents/{eventId}` with the caller's token, builds that date's file list (**series-wide `attachments` + `occurrenceAttachments.d<YYYYMMDD>` — see below**), downloads those files from Storage and attaches them to the email — images resized (≤1200px JPEG) and shown inline (`cid:`), PDF/Word/Excel attached as-is — within a ~2.6 MB raw budget (Graph's ~4 MB request limit); files over budget / unreadable are listed under "Not attached" and returned in the response `skipped` array (`attached` = count); the HTML (OMNI logo from `public/email/omni-logo.png`, property, items grouped by date, bold "Click Here to log into Client Portal" line linking to `https://www.omnipropm.com/clients`) is built and escaped server-side. **Work orders, inspections and scheduled work are all emailed with the app's formatted PDF** (`pdf`); for those the body may also carry `woId` (work-order `attachments` are read from `workOrders/{woId}`, same way as event files) or `eventId`, plus `inPdf` = names of files the PDF already shows completely (images among them are not attached again; a too-large one is not reported as skipped). With a PDF, the original files only get what is left of a ~2.8 MB total (PDF included). Sends from the `NAMECHEAP_EMAIL` mailbox (info@omnipropm.com) via Graph, saved to Sent Items. Rate-limited 5/user/10 min. Needs the same `M365_*` + `NAMECHEAP_EMAIL` env vars; no extra ones. Must be called on the apex domain (`omnipropm.com`) — `www.` 307-redirects, which breaks the CORS preflight.
- **Work-order photo proxy** (`/api/wo-photo`) exists because the Firebase Storage bucket has no CORS rules, so the work-order app's browser code can display photos (`<img>`) but cannot `fetch()` them to embed in its "Download PDF". The app POSTs `{idToken, woId, kind: "photos"|"closePhotos", index}`; the endpoint reads that `workOrders/{woId}` doc from Firestore REST **with the caller's own ID token** (security rules decide access), takes the image URL from the doc (never from the request; must be this project's Storage bucket), fetches it, and returns it auto-rotated, ≤1400px, JPEG q80 (`sharp`, a dependency) so it stays under Vercel's 4.5 MB response limit. Same CORS allowlist as `/api/schedule-email`; 150 photos/user/10 min. If the bucket ever gets CORS rules (`gsutil cors set`), the app could fetch photos directly instead.
- **Event attachment proxy** (`/api/event-file`) is the same idea as `/api/wo-photo` but for attached files: `scheduleEvents/{eventId}.attachments[index]` or, when `woId` is sent instead of `eventId`, `workOrders/{woId}.attachments[index]` (documents added to a work order; uploaded to Storage under `workOrders/{woId}/file_*`, pictures stay in `photos`). The URL must be in this project's Storage bucket under the matching folder. The app POSTs `{idToken, eventId | woId, index, date?, offset?}` (`index` points into the same combined file list as above for `date`), the endpoint reads the event doc as the caller, fetches the file and returns an image as upright ≤1600px JPEG (`sharp`) or a PDF unchanged (≤4.2 MB in one response — Vercel's ~4.5 MB limit; without `offset` larger → 413). **Big PDFs come in pieces:** with `offset` (0, 3.5 MB, 7 MB…) the endpoint reads just that slice from Storage (HTTP `Range`; falls back to slicing the whole file if Storage ignores it) and returns ≤3.5 MB plus an `X-File-Size` header (exposed via CORS) so the app (`fetchEventPdfBlob`) can join the pieces; PDFs over 25 MB → 413. Word/Excel → 415 (not previewable). The app rasterizes PDF pages with pdf.js (loaded from cdnjs on demand) so attachments appear inside the printed page and the generated PDF. 120 files/user/10 min; same CORS allowlist.
- **Schedule-event files are per date for repeating events.** A repeating event (weekly/monthly) is ONE `scheduleEvents` doc whose occurrences are generated on screen, so its `attachments` array is shown on every date (series-wide files, e.g. a blank checklist). A file for just one date (e.g. that day's signed report) is stored in `occurrenceAttachments.d<YYYYMMDD>` (a map of arrays; written with a dotted-path update so other dates are untouched). Non-repeating events only use `attachments`. In the app, `eventFilesFor(e, date)` returns series files + that date's files; the editor's "Add new files to" chooser defaults to "This date only". Both API endpoints above apply the same rule server-side (ignored when the event has no `repeat`).
- **Local API testing**: `npm run dev` (Vite, port 8080) does **not** serve `/api/*`. Use `vercel dev` (serves app + functions on port 3000). The Graph *sender* must be a real licensed M365 mailbox — only the recipient can be changed for testing via `CONTACT_RECIPIENT`.
  - **Gotcha**: once the project is linked, `vercel dev` pulls the cloud *Development* env vars and **ignores `.env.local`**. Inject local secrets via the process env instead: `npx dotenv-cli -e .env.local -- vercel dev --listen 3000`. Verify with a temporary `api/*.ts` that echoes `process.env[...].length` (no underscore prefix — Vercel ignores `_`-prefixed api files).
  - The SPA fallback route in `vercel.json` is `/((?!api/|@|.*\.).*)` → `/index.html` so it doesn't swallow Vite dev modules (`/src/*`, `/@vite/*`) under `vercel dev`.
- **Jobs application** (`public/jobs.html`) posts JSON to **`/api/apply`** (Vercel serverless function). The endpoint generates a PDF of the application with `pdf-lib` (Unicode font DejaVu Sans fetched once from jsDelivr and cached on the warm instance — covers Latin+Cyrillic; falls back to Helvetica with non-Latin chars stripped if the fetch fails) and emails it via the **Microsoft Graph API**, reusing the same env vars as `/api/contact` (`M365_TENANT_ID`, `M365_CLIENT_ID`, `M365_CLIENT_SECRET`, `NAMECHEAP_EMAIL`). The applicant's optional uploaded resume is attached as a second file. Recipient resolves to `JOBS_RECIPIENT` → `CONTACT_RECIPIENT` → the mailbox itself. Rate-limited 3/IP/60s. Caps: applicant name 200, section title 200, field label 200, field value 5000; resume base64 ≤ 4.4M chars (~3MB raw, kept under Vercel's ~4.5MB body limit — client also enforces a 3MB cap).
- **Subdomain routing** (`vercel.json`): uses **legacy `routes`** (not `rewrites`) because a high-level `rewrite` is skipped when the path matches a static file — and `/` already resolves to `index.html`, so a host rewrite for the root never fires. With `routes`, a host-conditional rule for `/` placed **before** the `{ "handle": "filesystem" }` phase overrides `index.html` and serves `/jobs.html` at the root of `jobs.omnipropm.com`. `/jobs` maps to it on any host; the SPA catch-all (`/((?!api/|@|.*\\.).*)` → `/index.html`) stays last, after the filesystem phase. `/api/*` is served by the filesystem phase (functions), so it is intentionally NOT rewritten — the jobs form can still POST to `/api/apply`. Add `jobs.omnipropm.com` to this Vercel project (DNS is a `CNAME jobs → cname.vercel-dns.com`, proxy OFF, managed at Cloudflare).
- **Short redirects** (`vercel.json`, 302 routes before the filesystem phase): `/1006` sends visitors to a shared SharePoint folder; `/clients` sends them to the client/tenant login portal (`https://omni-management-81ded.web.app/`, same app as the Navbar/Footer "Client Login" link). To change a target or add more short links, edit that route's `Location` header (`www.` also works — it first 307s to the apex domain).
- **Services page** supports hash-based smooth scrolling (e.g. `/services#building-maintenance`).
- **Industry Expertise page** supports hash-based smooth scrolling (e.g. `/industry-expertise#nonprofit`), same pattern as Services.
- **Navbar responsive breakpoint is `lg` (1024px), not `md`** — at 768–1023px (tablet) there isn't enough width for logo + tagline + full nav + Client Login button in one row, so tablets get the mobile hamburger nav. Don't switch this back to `md:` without re-checking that width budget. Index's mobile quick-access bar uses the same `lg:hidden` breakpoint to match.
- **Path alias**: `@/*` maps to `./src/*`.
- **Brand fonts**: Playfair Display (headings via `font-display`), Source Sans 3 (body via `font-body`) — loaded from Google Fonts in index.css.
- **Brand colors**: navy (dark blue), gold (accent), cream (light backgrounds) — defined as CSS variables.
- **shadcn/ui components** are generated into `src/components/ui/` — modify via shadcn CLI, not by hand.
- **Navbar** is fixed with `pt-[72px]` offset on main content. Mobile has a hamburger menu.

## Content & Brand Reference

**Services** (Services.tsx — name → hash id → lucide icon):
| Service | Hash id | Icon |
|---|---|---|
| Property Management | `property-management` | Building2 |
| Building Maintenance | `building-maintenance` | Wrench |
| Tenant Relations | `tenant-relations` | Users |
| Compliance & Safety | `compliance-safety` | Shield |
| 24/7 Emergency Response | `emergency-response` | Clock |
| Financial Management | `financial-management` | BarChart3 |

**Contact info** (hardcoded in Contact.tsx; address/phone/hours also implied elsewhere):
- Address: 45-16 251st Street, Suite 132, Little Neck, NY 11362
- Phone: (212) 460-5000
- Email: info@omnipropm.com (mailto link)
- Hours: Mon–Fri: 9AM – 5PM

**Brand colors** (HSL CSS vars in `:root`, `src/index.css`):
- navy / primary: `220 50% 32%` (also `--navy-light: 220 35% 44%`)
- gold / accent: `24 100% 50%` (also `--gold-light: 24 85% 65%`)
- cream: `45 30% 95%`
- `--radius: 0.375rem`

**Active assets** (`src/assets/`): `omni_logo.png` (navbar), `omni_backgound.png` (Index hero bg), `about-building.jpg` (About), `logo-mocs.png`/`logo-acco.png`/`logo-nyc-dhs.png`/`logo-nyc-dss.png`/`logo-dhs-dss.png`/`logo-passport.png`/`logo-childrens-rescue-fund.png`/`logo-new-brooklyn-development.png` (partner/vendor logo grid on Industry Expertise's Nonprofit Organizations section). Unused: `hero-nyc.jpeg`, `logo.png/.svg`, `logo-bg.png/.svg`, `logo-staging.png`.

**Key copy**: Home hero — "Your Building, Professionally Managed. Your Tenants, Always Connected."; tagline "Built on Trust, Driven by Excellence." Company is "OMNI Management LLC", founded by NYC real-estate veterans, serving all five boroughs. About/Contact/Services/Industry Expertise hero boxes are short — just the gold eyebrow label, no H1 (matches About's original style).

## Conventions

- Tailwind utility classes for all styling (no CSS modules)
- Component files use PascalCase
- Pages are top-level route components in `src/pages/`
- Use `cn()` from `@/lib/utils` for conditional class merging
- Icons imported individually from `lucide-react`
