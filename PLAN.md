# RESCUEMESH build plan

Run one phase at a time. Commit after each phase passes.

## Phase 0: Setup
**Prompt:** Read AGENTS.md and RESCUEMESH_v2.md. Do Phase 0 of PLAN.md: create frontend/ and backend/, a Docker Compose file for PostGIS, .env.example, .gitignore, a /health endpoint and a README with run steps.

**Done when:** database, API and frontend all start, and /health responds.

## Phase 1: Report and map
**Prompt:** Do Phase 1. Add the reports table (client_id unique, description, type, latitude, longitude, people_affected, life_danger, captured_at, received_at) with a migration, POST and GET /api/v1/reports, a report form and a Leaflet map with list. Mark life-danger reports red. Write tests.

**Done when:** a report survives refresh and sending the same client_id twice saves one row.

## Phase 2: Test data
**Prompt:** Do Phase 2. Draft 50 synthetic flood reports in English and Malayalam with labels for true incident, life threat and contradictions. Include near-duplicates and nearby but separate incidents.

**Done when:** you have personally checked every label.

## Phase 3: Grouping
**Prompt:** Do Phase 3. Group reports using type, distance and time, then compare against adding multilingual embeddings. Add incidents and report_links tables, manual merge and split, and a script printing precision, recall and wrong merges.

**Done when:** both methods have measured results.

## Phase 4: Scoring
**Prompt:** Do Phase 4. Implement the confidence and priority formulas from RESCUEMESH_v2.md as pure functions, store score history, and show the reason for each score. Add tests for the life-threat override and the no-corroboration cap.

**Done when:** tests pass and each incident explains its scores.

## Phase 5: Extraction
**Prompt:** Do Phase 5. Add LLM extraction into a validated schema. Treat report text as untrusted. If the call fails, keep the report and queue it for manual entry.

**Done when:** field accuracy is measured and the app works with the LLM switched off.

## Phase 6: Approval and offline
**Prompt:** Do Phase 6. Add operator login, a teams list, distance-based suggestions with approval and an audit log. Then add a service worker and IndexedDB queue.

**Done when:** an offline report syncs once after reconnecting.

## Phase 7: Demo
**Prompt:** Do Phase 7. Add seed data for the demo, hide exact locations and identities on public views, add rate limits and finish the README with measured results only.

**Done when:** the demo runs from a clean setup.
