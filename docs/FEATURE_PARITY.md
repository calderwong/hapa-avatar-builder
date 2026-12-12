# Avatar Builder interface coverage

Use [the detailed matrix](../docs/API_CLI_UI_PARITY.md) for platform-specific behavior. The [public fixture policy](../docs/submission/PUBLIC_SAFE_FIXTURE_BOUNDARY.md) explains what the static demo can show. Commands assume an installed checkout. Local API examples require a configured operator installation.

| Capability | API | CLI | UI | Data source | Auth | Verification | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Explore demo Cards | Static fixture reads only | `npm run build:pages` prepares the bundle | Hosted Builder profile rail and Tarot browser | Curated public judge fixtures | Public read access. No durable editing on Pages. | [Demo tests](../tests/build-week-public-demo-content.test.mjs) check profile and Card counts. [Runtime tests](../tests/public-demo-runtime.test.mjs) check asset paths. | verified |
| Discover local capabilities | `GET /api/health`, `GET /api/overcard/capabilities` | `npm run cli -- capabilities --json` | Builder header and Hand connection state | Node manifest and consumer adapter | Trusted local installation and host origin policy | Check the Builder ID and inspect the Overcard host declaration separately | partial |
| Audit a profile | `GET /api/avatars/:id/audit` | `npm run cli -- audit ID --json` | Avatar Card completeness | Selected local Avatar store | Operator filesystem access or authorized app session | With the same profile compare required slots and attached assets | partial |
| Prepare a context package | `GET /api/avatars/:id/attach?target=comic` | `npm run cli -- attach ID --target comic --json` | Inspect linked media and Cards in Builder | Avatar IDs and source references | Authorized local access. Publication is separate. | Compare target and source IDs. The browser does not certify an export. | partial |

Verified coverage here is limited to the static fixture and package checks. A clean public clone cannot establish readiness of the private operator services.
