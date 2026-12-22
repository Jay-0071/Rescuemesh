# RESCUEMESH
**Trust-aware disaster triage: turning emergency reports into explainable rescue intelligence.**

> Status: prototype in planning. It is a decision-support demo, not an emergency service.

## 1. Problem
Disaster reports arrive incomplete, duplicated, contradictory and outdated. Responders need to know what is happening, what is uncertain and what needs attention first.

## 2. Solution
RESCUEMESH extracts details from reports, groups related ones, explains confidence and priority, and suggests resources. A human operator approves every action.

**Users:** citizens, volunteers, rescue teams, disaster authorities and relief coordinators.

## 3. Scope

### MVP (build first)
1. Text report intake (English and Malayalam) with structured extraction.
2. Duplicate grouping with manual merge and split.
3. Explainable confidence and priority, with a life-threat override.
4. Map dashboard with operator approval.
5. Evaluation on 50 labelled synthetic reports.

### Later
Voice and image analysis, resource optimisation with OR-Tools, WebSocket updates, SMS fallback and a simulation lab with scenario replay.

## 4. Pipeline
Submit → store original → extract → correlate → score → recommend → operator review → audit log

The MVP uses a simple asynchronous pipeline, not a multi-agent framework. LangGraph will be considered only if the workflow needs branching that plain code cannot handle cleanly.

- The LLM extracts and explains. It never dispatches or sets scores.
- Embeddings, distance and time are used to suggest related reports.
- Rules calculate confidence and priority.
- If the LLM is unavailable, the report is still saved and queued for manual entry. Keyword and form-field checks still flag possible life threats.

## 5. Confidence model (experimental)

`B = 0.30S + 0.25L + 0.20R + 0.25C`

`T = B × (1 − 0.5K)`

- S: source reliability, L: location accuracy, R: recency (each 0 to 1).
- C: independent corroboration = min(n − 1, 2) / 2, where n is the number of independent sources.
- K: contradiction level (0 none, 0.5 minor, 1 direct conflict).
- If C = 0, T is capped at 0.50.
- Integrity is a gate, not a score: a file failing its hash check is excluded from S, L, R and C and flagged. A passing hash does not prove content is genuine.

**Independence:** forwarded text, reused images and repeat submissions from one device count as one source. Uncertain cases are marked for operator review.

## 6. Priority model (experimental)
**Tier 1, life threat:** people trapped, drowning risk, serious injury or urgent medical need. Always ranked above Tier 2, even if unverified.

**Tier 2:** all other incidents.

Within each tier: `P = 0.35U + 0.25N + 0.20V + 0.20D`

U: urgency, N: people affected, V: vulnerability, D: danger of delay (each 0 to 1).

Weights in both models are starting assumptions. They will be tested against labelled cases and reviewed with disaster-response practitioners.

## 7. Resource recommendations
The MVP filters teams by availability and capability, then ranks them by distance. It shows the reason and waits for approval. Distance does not reflect blocked roads, so the operator must confirm access.

## 8. Offline reporting
- A service worker caches the app so it opens without internet, after one earlier online visit.
- Reports are saved in IndexedDB and retried when the app is open and connected.
- Each report has a client-generated ID so retries do not create duplicates.
- Store capture time and sync time separately.
- Users see "saved on phone" or "received by server".
- Manual location or landmark entry works if map tiles do not load.
- SMS fallback is a later feature and needs a gateway and mobile signal.

## 9. Data model (PostgreSQL + PostGIS)

| Table | Purpose |
|---|---|
| users | Accounts and roles |
| incidents | Unified incident, tier, status |
| reports | Original content, client ID, location, times |
| evidence | Files, hashes, metadata |
| claims | Facts extracted from each report |
| report_links | Duplicate, related and dependent-source links |
| claim_conflicts | Contradicting claims and resolution |
| incident_history | Merge and split events |
| score_history | Inputs, formula version and results |
| resources | Teams, capabilities, availability |
| assignments | Recommendations and approvals |
| audit_logs | Who did what and when |

## 10. Technology

| Layer | MVP choice |
|---|---|
| Frontend | React, Vite, Tailwind CSS, Leaflet |
| Backend | Python, FastAPI, Pydantic |
| Database | PostgreSQL, PostGIS |
| AI | LLM API, multilingual Sentence Transformers |
| Offline | Service worker, IndexedDB |

## 11. Core API (`/api/v1`)

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /reports | Submit report (idempotent) |
| GET | /incidents, /incidents/{id} | List and view |
| POST | /incidents/{id}/merge, /incidents/{id}/split | Correct grouping |
| POST | /allocations/recommend | Suggest teams |
| POST | /allocations/{id}/approve | Operator approval |

## 12. Safety, security and privacy
- Anonymous reporting is allowed, with lower source reliability but the same life-threat handling.
- Rate limits and spam flags apply. Suspected spam goes to review and is never silently deleted.
- Incoming content is treated as untrusted, including prompt injection attempts.
- Validate uploads, encrypt data in transit and at rest, and restrict access by role.
- Public views hide identities and exact personal locations.
- Define a data retention period before collecting real data.
- Unverified information is always labelled.

## 13. Evaluation

| Area | Measure |
|---|---|
| Extraction | Field accuracy, by language |
| Grouping | Precision, recall, F1, wrong merges |
| Priority | Missed life threats, agreement with labels |
| Confidence | Calibration (needs a larger dataset than 50) |
| Offline | Lost and duplicated reports |
| Performance | Submission and processing time |

**Results:** not measured yet. Synthetic results will not be presented as real-world validation.

## 14. Positioning
Existing platforms such as Ushahidi and Sahana Eden already address crisis reporting or disaster coordination. RESCUEMESH explores a narrower focus: tracking source dependence, contradictions and explainable scores. A feature comparison and prior-art review are needed before claiming novelty.

## 15. Roadmap
1. Report submission, storage and map.
2. Extraction and life-threat flags.
3. Grouping, merge/split and scoring.
4. Operator approval and offline support.
5. Testing, demo and feedback from a responder.

## 16. Demo
A simulated flood in Thiruvananthapuram district: submit a trapped-family report, add duplicate and conflicting reports, show the scores change, approve a team, then submit a report offline and sync it. All data is synthetic.

## 17. Team and links
- Members and roles: _to be added_
- My contribution: _to be added_
- Deadline: _to be added_
- GitHub and demo: _to be added_
