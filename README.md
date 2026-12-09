# Relay Relief

**PromptWars × NIAT Aurora · Autonomous Emergency Response & Supply Chain Logistics Swarm**

Relay is a browser-based flood response exercise for a district relief coordinator in Hyderabad. It answers three questions. Which depot has stock? Which truck can deliver it over open roads? What changes if a crossing closes after dispatch?

The opening scenario contains four relief requests, three regional hubs, six vehicles and a flooded crossing. The decisions, reservations and arrival times are calculated from the current state. No account, API key or installation is needed to run the hosted exercise.

**Training only.** The road network, vehicles, depots, incidents and deliveries are fictional. Never use this app to navigate, place real orders or make field safety decisions.

[Open the public Vercel demo](https://relay-relief.vercel.app/) · [View automated checks](https://github.com/viswaksain-vuppala/relay-relief/actions/workflows/check.yml)

## Try the demo in 90 seconds

Start with a fresh exercise using **Reset exercise** if you have made earlier changes. Open **Compare delivery outlooks** on Operations. The opening shift starts at 10:05 IST. Under current conditions, all 350 units arrive by 10:25. Select **Musi Bridge closed** and only 270 arrive in that window. The clinic’s 80 medical kits are still due. Close the preview and check the exercise clock. Each forecast runs the real dispatcher on a separate copy of the ledger.

1. Start from **Operations**. Leave the clock paused. Open **Ask Relay** and select **What if Musi Bridge closes?** The preview uses a copy of the exercise. R-01 has 80 medical kits and its remaining journey changes from 18 to 24 minutes.
2. Close the assistant. Choose **Scenario → Close Musi Bridge** below the map. The route moves to High crossing. Open R-01 to see the new path. The activity log explains the change.
3. Select **New request**. Ask for **500 medical kits** at Afzalgunj clinic with critical priority. Inspect **Requests**. The planner splits the order across available trucks and keeps unmet demand visible.
4. Open **Ask Relay → Which requests are urgent?**. The answer puts **RQ-105** first and reports a **350-kit inventory shortfall**. Use **Resources → Restock** to add 350 medical kits at Secunderabad. Ask again to see whether the remaining constraint is vehicle availability or routing. Advance the clock using **+5 min** or **Run** to see additional trips assigned as trucks become available.
5. Open **Activity**. Filter by agent or export the last 200 decisions to CSV for a shift review. Use **Reset exercise** to replay the same starting conditions.

For a second demonstration, paste “Urgent, Mehdipatnam camp needs 180 water packs” into the field report helper. It fills the form for review. Try “తార్నాక 40 దుప్పట్లు వెంటనే” for Telugu. Reports with multiple quantities or multiple sites require clarification.

## How the agents cooperate

Six specialised roles share a single exercise state. They run in a deterministic event loop, so the same sequence of actions produces the same decisions. The roles are implemented as rules, graph search and a dispatch policy. There are no background language-model calls.

| Role | Input and decision | Result |
| --- | --- | --- |
| Triage | Validated site, quantity, item and operator priority | Critical requests first, then high, then standard. Older requests win ties. |
| Weather | Exercise rain, optional city weather and manual reports | Excludes affected roads and adjusts future segment times. |
| Supply | Stock remaining at each hub | Reserves only the selected load, preventing duplicate allocation. |
| Routing | Open graph, vehicle checkpoint, pickup and destination | Dijkstra finds minimum travel time. A disconnected destination has no ETA. |
| Dispatch | Feasible vehicle and hub pairs | Chooses the lowest travel minutes per unit, then shortest time and vehicle ID. Splits demand and retries when capacity returns. |
| Fleet | Simulated clock, capacity and segment position | Collects reserved stock, confirms arrival, releases the truck and updates outstanding demand. |

The dispatcher compares pickup **and** delivery travel. The load is the minimum of unassigned demand, free stock and vehicle capacity. Greedy allocation is fast and explainable on this small network. It does not guarantee a globally optimal fleet schedule. Existing reservations are never taken away from another request.

A closure ahead triggers replanning. On a newly closed current segment, the exercise charges the elapsed travel time to return to the previous checkpoint. If no path exists, the truck holds its reservation until a route opens. This retreat is a modelling assumption, never field advice.

For each item, initial stock plus restocks equals available stock plus assigned cargo plus delivered units. The tests check this invariant across a repeatable sequence of disruptions.

## AI and Google services

- **Ask Relay** uses an in-browser multinomial Naive Bayes classifier trained on small, labelled intent examples. ID lookups and a counterfactual bridge closure use explicit handlers. Answers read the current ledger. The urgent request report puts requests with unassigned demand or cargo without a delivery ETA ahead of critical shipments that are already moving. Within each group, it uses request priority and age. It shows the affected vehicles or computes a per-request shortfall from free stock across the hubs. The assistant is read-only, has a limited vocabulary and can misclassify unfamiliar wording.
- **Google Gemini Nano** can draft a shift handover locally through Chrome’s Prompt API. Open Ask Relay and choose **Prepare handover**. It uses only aggregate exercise totals, checks model availability first and never downloads a model automatically. If unavailable, Relay gives the same factual totals directly. Verify any generated wording. Model output has no dispatch authority.
- **Google Maps** opens the real neighbourhood for geographic context from request details and the hub inventory dialog. Fictional roads and incident coordinates are never sent as navigation instructions.
- **Google Sheets** can import the UTF-8 CSV decision log using File → Import. This is a manual export with no account permissions or automatic upload.
- **Cloud Run support** is included through a non-root Docker image and a PORT-aware server. A container configuration alone does not establish a live Cloud Run deployment.

## Weather, persistence and limits

The default rainfall is simulated. In the map header, select the rainfall reading to monitor [Open-Meteo](https://open-meteo.com/) for Hyderabad. The optional feed requests current modelled precipitation and temperature every ten minutes while the tab is open. The interval total is converted to an equivalent hourly rate. Apply a reading once or explicitly enable automatic updates. A failed or stale reading leaves the last exercise conditions in place. Refreshes can be delayed in background tabs. Monitoring ends on reload.

The 6 and 12 mm/h closure thresholds and travel multipliers are invented exercise rules. Weather alone cannot establish road safety. The city diagram is original schematic artwork with 16 checkpoints and 25 bidirectional links. Only marked network links enter the planner. Blue paths represent planned travel. Red hatching marks closed segments.

Each unit consumes one capacity slot. Depot handling time is zero. A vehicle becomes available at its last drop. The exercise clock starts at 10 AM IST. Run advances one minute per three seconds and pauses during dialogs. There is no GPS, real supplier integration, shared dispatch database or actual purchase. Each browser stores its own action history. Use one tab per exercise. Reset clears local progress. Limits are 150 requests, 2,500 actions and seven exercise days.

## Run and test

Use Node.js 22 or newer. There are no npm dependencies or secrets.

```sh
git clone https://github.com/viswaksain-vuppala/relay-relief.git
cd relay-relief
npm run check
npm start
```

Open [localhost](http://127.0.0.1:8080). In another terminal run `node scripts/smoke.js` to check the real HTTP responses. To check a deployment, pass its public HTTPS origin as the first argument. The smoke check sends no credentials, rejects redirects, checks the HTML and every module, and checks that private files are unavailable.

Vercel serves only `public/` with the **Other** preset. The same headers and assets are used by the optional Node server. For a container build, run `docker build -t relay .` and `docker run --rm -p 8080:8080 relay`. The PromptWars submission guide requires a public Cloud Run deployment. Use the Vercel deployment as the demo or backup.

### Publish the same build to Google Cloud Run

Open [Google Cloud Shell](https://shell.cloud.google.com/) with the event-provided, billing-enabled project selected. Clone this repository and enter its directory as shown above. Confirm the selected project before deploying. A source deployment builds the included Dockerfile. The following example uses Mumbai, allows the service to scale to zero and caps it at one instance. Build, storage or traffic charges can still apply.

```sh
gcloud config get-value project
gcloud run deploy relay-relief --source . --region asia-south1 --allow-unauthenticated --min 0 --max 1
RELAY_URL=$(gcloud run services describe relay-relief --region asia-south1 --format='value(status.url)')
node scripts/smoke.js "$RELAY_URL"
```

Open the returned URL in a signed-out window and try the bridge preview. Keep the service available until winners are announced. The event also asks for a public LinkedIn post about the problem, approach and tools, and this clone URL: `https://github.com/viswaksain-vuppala/relay-relief.git`. [Google’s deployment guide](https://cloud.google.com/run/docs/quickstarts/build-and-deploy/deploy-nodejs-service)

## Evidence for the seven evaluation areas

| Area | What to inspect |
| --- | --- |
| Code quality | [Routing graph](public/network.js), [simulation and dispatch](public/engine.js), and [assistant and forecasts](public/assistant.js) are separate modules. The simulation runs without a browser. |
| Security | Allowlisted actions and IDs, bounded quantities, escaped chat, and text-only model output. The [HTTP server](server.js) serves the public assets with [restrictive headers](vercel.json). The [container](Dockerfile) runs as a non-root user. |
| Efficiency | Adjacency lists, small in-memory graph, bounded history, no external map tiles, no third-party runtime packages. Ordinary ticks reconsider assignments only when a truck is released. |
| Testing | Run `npm run check` for 22 tests. [Engine tests](test/engine.test.js) cover shortest paths, stock conservation across 400 disruptions, forecast accuracy, and triage before and after a restock or road reopening. [Integration tests](test/integration.test.js) cover the weather feed and HTTP handling. |
| Accessibility | Labelled forms, native dialogs, visible focus, status announcements, reduced motion, and text alternatives to the map. The [browser suite](scripts/browser.cjs) runs workflows and axe checks at 390 px and 1440 px. |
| Problem alignment | The walkthrough demonstrates a route disruption delaying 80 medical kits and a separate 350-kit stock deficit. The decision log records vehicle assignments, reroutes, and inventory reservations. |
| Google services | Inspect the optional on-device Gemini handover, Maps neighbourhood links and portable Cloud Run container. |

## Before real field use

A real deployment would need verified road and weather feeds, authenticated operators, transactional shared inventory, field acknowledgement, audited overrides, offline synchronisation and independent validation by emergency professionals. A successful exercise proves only that the stated model behaves as tested.
