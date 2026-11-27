# Flow — /admin analytics page

Data source: GoatCounter API (`hyeyoungjo.goatcounter.com/api/v0`), called from the browser.
The token lives only in that browser's localStorage. The page is `noindex`, not linked from the nav,
and left out of the sitemap.

## 1. Token gate — first visit, or after "Forget token"
- Sees: title "Analytics", one field "GoatCounter API token", Save button, a link to where the
  token is created (GoatCounter → Settings → API, permission "Read statistics" only).
- Save → the token is tested with one API call → dashboard.
- Error: token rejected → message under the field, field keeps its value.

## 2. Dashboard (Simple Analytics layout)
1. **Range bar**: `Last 30 days` · `Last 12 months` toggle, and `‹ ›` to step back/forward one period.
2. **Numbers** (2): Visitors, Pageviews. Each with ↗/↘ % vs the previous period of the same length
   (Plausible). Arrow + sign carry the meaning, not colour alone.
3. **Trend chart**: visitors per day (30 days) or per month (12 months); previous period as a faint
   dashed line. A visually hidden table carries the same numbers for screen readers.
4. **Pages**: top pages with faint bars and their own ↗/↘ %. "Show all" expands the list.
5. **Locations** (Plausible map): single-hue world map; tabs `Map · Countries · Regions`.
   The lists name countries in text; the map is decorative next to them.
6. **Referrers**: top sources (Google, Scholar, X, direct…), compact list.
7. Footer: "Open GoatCounter" link, "Forget token" button.

States
- Loading: grey placeholders in each block, layout does not jump.
- Empty: "No visits in this period yet."
- Error (network / rate limit): one line at the top with "Try again"; blocks keep the last data.
- Token expired/revoked → back to screen 1 with a note.
