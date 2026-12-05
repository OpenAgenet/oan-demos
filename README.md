<!--
  Copyright (c) 2026 OpenAgenet contributors

  Initial author: JINLIANG XU
  Email: jlxufly@gmail.com
-->

# OAN Demos

[English](README.md) | [简体中文](README.zh-CN.md)

Local visual demos for OpenAgenet (OAN), an open infrastructure project for the
Internet of Agents (IoA). The repository is self-contained for normal
demonstration use: it includes the demo UI, demo server, OAN node executables,
NATS, genesis identities, fixtures, and the Python agent code under `runtime/`.

The project is designed for a single-machine, repeatable explanation of the OAN
resource pipeline. It starts real local node processes, submits actual resource
packages, observes publication and indexing, and turns service events into a
browser-visible topology and progress view. It is more concrete than a static
diagram but lighter than the production cross-host end-to-end demonstration.

Developers can use it to understand module responsibilities, validate a bundled
runtime release, reproduce registration and discovery behavior, or show how
mixed resource types traverse the same infrastructure. Demonstration state is
isolated from the official OAN deployment and uses local PostgreSQL, NATS, node
identities, ports, and fixtures.

The repository owns presentation and local scenario control, not the canonical
protocol implementations. Current node binaries and identity fixtures are
copied from the sibling OAN repositories through an explicit refresh workflow,
and source-mode execution can be selected for development when those siblings
must be tested directly.

The demos are for showing the complete resource lifecycle locally: registration,
Root verification, CDN publication, Discovery indexing, semantic discovery, and
mutual verification before a trusted Service Agent invocation.

The bundled runtime fixtures use the current OAN DID, resource package, and W3C
VC contract. Registration credentials are resolved by their current status and
are not silently replaced by archived credentials. Use `npm run sync:runtime`
after upgrading sibling OAN services or identity fixtures.

## Current Capabilities

- one-command startup of the local web UI, demo API, Root, three Registrars,
  CDN, publisher, two Discovery nodes, NATS, and optional Python service agent;
- real registration validation, Root verification, publication queues, CDN
  storage, Discovery synchronization, and semantic query progress;
- visual topology and SSE event projection that show each resource as it moves
  through the pipeline instead of replacing execution with prerecorded output;
- a trusted Service Agent path that combines resource discovery, current
  credential resolution, peer evidence, and a protected invocation result;
- mixed-resource scenarios for Agent Service, Skill, MCP Server, and Tool/API
  using the same DID and ResourcePackage model;
- a 1,000-resource high-concurrency scenario for demonstrating throughput,
  batching, queue movement, dual-Discovery indexing, and aggregate progress;
- bundled-runtime and sibling-source modes with an explicit synchronization
  command, so demos can remain stable or follow active development;
- type checking, production frontend build, current-credential regression
  tests, API snapshots, and scoped process cleanup.

The local demo keeps infrastructure roles visible. Registrars validate and
submit, Root authorizes and versions, the publisher moves approved jobs, CDN
stores the approved artifacts, and Discovery creates queryable indexes. The UI
does not bypass those boundaries by inserting resources directly into the final
index.

Identity material in the bundled topology is demo-only. Refreshing the runtime
updates binaries and fixtures together, and the current-credential test ensures
that a revoked or archived credential is not silently chosen merely because it
is present on disk.

For a full setup guide, see [DEPLOYMENT.md](DEPLOYMENT.md).

## Run

```powershell
cd D:\Works\VscodeProject\OAN\oan-demos
npm install
npm run demo
```

Open `http://127.0.0.1:5177`.

The demo API listens on `http://127.0.0.1:8787` and the browser connects by SSE
to `/events`.

## Local Requirements

- Node.js and npm.
- Python and `uv`, required by the Service Agent scenario.
- PostgreSQL server listening on `127.0.0.1:5432`.
- PostgreSQL CLI tools, especially `psql.exe`.

The OAN service executables and NATS server are bundled in this repository for
Windows x64 under `runtime/bin/win32-x64/`.

## Topology

Every scenario starts a real local OAN topology:

- 1 Root node on port `8500`
- 3 Registrar nodes on ports `8501`, `8502`, `8505`
- 1 CDN node on port `8503`
- 1 CDN publisher on port `8510`
- 2 Discovery nodes on ports `8506`, `8507`
- 1 NATS JetStream on port `4522`
- optional Python Service Agent on port `9001`

Node identities are copied from bundled genesis fixtures. Genesis Registrar and
Discovery nodes use explicit all-domain authorization: `["*"]`.

## Scenarios

- `service-agent`: registers and publishes one Service Agent, both Discovery
  nodes index it, a User Agent discovers it, exchanges VC material, and performs
  a trusted invocation.
- `mixed-four`: registers one instance each of `agent_service`, `skill`,
  `mcp_server`, and `tool_api`; both Discovery nodes return all four resources.
- `mixed-1000`: high-concurrency registration and publication of 1000 mixed
  resources, showing pipeline progress from Registrars to Root, CDN, and both
  Discovery nodes.

## Verification

```powershell
npm run typecheck
npm run build
```

API smoke example:

```powershell
Invoke-RestMethod -Uri 'http://127.0.0.1:8787/api/scenarios/run' `
  -Method Post -ContentType 'application/json' `
  -Body '{"scenarioId":"mixed-four"}'

Invoke-RestMethod -Uri 'http://127.0.0.1:8787/api/snapshot'
```

## Runtime Refresh

When upstream OAN nodes or fixtures are intentionally upgraded, refresh the
bundled runtime from a sibling OAN workspace:

```powershell
npm run sync:runtime
```

Set `OAN_DEMOS_USE_BUNDLED_RUNTIME=false` only for development sessions where
the demo should build and run services from sibling implementation repositories.
