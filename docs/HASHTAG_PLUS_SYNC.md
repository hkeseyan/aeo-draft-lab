# Private Hashtag+ ROS / BLEND / STREAM sync

**Personal-only architecture** for storing daily **Hashtag+ Basketball** projections (`ros`, `blend7`, `blend14`, `blend30`, `stream7`, `stream14`, `stream30`) in Draft Lab without storing Hashtag login cookies on Cloudflare Workers or exposing Hashtag data to guests or other users.

## Why this design

- Hashtag Basketball has **no public API, CSV export, or JSON download** even on Hashtag+ ($2.50/mo Patreon).
- Logged-out views cap at **Top 30** players; signed-in Hashtag+ unlocks `SHOW = All` (459+ rows) and daily updates.
- Hashtag's [Terms & Conditions](https://hashtagbasketball.com/terms-conditions) prohibit **redistribution or republication** without written consent.

Because of that:
1. **No credentials or cookies leave your Mac mini.** The Cloudflare Worker never logs in to Hashtag+.
2. **All routes are strictly private (Google admin session OR dedicated `HASHTAG_SYNC_TOKEN` header) with `Cache-Control: no-store` and no wildcard CORS:**
   - `PUT /api/nba/ros-projections` — sanitize (strict stat-field allowlist) and store one mode under KV `nba:ros:hashtag-plus:<mode>`.
   - `GET /api/nba/ros-projections` — metadata summary across stored modes (`count`, `updatedAt`, `sourceUpdatedAt`, `source`).
   - `GET /api/nba/ros-projections?mode=blend14` — return that mode's snapshot to the admin only.
   - `DELETE /api/nba/ros-projections?mode=<mode|all>` — clear one or all snapshots cleanly (must run before ever opening Draft Lab to friends or commercial users).
3. **Shared parser:** `hashtag-parser.js` extracts `parseNbaHashtag()` so `worker.js` and the local Mac mini CLI parse the exact same ASP.NET `GridView` HTML format.

## Usage (local Mac mini)

Dry-run against a saved HTML page from your signed-in Hashtag+ session:

```bash
node scripts/sync-hashtag-plus.mjs --html /path/to/projections.html --mode ros --dry-run
```

Upload privately using the dedicated `HASHTAG_SYNC_TOKEN` secret (`wrangler secret put HASHTAG_SYNC_TOKEN`, never passed as a CLI argument):

```bash
HASHTAG_SYNC_TOKEN=... node scripts/sync-hashtag-plus.mjs --html /path/to/projections.html --mode blend14
```

Clear all stored snapshots:

```bash
curl -X DELETE -H "x-sync-token: $HASHTAG_SYNC_TOKEN" \
  "https://aeo-draft-lab.hkeseyan.workers.dev/api/nba/ros-projections?mode=all"
```

## Before sharing or selling Draft Lab

Delete all `nba:ros:hashtag-plus:*` snapshots (`?mode=all`), disable the local Mac mini sync job, and switch to a licensed projection feed or user-supplied CSV imports.
