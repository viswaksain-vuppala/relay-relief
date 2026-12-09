# Relay Relief

A district coordinator can compare flood disruptions, allocate limited supplies and explain each delivery decision. The Hyderabad exercise runs without a login, API key, database or model download.

[Open Relay](https://relay-relief-ops.vercel.app/) · [Service status](https://relay-relief-ops.vercel.app/api/relay) · [Automated checks](https://github.com/viswaksain-vuppala/relay-relief/actions/workflows/check.yml)

**Training simulation only.** Roads, vehicles, weather limits, deadlines and deliveries are fictional. Never use the routes for real navigation. No real orders are sent.

## Try it in two minutes

1. On a fresh exercise at 10:05 IST, select **Compare routes**. Closing Musi Bridge changes the remaining journey for 80 medical kits from 18 to 24 minutes. The dashed route shows the alternative. The preview leaves inventory untouched.
2. Select **Trace request** to inspect priority, stock, pickup time, alternatives and the deadline. Open **Weather zones** and raise River flood depth to 25 cm. Compare the refrigerated van and high-clearance truck limits. Set it back to zero to restore access.
3. From a fresh exercise, open **Scenario lab**. The preset closes the bridge, sets rain to 15 mm/h and adds simultaneous requests for 200 medical kits and 100 blankets. Four policies run on independent copies for 60 minutes. Change the demands or deadline and recompute. Only **Apply scenario** commits the disruption and requests.
4. Under **New request**, try “తార్నాక 40 దుప్పట్లు వెంటనే” or “तुरंत तारनाका 40 कंबल”. Confirm missing details and review urgency before dispatch. Refrigerated medical shipments need an equipped vehicle and stock at Secunderabad.
5. Advance the clock, inspect **Requests**, or export decisions from **Activity**. **Resources** includes inventory, vehicle limits and optional shared rooms.

### Reproducible example

These numbers come from the preset above on the opening ledger. They are simulated outcomes. The tests replay each policy against the same inputs.

| Strategy | Units arriving on time | Critical deadlines missed | Units outstanding at 11:05 |
| --- | ---: | ---: | ---: |
| Relay | 480 | 2 | 90 |
| Deadline | 480 | 2 | 90 |
| Nearest | 450 | 2 | 120 |
| FIFO | 410 | 2 | 160 |

Relay and Deadline tie here. Every strategy misses two critical deadlines. The comparison makes that shortage visible. It does not claim global optimality.

## Run and verify

Use Node.js 22 or newer from the repository root. There are zero application dependencies. The checked-in lockfile supports offline installation.

```sh
npm ci --offline
npm run check
npm start
```

Open [localhost](http://127.0.0.1:8080). In another terminal run `node scripts/smoke.js`. Pass a public HTTPS origin as the first argument to check a deployment. The same Node server serves the static interface and API on Cloud Run. Vercel serves `public/` plus the Node function in `api/`.

`npm test` runs the offline Node suite. `npm run build` checks code syntax, public module imports, basic credential patterns and source size. GitHub Actions separately installs isolated browser test tools, checks HTTP responses and runs Chrome workflows with axe at 390 and 1440 pixels. Automated accessibility checks cannot establish full WCAG compliance.

## How the six roles cooperate

| Role | Input | Decision passed forward |
| --- | --- | --- |
| Triage | Reviewed report, priority and deadline | Queue position and due time |
| Weather | Exercise rain, road closures, regional flood depth and wind | Roads excluded per vehicle |
| Supply | Unreserved inventory and refrigeration | Eligible depots and quantities |
| Routing | Vehicle checkpoint, pickup depot, destination | Open paths and travel time for both legs |
| Dispatch | Feasible offers and allocation policy | Reserve a load, record alternatives, repeat for split demand |
| Fleet | Simulated time and route changes | Update position, hold or reroute, record receipts, release trucks |

The roles share an event-driven ledger in [engine.js](public/engine.js). A new request, restock, vehicle change, returning truck or hazard update triggers the relevant decisions. The default policy prioritises urgency, then age, and minimises travel minutes per unit for each allocation. FIFO uses arrival order. Nearest favours shortest total travel within priority. Deadline orders by due time within priority. Existing cargo stays reserved. On a mid-segment closure the model charges elapsed travel time to return to the previous checkpoint. A disconnected trip holds until conditions change.

[Network rules](public/network.js) apply manual closures, simulated rainfall, vehicle flood and wind limits, unit slots, payload weight and refrigeration. Dijkstra searches the open graph. A single city reading from optional Open-Meteo monitoring can update simulated rain. Zone readings are manual. The app has no live GPS. Google Maps links provide neighbourhood context only.

## Gemini Flash and local fallback

The [server adapter](backend/gemini.js) uses Google's generateContent API with JSON response schemas. Four optional tasks are available.

- **New request → Extract with Gemini** drafts a multilingual report for human review.
- **Scenario lab → Describe a scenario** translates text into bounded simulation inputs.
- **Ask Gemini to review** compares measured outcomes. A proposal must match the best result on critical misses, on-time arrivals and outstanding demand. The planner recomputes before applying an approved scenario.
- **Ask Relay → Prepare Flash briefing** drafts a handover alongside the verified figures. Review generated wording.

The UI names the model only on a successful response. Configuration alone does not prove availability. Missing keys, timeouts, quota errors, unsupported input and rejected output leave local planning available. The local assistant uses a small Naive Bayes intent classifier. Chrome can optionally draft an on-device Gemini Nano handover. Local extraction supports limited English, Telugu and Hindi vocabulary.

**Free-only setup.** In [Google AI Studio](https://aistudio.google.com/apikey), use a project with no billing attached and verify free access for the selected model. Stop if billing is requested. Add the restricted key as a sensitive production environment variable named `GEMINI_API_KEY` in Vercel and redeploy. Never put it in Git, client code or chat. The default is `gemini-3.5-flash-lite`. Override `GEMINI_MODEL` with a supported Flash model if necessary. Check [model availability](https://ai.google.dev/gemini-api/docs/models) and [quotas](https://ai.google.dev/gemini-api/docs/rate-limits). Only send fictional data to a hosted model. Public visitors can consume the shared quota.

## Evidence for the judging criteria

| Criterion | Inspect |
| --- | --- |
| Code quality | Separate [planning](public/planning.js), [interface panels](public/panels.js), [engine](public/engine.js), [model adapter](backend/gemini.js) and [storage](backend/rooms.js). One command checks the source and tests. |
| Security | [API](api/relay.js) checks origin, JSON size, task and field ranges. Fixed upstream hosts, bounded timeouts, server-only credentials, text-only model drafts, per-instance rate limits, [CSP](vercel.json) and a non-root container. |
| Efficiency | No frontend framework or tile downloads. Local adjacency lists, bounded logs, event-triggered allocation and on-demand forecasts. The small graph uses a linear minimum scan. |
| Testing | [Engine](test/engine.test.js) checks stock conservation over 400 disruptions and independently verifies shortest paths. [Operations](test/operations.test.js) covers deadlines and vehicles. [Services](test/services.test.js) tests mocked provider failures and conflicting writes. [Browser](scripts/browser.cjs) exercises real UI flows. |
| Accessibility | Keyboard map controls, text routes, labelled dialogs, skip link, focus outlines, status announcements, reduced motion and distinct line patterns. |
| Problem alignment | Weather, moving simulated vehicles, inventory, rerouting, priority, partial fulfilment, deadlines and traceable agent decisions. |
| Google services | Optional Gemini Flash, on-device Nano, Maps context, Firestore revision checks and Cloud Run configuration with Secret Manager, Cloud Build and structured logs. |

## Optional Google Cloud configuration

No paid service is required for the local exercise. These files prepare a separate deployment. They do not enable billing, create resources or establish a live Cloud Run URL. Cloud services can incur charges.

- [Dockerfile](Dockerfile) serves the app on the injected PORT. [Cloud Build](cloudbuild.yaml) runs checks and builds an image into an existing Artifact Registry repository.
- [Cloud Run manifest](service.yaml) is a template. Substitute the project ID, provision the image and grant the runtime identity read access to the named secret. Omit the secret binding to run locally powered planning only. The service scales from zero to one instance. Public access must be configured separately. Verify the returned URL signed out.
- The API writes structured event, source and timing metadata to stdout for Cloud Logging. It omits report text, room codes and credentials.
- To enable **Resources → Shared exercise** on Cloud Run, set `RELAY_FIRESTORE_PROJECT` and grant the runtime identity appropriate document access to a dedicated Firestore database using its default database ID. Deny direct public database access. No service-account JSON is bundled.

Rooms are opt-in, manually synchronised exercise snapshots. A random private code grants read/write access. Only its hash identifies the document. A conditional Firestore write checks the last known revision and saves the complete validated action journal atomically. A stale publisher must reconcile before trying again. Pull replaces local progress and keeps an in-memory recovery copy until reload. Rooms allow 500 actions and one simulated day. Delete old documents through the project administrator. There is no automatic expiry or individual operator authentication.

## Limits and submission

Local history is browser-specific. Use one tab per exercise. The limit is 150 requests, 2,500 actions and seven exercise days. Existing histories replay under the installed rules. Export important logs before resetting. A field system would require verified telemetry, authenticated operators, stronger distributed quotas and independent emergency-service review.

The supplied PromptWars guide asks for a public single-branch repository under 10 MB, the [clone URL ending in .git](https://github.com/viswaksain-vuppala/relay-relief.git), a public Cloud Run URL and a matching LinkedIn post. The Vercel demo is a separate hosting option. For a technical evaluation failure, preserve the error and contact the organiser before using another scored attempt.
