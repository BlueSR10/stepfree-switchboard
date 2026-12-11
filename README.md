# StepFree Switchboard

**Two lifts can fail for the same reason.** Answer a simulated step-free travel inquiry by tracing each route to the equipment it needs. Built for the _Context, connected_ theme of the Relate by Neo4j Hackathon.

## Use case

A service-desk worker needs to distinguish a supported detour from one that only appears step-free on a static listing. In this fictional two-station exercise, North and South lifts look like alternatives but both depend on the Museum power feed through the same panel. The Riverside route has a separate documented feed. The Old Arcade remains visible, but it cannot be recommended within the model without crossing evidence.

This is a training and explanation tool, not a route planner, live service feed, safety assurance or accessibility certification. Route times are synthetic walk-time sums, not estimates for a real trip. The [U.S. accessibility equipment rule](https://www.law.cornell.edu/cfr/text/49/37.161) provides context for the problem, not validation of this fixture. The names and graph are invented; there are no external maps, routes or incident data.

## Demo

From this directory, use Node.js 20 or newer, no npm install:

```sh
node scripts/serve.mjs
```

Open **http://127.0.0.1:8000/demo/**. Static HTTPS hosting works from this directory (the `index.html` directory) with no backend or account for viewers.

The console opens at **Shared feed fails**. First compare the distinct lift chains to their shared feed. Next check **Rewire South lift**: one `DEPENDS_ON` edge changes to Harbor power, so South becomes clear at 8 min under the same outage. Uncheck to restore the original edge. Finally choose **Both feeds fail**, leave Old Arcade unverified, and ask station accessibility staff to verify the crossing instead of assuring a detour.

| Select | What the shared graph should show |
|---|---|
| **Baseline** | North gallery at 6 min is the fastest clear modeled route. The 4-minute stairs are excluded. |
| **North lift fails** | North blocks; South gallery at 8 min becomes the fastest clear route. |
| **Shared feed fails** | North and South both block; Riverside at 11 min remains clear. A check of directly required assets clears three routes; following upstream dependencies clears only one. Old Arcade remains unverified in both. |
| **Both feeds fail** | There is no confirmed route in this scenario. Old Arcade remains unverified; select it to find the missing evidence. |

Under **Set equipment failures**, mix your own incident from the six fixture assets. Under **Inspect the Relate query and JSON result**, compare the parameters, Cypher and rows after each change. The counts above are from this small fixture only, not measures of real-world impact.

**Reverse trip direction** demonstrates an empty result distinct from an outage: the fixture has no directed Harbor-to-Museum route.

## How it uses Relate

**Mode.** The browser uses Relate 1.6.0 WebAssembly in memory. It evaluates outage IDs as bound parameters. The explicit rewire control changes one dependency in the browser only; refreshing resets it. It does not send inputs or write any user data. The included `data/stepfree.rl` is a separate native **single-file** store built by the same Relate release from the same seed. The browser does not open the native file.

**Why.** Embedded execution avoids a deployed database, backend, credentials or per-visitor shared state. The `.rl` file gives a reviewer an inspectable, durable copy without browser storage. The graph makes it possible to distinguish shared causes from independent alternatives, including remote dependencies that are not written directly on the walking segment.

**Model.** A directed `WALK` relationship connects `Location` nodes and names its inventory `Segment` and synthetic duration. Each segment `REQUIRES` zero or more `Asset` nodes; assets `DEPENDS_ON` upstream assets. Both checks exclude stairs and missing local evidence. The direct check sees only required assets and their local evidence; the full check also follows upstream dependencies. Known outages take precedence over missing evidence. All results refer to distinct-node paths in this fixed fixture.

## Where the data lives

- `data/seed.cypher` is the complete editable, synthetic graph. `data/routes.cypher` is the decision query and `data/catalog.cypher` is the fixture catalog. `data/scenarios.mjs` contains only preset inputs, not conclusions.
- `data/stepfree.rl` is the durable Relate snapshot. `scripts/native.mjs` queries it **read-only** and returns the engine's JSON envelope. Install the official [Relate CLI 1.6.0](https://github.com/relatedb/relate/releases/tag/v1.6.0) for your platform and have `relate` on your `PATH` (or set `RELATE_CLI` to its executable path).

```sh
node scripts/native.mjs query shared
node scripts/native.mjs build ./my-copy.rl
node --test scripts/scenarios.test.mjs
```

Direct check from this directory after installing the CLI: `relate --read-only --database data/stepfree.rl --mode envelope "MATCH (a:Asset)-[:DEPENDS_ON]->(b:Asset) RETURN a.name AS asset, b.name AS upstream ORDER BY asset"`. Expect four inventory dependencies; the North and South lifts both point to Museum panel M1. `relate info --database data/stepfree.rl --json` reports `layout: bundle`, `node_count: 26`, and `rel_count: 20`. To obtain the binary, download your platform asset (`relate-linux-amd64`, `relate-darwin-arm64`, or `relate-windows-amd64.exe`) from the pinned release and compare against its published checksum before use.

`layout: bundle` is Relate's name for the single `.rl` file. The fixed Cypher bounds fit this fixture (8 locations, 6 assets); if adding nodes, update the bounds in `routes.cypher` and the completeness test. Install the CLI before running the full test command above; it is required by the native parity test only.

The verifier checks independently specified route outcomes, a small DFS completeness oracle, a changed dependency, and matching results from Wasm, the shipped store and a freshly generated `.rl`. The browser itself requires no CLI. The native script disables Relate CLI telemetry for its child processes.

## Tools and licenses

- Original application, sample data and test code: see `LICENSE`. The interface uses system fonts and no third-party visual assets. This entry is not endorsed by Neo4j.
- Unmodified `@relate/relate-wasm` **1.6.0** (Apache-2.0), vendored with its [license](vendor/relate/LICENSE) and [third-party notices](vendor/relate/THIRDPARTY-NOTICES.md); same release of native Relate CLI used to build and inspect the snapshot, not redistributed. [Release source](https://github.com/relatedb/relate/releases/tag/v1.6.0). No other runtime libraries, APIs, paid services, API keys or runtime AI.
- **AI use (rules §3–4):** AI coding tools (GPT-6.2 Sol and Claude Sonnet 5.5) were used significantly to design and implement the application, Cypher, synthetic data, tests and documentation. The application itself makes no model calls.
