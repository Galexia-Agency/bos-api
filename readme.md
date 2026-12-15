# BOS API

BOS API runs on Nuxt 4 and Nitro's Cloudflare Workers preset with Drizzle ORM and D1. The legacy BOS frontend uses the same root paths, methods and response shapes. [TV-Shows](https://github.com/joebailey26/TV-Shows/tree/2e1ce7921d1b984ed4c5277e0eb252f1bb3d3765) is the reference for Worker bindings, SQL migrations and batch queries.

## Development

Use Node.js 24 and pnpm 10. The Galexia ESLint package requires GitHub Packages read access.

```sh
pnpm install --frozen-lockfile
pnpm migrations:apply:local
pnpm types:worker
pnpm lint:scripts
pnpm typecheck
pnpm test
pnpm build
node scripts/smoke.mjs
```

Use `pnpm dev` for Nuxt development and `pnpm preview` to preview the compiled Worker. The smoke test uses a temporary local D1 instance and generates its own JWT signing key. Keep real backups, secrets and database exports in private storage. The ignored `.private/` directory can hold short-lived local rehearsal files.

Generate schema changes with `pnpm migrations:generate:schema`. Review generated SQL, including foreign keys on SQLite table rebuilds, and commit the SQL and Drizzle metadata together. Wrangler records applied migrations. Test the fresh database and upgrade paths before applying to staging. Staging and production have separate Wrangler files because the Nitro-generated configuration for local preview cannot contain named environments.

## Environments and secrets

| Target | Worker and D1 database | Host |
| --- | --- | --- |
| Staging | `bos-api-staging` | `api-staging.galexia.agency` |
| Production | `bos-api` | `api.galexia.agency` |

Use the existing BOS Access application. Configure its audience and team hostname in Wrangler and retain its OPTIONS forwarding so the Worker can apply its origin allowlist. Disable `workers.dev` and deployment preview URLs. Use `WRITE_ENABLED=false` to pause changes, including both Pandle routes, whenever a frozen dataset is needed.

Pipe the legacy `GOOGLE_*` and `PANDLE_*` environment entries over SSH to `pnpm exec tsx scripts/migration/worker-secrets.ts staging` or `production`. The utility uploads the values via Wrangler without printing them. Runner credentials for the deployment workflow belong in the designated GitHub environment, with `CLOUDFLARE_API_TOKEN` and the `CLOUDFLARE_ACCOUNT_ID` variable. Grant the repository read access to the Galexia ESLint package.

Pushes to `master` validate and deploy to production automatically. Run **Deploy BOS API** manually from `master` or `codex/workers-d1-migration` to deploy to staging. Both paths apply D1 migrations and deploy the tested build only after validation succeeds.

Lint, type checking, tests and the Worker build run as four parallel jobs. The Worker smoke test runs in the build job once the compiled Worker is available.

## Migration and recovery

1. Use a complete MariaDB snapshot taken with `mysqldump --single-transaction --quick --skip-lock-tables --no-tablespaces --hex-blob --default-character-set=utf8mb4` and the BOS database's existing credentials. Send the dump directly over SSH to private storage. The R2 rehearsal candidates were OAuth login HTML, so the rehearsal used an SSH snapshot. The `pnpm db:backup` command validates a selected R2 object before accepting it.
2. Apply D1 schema migrations. Run `pnpm db:import staging PATH_TO_DUMP` to rehearse. Docker runs the restore with no network or persistent volume. The tool compares table and column inventory, canonical row checksums, financial totals, sequences and foreign keys. It retains legacy blank JSON fields and the original unmatched contact references.
3. Keep a verified rehearsal recovery bookmark. Confirm that the existing frontend loads from staging, the Google and Pandle integrations behave as expected, and stale board writes are rejected. Both Pandle jobs previously ran at midnight UTC and share a single Worker cron trigger on that schedule. The 404 path preserves the last stored project ledger.
4. Pause legacy writes and cron mutations. Wait for ongoing requests to finish, take a fresh snapshot, then run `BOS_FROZEN=yes pnpm db:import production PATH_TO_DUMP`. The importer requires an empty destination. Keep the final snapshot and record the original Worker routes and hosting state. Add the production route with writes disabled and check authenticated reads. Then enable writes and verify both scheduled jobs over 48 hours.
5. Before D1 accepts writes, rollback consists of removing the production Worker route and resuming PHP and both original cron jobs. After D1 accepts writes, pause D1 changes and reconcile those accepted changes to MySQL before switching. Keep PHP and MariaDB throughout the observation period. Retire the legacy backup Worker and origin after successful acceptance. Preserve historical R2 objects.

D1 Time Travel was rehearsed on staging by restoring a pre-test bookmark and comparing all source records again. Keep the [D1 recovery instructions](https://developers.cloudflare.com/d1/reference/time-travel/) available during cutover.

The December 2026 cutover routes the existing API hostname through a Worker route on the original proxied DNS record. To freeze the Worker while preserving that route, redeploy with `--var WRITE_ENABLED:false`. The EasyEngine PHP container remains stopped during the observation period. Cron entries 20 and 21 retain their IDs with their commands temporarily set to `true`. To restore the legacy scheduler during rollback, set those commands to `sh -c 'php components/pandle/monthly_stats.php'` and `sh -c 'php components/pandle/project_profit_loss.php'`, respectively.
