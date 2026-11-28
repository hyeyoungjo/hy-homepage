# Decisions — /admin analytics page

- 2026-11-27 — Analytics provider: GoatCounter (free, no cookies, keeps full history for year-over-year).
  Rejected Cloudflare Web Analytics (short retention, needs a server-side proxy for a custom page)
  and Google Analytics (cookies, consent banner, heavy script).
- 2026-11-27 — Own dashboard at `/admin` instead of GoatCounter's UI. Token lives in the browser's
  localStorage only; page is `noindex` and excluded from counting.
- 2026-11-27 — Direction: Simple Analytics whitespace + Plausible change arrows + Plausible
  single-hue map. Rejected coloured change badges (Umami, Counter.dev).
- 2026-11-27 — Prototype approved as deployed (commit 62ca944): 30 days / 12 months toggle with
  ‹ › stepping, big numbers with ↗/↘ %, trend chart with the previous period dashed, Pages,
  Referrers, Map · Countries · Regions tabs, Open GoatCounter / Forget token.
