# OATSIDE client dashboard

A read-only, password-protected paid media dashboard for OATSIDE, prepared by
MajorForm. It is a client-facing build of the internal MajorView dashboard
(`Amirul-MajorForm/optimisation-lens`), deployed as its own Railway service so
the two can change independently.

**What the client sees**
- **Brand Lens**: per market (SG, MY, PH, VN; ID and TH only when they have
  data), TikTok / Meta / Google KPI tiles and tables (Spend, Impr., Reach, Video
  Views, Clicks, CTR, CPM, CPC, CPLV for traffic campaigns, ThruPlay and CPTP for
  Meta views campaigns), plus **goal tracking** (actual vs goal, % above or
  below, trend vs the previous period).
- **Commerce Lens**: Meta CPAS and commerce campaigns (Spend, Revenue, ROAS,
  Orders, CPA, totals), and a monthly chart since `COMMERCE_TREND_START` in SGD
  with platform filters.
- **Commerce vs previous month**: Spend, Revenue, ROAS and Orders show the
  % change against the same dates one month earlier (4 to 10 Nov vs 4 to 10 Oct;
  Last month vs the month before), on the KPI tiles, each campaign and the total
  row. Ranges longer than a month compare with the equal-length period just
  before. Spend changes are shown neutral (grey); the others green / red.
  Campaigns renamed each month (e.g. "... Oct 2026") have no campaign-level
  comparison, but are still in the table totals.
- **Language split** (Commerce Lens, Meta and TikTok): the "Aa" button on a
  campaign expands it into one row per ad language (EN / BM in MY, EN / BI in
  ID ...), read from the language code in each ad's name, with share of spend
  and the best-ROAS language marked (among languages with at least 10% of spend).
- **Daily trend chart** per campaign (CPM / CTR / CPLV, ROAS in Commerce Lens).
- **Loading screen**: the OATSIDE logo fills up with a wave (black, or yellow in
  dark mode) while the app starts and until the first numbers arrive after
  sign-in (20 seconds at most), with messages that change on long waits. It is
  in `index.html` so it shows on the very first paint; a still logo is shown
  when the device asks for reduced motion.
- **Weekly insights** per market, below the tables on both lenses (see
  "Weekly commentary" below).
- **Top ads** per campaign (Meta and TikTok), in the same panel: the 12
  highest-spend ads with a creative preview (image, playable video, and for Meta
  a "view ad as it appears" link and the ad headline), plus spend, impressions,
  CTR, CPM and ThruPlays / video views (ROAS and orders in Commerce Lens), and
  for video ads the **view rate**: 6-second views / impressions on TikTok,
  3-second views / impressions on Meta (TMR has no 6-second view for Meta).
  Loaded only when the tab is opened: the numbers first (one quick TMR
  request), then the previews in a second request. TikTok's first video lookup
  for an account can take TMR past its 60s limit while later ones take ~10s, so
  a failed preview query is retried once in the background straight away and
  the panel checks back every 20s (3 times), filling the previews in when they
  arrive. The numbers show throughout; if the retry fails too, the cards say
  "Preview not available" and previews are not retried for 5 minutes.
- Date presets: last 7/14/30/60/90 days, month / quarter to date, this month,
  last month, custom.

**Left out on purpose** (agency internal): Sales Lens, LOW SPEND tags, the
October ICD exception note, Opti Notes, pacing / budget columns, naming-rule
footnotes, "not counted" ad lists, sheet status / hidden-row warnings, FOREX
notes and raw error messages. Errors are shown as friendly messages; details go
to the Railway logs.

## Speed
Each TMR query takes ~10–15 s and requests go out one at a time, so a cold
first visit needs about a minute. To avoid that:
- **Stale-while-refresh cache:** tables, goals and Commerce stay fresh for 10
  minutes, then are served instantly for up to 6 hours while a fresh copy loads
  in the background.
- **Warm default view:** every 20 minutes the server pre-loads what a visitor
  sees first (Last 7 days: Brand, goals with trend, Commerce, monthly chart),
  ~14 TMR requests per 20 minutes. `WARM_CACHE=false` turns it off.
- **Background yields to visitors:** background queries (goal trend,
  vs-previous-month, commentary, warming) start only after the dashboard has
  been quiet for 6 s (or they have waited a minute); the Monday commentary run
  waits for 2 quiet minutes.
- The loading screen shows for at most 4 s; then the dashboard appears with
  placeholders.

If MajorView and this dashboard use the same TMR API key, they share TMR's
limit of 15 requests per minute; a separate key for this service avoids that.

## Weekly commentary
Every **Monday at 12:00 Singapore time**, the server takes last week (Mon–Sun)
and the week before for each market, Brand and Commerce, and has Claude
(`claude-opus-5-5`, server-side refusal fallback on) write the commentary in
the structure of MajorForm's weekly-commentary template: executive summary,
then per platform and campaign type the spend and primary metric (CPM, CPLV,
CPV, ROAS / CPA) week on week with the 12-week average, and 2–3 sentences of
interpretation. Every number is computed by the server (`backend/commentary/facts.js`);
Claude only writes the words, and is told to use no other numbers.

- **Review first:** drafts are visible only to MajorForm editors. Sign in with
  the editor password: the box shows *Generate now / Regenerate*, *Edit* (Markdown
  with a live preview) and *Publish to client*. The client sees only the
  published text; edits after publishing stay hidden until published again.
  `COMMENTARY_AUTO_PUBLISH=true` publishes scheduled drafts straight away.
- **Missed runs:** if the service was down at 12:00 it catches up on start; a
  failed run is retried every 30 minutes (up to 5 times). If the 12-week history
  can't be loaded, the commentary is still written, without 12-week averages.
  Editors see the last Monday run's result (or why it failed) in the box.
- **Storage:** `DATA_DIR/commentary.json` with the last 20 versions per entry.
  **Attach a Railway volume** and point `DATA_DIR` at its mount path, or
  commentary is lost on every redeploy.
- **Data load:** about 25 TMR queries per Monday run (this week, last week and
  12 weeks for every market), at background priority.

## Security model
- **Login**: two shared passwords: `DASHBOARD_PASSWORD` for OATSIDE (view only)
  and `EDITOR_PASSWORD` for MajorForm (also drafts, edits and publishes the
  weekly commentary). The role is signed into the session cookie and checked on
  the server for every commentary change. Sessions are signed,
  httpOnly, SameSite=Lax cookies (Secure over HTTPS), valid 7 days by default.
  Changing the password or `SESSION_SECRET` signs everyone out. Sign-in is rate
  limited (5 failures per IP per 15 minutes, plus a global cap).
- **OATSIDE data only**: the team id and every TMR account id are hard-coded in
  `backend/tmr.js`. `queryTMR` refuses any request whose team or accounts are not
  on that allowlist. The browser never sends account ids, team ids or field
  lists; it only picks a date range, and (for trend charts) a campaign the
  dashboard itself listed. Goal rows are kept only when their Brand is OATSIDE.
- **No open endpoints**: every `/api` route except `/api/session`, `/api/login`
  and `/api/logout` needs a session; there are no proxy-style endpoints.
- **Headers**: strict CSP, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`,
  HSTS over HTTPS, `noindex`. No CORS headers are sent, and `/api` requests from
  any other origin are refused.

## Deploy on Railway
1. New service from this repo (`Amirul-MajorForm/brand-reporting`).
   `railway.json` sets the build (`npm run build`), start (`npm start`) and the
   `/health` check.
2. Variables:

   | Variable | Required | Notes |
   |---|---|---|
   | `TMR_API_KEY` | yes | Server side only, never sent to the browser |
   | `DASHBOARD_PASSWORD` | yes | Shared with OATSIDE; 16+ characters |
   | `EDITOR_PASSWORD` | for commentary | MajorForm's editor login; must differ from `DASHBOARD_PASSWORD` |
   | `ANTHROPIC_API_KEY` | for commentary | Claude API key (server side only) |
   | `DATA_DIR` | for commentary | Mount path of a Railway volume, e.g. `/data` |
   | `COMMENTARY_AUTO_PUBLISH` | no | `true` publishes Monday drafts without review (default: review first) |
   | `COMMENTARY_MODEL`, `COMMENTARY_RUN_HOUR_SGT`, `COMMENTARY_ENABLED` | no | Defaults `claude-opus-5-5`, `12`, on |
   | `SESSION_SECRET` | yes | `openssl rand -hex 32` |
   | `APP_ORIGIN` | recommended | Public URL, e.g. `https://oatside.up.railway.app` |
   | `TMR_TEAM_ID` | no | Defaults to the MajorForm team |
   | `GOALS_SHEET_PUB_URL`, `GOALS_BRAND_GID`, `GOALS_FX_GID` | no | Defaults to the MajorPace sheet |
   | `COMMERCE_TREND_START` | no | Default `2026-01-01` |
   | `TMR_TIMEOUT_MS`, `SESSION_TTL_HOURS`, `LOGIN_MAX_FAILURES` | no | |
   | `OTHER_CLIENT_NAMES` | no | Comma-separated client names whose campaigns are always hidden (NOBO is shown) |
   | `PREVIEW_TIMEOUT_MS` | no | How long one Top ads preview query may take (default 70000, TMR stops at ~60s) |

3. Generate a domain (Settings > Networking), then set `APP_ORIGIN` to it.
4. Run one instance only (rate limits, cache, the TMR queue and the Monday
   scheduler are in memory), and keep App Sleeping off so the Monday 12:00 run
   happens on time.
5. For the weekly commentary: add a volume (Service → Settings → Volumes, e.g.
   mounted at `/data`), set `DATA_DIR=/data`, `EDITOR_PASSWORD` and
   `ANTHROPIC_API_KEY`.

## Before go-live
- [ ] **Publish only what the server needs from MajorPace.** The whole sheet is
      currently published to the web, including other clients. Prefer publishing
      a dedicated OATSIDE goals tab and the FOREX tab only (File > Share > Publish
      to web > select the tabs), then set `GOALS_SHEET_PUB_URL` / `GOALS_*_GID`.
- [ ] **TMR quota is shared** with the internal dashboard if both use the same
      team / key (15 run-query requests per minute). Each service queues its own
      requests, so heavy use of both at once can slow each other down.
- [ ] Branding uses the official OATSIDE logo (`frontend/public/logo-*.png`)
      and the oatside.com palette (black, `#F7DF53` yellow, `#487CBA` blue,
      `#F2F2F2` grey, red / green accents), all set in `frontend/src/brand.js`.
      Confirm with OATSIDE that they're happy with it. Their site's heading
      font (Recoleta) is a licensed font and is not used here.
- [ ] Choose a long password and share it with OATSIDE through a private channel.

## Known limitations
- Markets come from the **account** for Meta and TikTok rows (TMR's
  `account_id` / `advertiser_id` dimension), so a campaign named `ID_...` run
  from the SG Meta account shows under SG in SGD. If TMR ever rejects that
  dimension, the app falls back to the campaign-name prefix automatically (logged
  as `[TMR] retrying without ...`). Google is SG / VN only and uses the prefix.
- ID Meta CPAS bills in two currencies (IDR and SGD), so Commerce Lens shows two
  separate CPAS blocks for ID instead of one total.
- TikTok has no ThruPlay; TikTok views campaigns show a dash for ThruPlay / CPTP.
  TikTok also refuses Reach summed over more than one day, so TikTok Reach shows
  a dash for multi-day ranges.
- Ad preview links from TMR are signed CDN URLs that expire (Meta after a few
  days, TikTok after about 24 hours). They are fetched fresh with each load and
  never stored; a tab left open past expiry shows "Preview not available" until
  refreshed. Only https links on Meta / TikTok hosts are passed to the browser,
  and the page's CSP allows images and video from exactly those CDNs. Google has
  no Top ads (search ads are text only).
- Some OATSIDE ad accounts are shared regional accounts. Campaigns whose name
  mentions another client are dropped from every TMR result before anything
  else uses it. The list is `OTHER_CLIENT_NAMES` (default
  `Yoga Movement,Blackmores,BlueSG`). NOBO campaigns (e.g. "Nobo Kids" in the ID
  TikTok account) are intentionally included in this dashboard. "Strong" is
  left out of the default because the word could appear in OATSIDE campaign
  names. Dropped rows are logged as `[filter] dropped ...`.
- Signing out clears the cookie in that browser; to end every session at once,
  change `SESSION_SECRET` (or the password).

## Development and tests
```bash
npm run build          # frontend + backend dependencies, frontend bundle
npm test               # API, login, isolation and security tests (fake TMR server)
npm run test:e2e       # Playwright checks at 1280px and 1440px (needs the build)
npm run dev            # local preview on fake data; prints URL and password
```
The fake TMR server (`tests/fake-tmr.js`) returns real-shaped numbers for every
OATSIDE account and also holds another client's accounts, so the tests can prove
those are never requested or returned.
