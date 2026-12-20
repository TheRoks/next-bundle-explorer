# Architecture and code quality

## Bounded context

The explorer analyzes relationships between outputs, modules, routes, builds, and runtime observations. It does not infer that a chunk was requested solely because it exists in an analyzer graph. Build-time output membership, observed initial requests, and render evidence are distinct concepts in the domain.

The implementation follows domain-driven design with a single bounded context. Most domain behavior is expressed as pure functions over readonly models; identity and evidence rules live in the domain rather than UI handlers. The session aggregate in the application layer owns build selection and route-specific annotations.

## Dependency rule

```text
CLI / browser  →  application  →  domain
                     ↑              ↑
                 infrastructure adapters
```

- **Domain**: bundle model, chunk identity, comparison, merge, totals, and evidence classification. No platform APIs or dependencies on outer layers.
- **Application**: `SnapshotSource` port, snapshot loading use case, explorer session and comparison read model. Use cases do not know how snapshots are stored or exported.
- **Infrastructure**: Next.js process execution and history, loopback server and browser launch, and adapters for external formats. Only these modules interpret external data structures.
- **Presentation**: DOM event wiring and view components. Data entering from files, clipboard, the server, or UI controls is checked at its boundary.

The architecture test validates inward imports. The portable core and browser type checks exclude Node.js types; the Node build excludes DOM types.

## Domain invariants

- Each build has at least one route; route paths are unique.
- Each route has unique normalized chunk paths.
- A comparison always has a baseline, a target, or both. A discriminated union represents the three valid cases.
- A size is either a finite nonnegative number or `null` (unknown). Metrics retain their distinct semantics. Deltas are suppressed for incompatible or partial route totals.
- Exact filenames take precedence over inferred identity matches. Ambiguous module identities never force a match.
- Dynamic intent follows actual graph edges, including same-source server/client variants. Graph reachability is restricted to route roots when available.
- Observations and render annotations belong to a build/route pair. Manual render status can explicitly override other render evidence, including resetting to unknown.
- The highest suspect evidence level requires a lazy import, an observed initial request, and explicit absent-render evidence.

## Extending the explorer

For another export format, implement a decoder in `src/infrastructure/formats/`, register its format adapter, and normalize the result to a `Build`. Test malformed and valid inputs. Keep format-specific metadata and decoding outside the domain.

For another snapshot provider, implement `SnapshotSource` and inject it into `loadBuilds`. Unit tests use an in-memory provider. Add adapter-specific integration tests for real providers.

For a new analysis rule, write a pure domain function and test it independently. Add an application read model if the view needs a derived projection. Render the result in a small view component.

## Development checks

- `pnpm typecheck`: independent core, browser, and Node compiler checks.
- `pnpm lint`: correctness and suspicious-code checks, including explicit-any and non-null assertion prohibitions.
- `pnpm check`: lint, clean build, type checking, domain, adapter, HTTP and architecture tests.
- `pnpm test:browser`: Playwright tests against the packaged browser bundle.
- `pnpm test:integration 16.5.0` / `16.5.3`: fresh native Next.js analysis in a synthetic application.
- `pnpm format:check`: consistent repository formatting.

Retain the existing CLI and format contracts unless a documented compatibility change is necessary. Use test fixtures containing synthetic data only. Keep the loopback serving policy and do not introduce runtime dependencies casually.
