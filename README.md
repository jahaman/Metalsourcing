# Metal Sourcing — metalsourcing.ca

Requests for quote from manufacturers in Canada and the US buying aluminum in production volumes. They send custom parts with drawings (DXF, DWG, STEP, STL, IGES, PDF, ZIP), standard shapes from the catalog, shapes drawn on the site, and other aluminum (sheet, plate, bar, tube, fabrication, finishing). Each line has order quantity, annual usage and required delivery. The company form asks for annual aluminum purchases, mill origin (best cost, North American only, offshore), documents and NDA. Alummerce then quotes from Canadian extruders or offshore mills. Extruder names and die numbers are visible in the admin only. No prices or payment on the site.

Runs as a Cloudflare Worker with a D1 database. Nothing to build: Cloudflare deploys every push to `main` (Workers Builds, `npx wrangler deploy`).

## What's where

| Path | |
|---|---|
| `src/index.js` | Router, language (EN/FR), error handling |
| `src/site.js` | Public pages: home, catalog, search, profile, custom builder, request list |
| `src/resources.js` | /resources: choosing alloy and temper (strength, forming, machining, welding, finishing, corrosion, design) |
| `src/api.js` | `/api/match`, `/api/profiles` (customer-drawn profiles, saved as *pending*), `/api/requests` |
| `src/admin.js` | `/admin`: requests, profiles and dies, extruders, options |
| `src/db.js` | Tables (created on first request), extruders and options for an empty database |
| `src/import.js` | Loads the standard die catalogs and pasted die lists (admin → Extruders → Import a die list) |
| `data/catalog.json` | Standard dies of Extrudex, Can Art and Signature, grouped into profiles |
| `data/sources/`, `scripts/` | The source tables and the scripts that build `data/catalog.json` |
| `src/catalog.js` | Queries and search (understands "2 x 2 x 1/8 angle", "square tube 1", mm) |
| `src/files.js` | Uploaded drawings: R2 bucket `FILES` when bound, otherwise stored in D1 (1.5 MB chunks); admin download only |
| `src/mail.js` | New-request e-mail via Cloudflare Email Routing (optional) |
| `src/i18n.js` | English and French text |
| `public/shapes.js` | Shape geometry, weight per foot and SVG drawings (used by the browser and the Worker) |
| `public/app.js`, `public/app.css` | Front-end |

## First-time setup (Cloudflare dashboard)

1. **Admin password:** go to Workers & Pages → *metalsourcing* → Settings → Variables and Secrets. Add a **Secret** named `ADMIN_PASSWORD`, then sign in at `/admin`.
2. **Domain:** go to Settings → Domains & Routes → Add → Custom domain → `metalsourcing.ca` (and `www.metalsourcing.ca`).
3. **Drawing storage (recommended):** uploads work now, stored in D1. For large volumes, turn on R2 (dashboard → R2), then add `"r2_buckets": [{ "binding": "FILES", "bucket_name": "metalsourcing-files" }]` to `wrangler.jsonc`. New uploads go to R2, and older ones stay readable from D1.
4. **Request e-mails (optional):**
   - Turn on Email Routing for metalsourcing.ca and verify the address that should receive requests.
   - Uncomment `send_email` and `vars` in `wrangler.jsonc` with that address.

The D1 database `metalsourcing` is created on the first deploy. The tables and sample data are created on the first page view.

## Data

- **Extruder names and die numbers are admin only.** The public site shows sizes, weights and how many extruders run each profile. Admin → Profiles: pick a shape or search a die number to get each extruder's dies side by side. A request in the admin lists the dies of every line.

- `data/catalog.json` holds the standard dies of four mills, grouped into profiles. Jindal Aluminium (India, offshore) adds 1,358 metric standard sections, matched to shapes by checking the catalog weight. One profile (shape and size) lists every extruder's die for it:
  - Extrudex: 405 dies, from their PDF catalog.
  - Can Art: 576 dies, from canart.com → Standard Shapes.
  - Signature Aluminum Canada: 1,144 dies, from signaturealum.com → Standard Extrusions. The source is in mm and is converted to inches.
- Corner radii (inside fillets, tube and bar corners) are part of a profile and drawn. A die with a 1/4" fillet is a different profile from a sharp-cornered one of the same size. Radii under 1/32" count as sharp.
- Dies join the same profile when every dimension is within 0.002". This covers sizes written differently, such as 3/16" as 0.187, 0.188 or 4.76 mm.
- Angles and rectangular tubes are stored longer side first.
- The Worker loads the catalog by itself when `version` in the file changes. Profiles and dies already in the database are kept, and the first load removes the old sample data.
- **More extruders:**
  1. Add the extruder in admin → Extruders.
  2. Click "Import a die list…" and paste their list. The first line names the columns: `die`, `shape`, the shape's dimensions, then `notes`.
  The import page lists the dimension columns for each shape.
- **Rebuilding the file:**
  ```
  python3 scripts/build_catalog.py data/sources/extrudex.txt data/sources/canart.json data/sources/signature.json /tmp/dies.json
  node scripts/jindal_standard.mjs data/sources/jindal_rows.json /tmp/jindal.json
  node scripts/group_catalog.mjs data/catalog.json /tmp/dies.json /tmp/jindal.json
  ```
  Then raise `version` in `scripts/group_catalog.mjs`.
- **Skipped dies:** 9 Signature dies are left out because their listed weight does not match their dimensions (typos in the source), along with Signature's and Can Art's "miscellaneous" shapes. The group script prints the list.

## Profile library

- `/library` shows existing custom dies as drawings, by category. There are 2,533 from the Jindal catalog: windows and doors, heat sinks, grilles, furniture, machinery, transport and more.
- Customers see our reference (L-0123), the weight and the drawing, and add a profile to their quote request with quantities. The mill and its die number show in the admin (request view; Profiles search by die number).
- `scripts/jindal_library.py` cuts each drawing out of the catalog PDF into `public/lib/<hash>.png`. The file name is a hash, so the die number isn't in it, and the label and the mill's footer are left out. `data/library.json` is loaded into the `library` table when its `version` changes.

## Customer accounts

- Customers sign in with Google or with email and password (`src/auth.js`). They can then see their quote requests and status at `/account`, and their company details fill in the quote form.
- **Google Sign-In:**
  1. In Google Cloud Console → APIs & Services → Credentials, create an OAuth client (Web application).
  2. Add the authorized redirect URIs `https://metalsourcing.ca/auth/google/callback` and `https://metalsourcing.giahanghir.workers.dev/auth/google/callback`.
  3. In Cloudflare, add the secrets `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. The Google button appears once both are set.
- **Account e-mails:** email confirmation and password-reset links go out through Cloudflare Email Service once metalsourcing.ca is onboarded to Email Sending. Set that up by adding `"send_email": [{ "name": "EMAIL" }]` and `"vars": { "MAIL_FROM": "no-reply@metalsourcing.ca" }` to `wrangler.jsonc`. Until then accounts work but stay "unverified", and admin → Customers can set a new password for someone.
- **Security:**
  - Passwords are stored as PBKDF2-SHA256 (100,000 iterations).
  - Sessions are random tokens; only their SHA-256 is stored, in an HttpOnly, Secure, SameSite=Lax cookie that lasts 30 days.
  - POSTs from other sites are refused.
  - A request sent while signed in is always filed under the account's email.

## SEO

- **Titles and descriptions:** each page has a descriptive title and meta description, for example "Aluminum Angle Extrusions: 326 standard sizes" or "Heat sink aluminum extrusion profile L-1362".
- **Library URLs:** library categories have readable URLs (`/library/heat-sink-electrical-extrusions`), and every library profile has its own page with Product structured data. Old `?cat=` links redirect.
- **Languages:** English is the plain URL and French is `?lang=fr`. Pages declare their canonical URL and hreflang alternates.
- **Sitemap and robots:** `/sitemap.xml` lists every public page in both languages. `/robots.txt` is served by the Worker and points to the sitemap; search results and admin are not indexed.
- **Sharing and home page:** pages carry Open Graph and Twitter tags (`public/og.png`), and the home page has Organization and WebSite (search) structured data.
- **Metric titles:** metric sections are titled in mm, for example "125 × 38.1 × 2 mm rectangular tube".

## Local development

```
npm install
echo "ADMIN_PASSWORD=choose-one" > .dev.vars
npx wrangler dev
```
