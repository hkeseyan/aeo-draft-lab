# Draft Lab assistant — architecture plan

Status: **proposal for discussion; nothing here is built yet.** Written 2026-11-29 after the user asked to build the kind of analysis that helped in the Game of Zones auction into AEO Draft Lab. Local models on the user's **Nexus** platform could work alongside the app. The plan should extend from drafts to start/sit, waivers/adds/drops and trades.

Related: `IN_SEASON_OPERATIONS_ROADMAP.md` (coverage ledger, briefings), `ROTO_FORECAST.md` (projected roto standings), `WAIVER_DECISION_LOGIC.md` and `SCHEDULE_WAIVERS.md` (Waiver Lab), `NAVIGATION.md` (Trade Lab and H2H matchups are planned pages), `GAME_OF_ZONES_2026.md`.

## What actually helped

The Game of Zones help (2026-10-24 to 11-01) was six steps. Every step ran as a one-off script in a cloud session's scratchpad, so none of it is reusable today.

1. **Pull authoritative data.**
   - League settings, every team's roster with 2025 auction costs (pasted by the user).
   - Yahoo's official draft results, teams and current rosters, read through the connected grant.
2. **Apply the league's rules.**
   - Keeper price = last draft value + $1.
   - Undrafted players count as $1.
   - $1 reserved per open spot.
   - Departing teams' players return to the pool.
3. **Value players for this league.**
   - Roto category values (attempt-weighted FG%/FT%, TO at 0.25).
   - Linear "value $" and a top-heavy "market $" curve fitted to the league's own past prices.
4. **Simulate the other managers.**
   - Every rival's rational keeper decisions.
   - The auction inflation that follows from them (×1.26-1.37).
   - Games-cap timing for each roster shape.
5. **Project outcomes.** Roto standings with 11 slots × 82 games filled best-first, for drafted rosters and for today's rosters.
6. **Diagnose and recommend.**
   - Category gaps and cushions ("47 blocks from gaining a point").
   - Lineup tilts ("start Clingan every game: +1").
   - Trade partners with complementary needs ("Sunny is loaded with bigs but last in threes").

Steps 1-5 are deterministic arithmetic. Step 6 is arithmetic plus judgement and explanation. A language model earns its place in three spots:
- choosing which analyses to run for a question;
- reading messy input such as pasted rosters or news;
- explaining results with their caveats.

It should never be the source of a number.

## Principles

- **The engine computes, the model narrates.** Every figure in an answer comes from a tool result carrying its data snapshot time and sources. A model may rank or phrase; it may not invent values.
- **One engine, three surfaces.** The browser UI, the worker API and agent tools (MCP) call the same pure modules, so the app, a chat answer and a scheduled brief can never disagree.
- **Read-only by default.** Setting lineups, placing claims or proposing trades on a platform stays out of scope until the user approves write access explicitly, per action type.
- **Coverage honesty.** Inherited from the in-season roadmap: an unknown or stale read is never reported as safe or complete.
- **League-agnostic.** Sport packs, roster slots, category definitions and scoring settings drive everything. Nothing is hard-coded to Game of Zones.

## Layers

### 1. Data (worker + KV) — mostly exists

**Already built:**
- League registry and profiles.
- `/api/league-data` normalized snapshot.
- Yahoo reads: settings, `/api/yahoo/roto-rosters`, `/api/yahoo/draft-results`, `/api/yahoo/pending-trades`.
- Schedules (`waiver-schedules.js`).
- The projection blend and its live refresh.

**To add:**
- **Draft-result history** per league and season, so keeper cost provenance comes from Yahoo instead of a paste.
- **Transaction log:** adds, drops, trades.
- **Player news and injury feed** with timestamps.
- **Season-to-date game logs**, for the projection/actuals blend the user asked for in October.

### 2. Engine (pure JavaScript modules)

Several engines already exist:
- the category engine and recommender, inside `public/index.html`;
- `public/roto-forecast.js`;
- `public/auction-values.js`;
- `waiver-planner.js`;
- `player-context.js`.

The main refactor is to lift the browser-global engine code out of `index.html` into ES modules. The browser loads them with `<script type="module">` (no build step). `worker.js` imports them (wrangler already bundles its imports).

Modules:

| Module | Status | Does |
|---|---|---|
| valuation | extract | Points, category and roto values. Replacement levels. $ curves. |
| auction | new, from the Game of Zones scripts | Keeper cost rules, rival keeper simulation, inflation solve, value vs price review. |
| forecast | exists (`roto-forecast.js`) | Roto standings with games caps. Server-side wrapper needed. |
| gaps | new | Per-category gap to the next team and cushion to the one behind. Marginal standings points per stat. |
| h2h | new (H2H matchups page is planned) | Weekly matchup win probability per category and overall. |
| lineup | new | Start/sit optimizer: positions, per-slot caps, acquisition limits, lock rules (Sleeper Lock-In), roto cap pacing vs H2H matchup chasing. |
| waivers | exists (Waiver Lab) | Extend with category-need weighting: marginal standings points or matchup win probability per add, paired with the drop. |
| trades | new (Trade Lab is planned) | Two-sided evaluation of any proposal (standings or win-probability change for both teams). Partner finder by complementary needs. Acceptance likelihood. |

### 3. Tool API

Authenticated JSON endpoints `/api/tools/<name>?league=` wrap the engine with typed inputs and outputs plus provenance (snapshot time, sources, assumptions). The same tools are exposed over MCP by extending `draft-lab-mcp.js`.

That server is already secured: OAuth, opaque tokens, scopes. Today it allows only ChatGPT as a client and exposes two read-only trade tools.

**Additions:**
- New scopes `league:read` and `analysis:read`.
- An allowed Claude client.
- A service-token path for a Nexus agent.

**First tools:**
- `league_snapshot`
- `auction_review`
- `keeper_analysis`
- `standings_forecast`
- `category_gaps`
- `trade_partners`
- `evaluate_trade`
- `waiver_candidates`
- `lineup_plan`

### 4. Assistants

1. **Chat through MCP** (Claude or ChatGPT): ask in the chat app; it calls the tools above. No new infrastructure beyond the tools. This replaces the scratchpad scripts and works first.
2. **Scheduled briefs:** daily lineup checks, the Tuesday waiver report, weekly trade ideas and post-draft reviews. The engine produces the numbers; a model optionally writes the summary. Briefs are stored as `brief:<league>:<date>`, shown in an in-app inbox, and delivered through the existing email/calendar paths.
3. **In-app assistant panel:** a question box in the league's context. The worker calls a model with the tools and renders the answer with tables. Needs a model route (see Nexus below).

## Nexus integration options

Nexus's hardware, model runtime and network reachability are not yet known. Three patterns, simplest first:

| Pattern | How | Good for | Cost |
|---|---|---|---|
| **A. Outbound agent runner** (recommended first) | Nexus runs a local model with tool calling plus a small agent loop or MCP client. It calls Draft Lab's tool API over HTTPS with a scoped service token and posts briefs back to `/api/briefs`. | Scheduled briefs, overnight analyses, anything not interactive. | Nothing exposed to the internet. Works only while Nexus is on. |
| **B. Model endpoint for the in-app panel** | The worker reaches Nexus's OpenAI-compatible endpoint through a Cloudflare Tunnel protected by an Access service token. | Interactive chat in the app on a local model. | Tunnel setup. Needs a fallback when Nexus is offline (cloud model or numbers-only answer). |
| **C. Job queue** | The app enqueues jobs in KV; Nexus polls, runs them and writes results back. | Heavy compute a Worker can't do: season Monte Carlo, Best Ball simulations, calibration on outcome logs, scraping that needs the user's own logins (e.g. Hashtag Premium). | Slower. Results arrive asynchronously. |

**Model routing:**
- The deterministic engine always runs.
- A local model handles narration and routine questions.
- A cloud model handles complex multi-step reasoning, or covers when Nexus is offline.

The tools and prompts are identical either way, because both go through MCP.

## Decision modules, draft to in-season

- **Keeper Lab:**
  - keeper price from draft history and rules;
  - value vs price;
  - rival keeper simulation;
  - inflation;
  - borderline list with reasons.
- **Auction and draft room:**
  - live sync from Yahoo draft results (route exists);
  - inflation updating after every sale;
  - "what changes if I win X at $Y";
  - nomination ideas;
  - tier drops (exist).
- **Post-draft review:**
  - value vs price by team;
  - projected standings (forecast exists);
  - gaps and cushions;
  - lineup tilts;
  - trade partners.
- **Start/sit:**
  - daily and weekly lineup plans with positions, per-slot caps and lock rules;
  - roto: cap pacing;
  - H2H: chase flippable categories, concede hopeless ones;
  - Sleeper Lock-In: which game to lock.
- **Waivers and adds/drops:**
  - Waiver Lab plus category-need weighting;
  - drop pairing;
  - FAAB (existing engine);
  - streaming windows (existing schedules).
- **Trades:**
  - evaluate pending offers (existing Yahoo read) for both sides;
  - generate mutually positive offers from complementary needs.
- **Monitoring:** the in-season roadmap's coverage ledger and exception briefing.

## Phases

| Phase | Deliverable | Acceptance |
|---|---|---|
| **P0** | Lift the Game of Zones analysis into engine modules and tools: `auction_review`, `keeper_analysis`, `standings_forecast` (server-side), `category_gaps`, `trade_partners`. | Tests reproduce the 2026-11-01 Game of Zones numbers from the saved results TSV. |
| **P1** | **League report** page under In-season, plus the same tools on MCP with `league:read`/`analysis:read`. | A Claude or ChatGPT chat answers "how did my auction go and what should I fix" with tool-sourced numbers only. |
| **P2** | Nexus agent runner (pattern A): service token, `/api/briefs`, in-app briefs inbox. | One league's weekly brief generated on Nexus with its sources and snapshot time. |
| **P3** | Start/sit optimizer and H2H engine; two-sided trade evaluator and partner finder; waiver category-need weighting. | Backtests on this season's saved rosters; no write actions. |
| **P4** | In-app assistant panel with model routing (pattern B, cloud fallback); outcome logging and calibration loop. | Answers degrade to numbers-only when no model is reachable. |

## Open questions for the user

1. **What is Nexus?**
   - Hardware and GPU memory, OS.
   - Model runtime (Ollama, vLLM, LM Studio, llama.cpp) and which models.
   - Always on? Can it run a Cloudflare Tunnel? Does it already have an agent or MCP client?
2. **Where should help show up?** In-app panel, a Claude or ChatGPT chat, voice or briefings (Daily OS), notifications?
3. **Which decisions first?** NBA/NHL daily start/sit, waivers, trades?
4. **Cloud model budget** for interactive answers when Nexus is offline, or local-only?
5. **Write actions** (lineups, claims): ever, or always read-only with the user acting?
