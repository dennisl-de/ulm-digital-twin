# State — Ulm & Neu-Ulm Live Data Hub (v2.2)

- **Tier:** Tier 2 (Solo-Production, `active/ulm-digital-twin`)
- **Current Milestone:** v2.2 Realistic 2D/3D Vehicles, Constant-Size Stop Dots & Silhouette Delay Outlines (Branch `feat/v2-2-realistic-vehicles-stops`, awaiting Preview approval)
- **Last Updated:** 2026-12-15

## Completed
- **v2.2 Polish (`feat/v2-2-realistic-vehicles-stops`):**
  - **Constant-Size Stop Markers:** Replaced geo-scaled perpendicular tick lines (`trip-stop-ticks`) with crisp constant-pixel-size `trip-stops` circle dots (white core + route-colored ring, filled terminals, faded passed stops, zoomed-in stop names ≥ 14.8) that stay compact at every zoom level.
  - **Direct Silhouette Delay Outlines:** Removed `vehicles-delay` circles completely; delays now render as crisp amber (≥ 3 min) or red (≥ 6 min) outlines directly around each 2D vehicle silhouette, SDF arrow halo, and 3D vehicle footprint.
  - **Realistic Colorful 2D & 3D Vehicles (Zero Extra Deps):** Upgraded 2D top-down sprites and multi-part GPU `fill-extrusion` 3D models to realistic articulated SWU eCitaro G „Stromer“ buses (front + bellows + rear, SWU blue mask & side panels, white roof, dark window band, sky battery pods), SWU Avenio trams, DB ICE, DB Regio, and FlixBus coaches.
- **v2.1 Live on `main` (`093f516`):** Private data moat, full vehicle routes, 12h weather + fixed rain radar, live traffic corridors, Ulm+Neu-Ulm bike counters, instant City-Pulse.
- **v2.0 Live on `main` (`9fa4919`):** Clean-slate 2D-first 60-FPS live hub, split lazy APIs, `/zahlen` analytics, and 30-min Collector v2.

## Next
- User review of Vercel Preview URL on PR (`feat/v2-2-realistic-vehicles-stops` → `main`) and explicit merge approval.
- Add optional free API keys later in GitHub Actions Secrets + Vercel Env Vars:
  - `TANKERKOENIG_API_KEY` (live fuel prices + hourly Tank-Timing curve)
  - `DB_CLIENT_ID` & `DB_API_KEY` (official DB Timetables Ulm Hbf & Neu-Ulm archiving)
  - `MOBILITHEK_API_KEY` / `MOBILITHEK_BAUSTELLEN_URL` (BayernInfo Neu-Ulm roadworks)
