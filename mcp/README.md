# BOS MCP

BOS MCP is a separate Cloudflare Worker with three read-only tools.

| Tool | Use |
| --- | --- |
| `search_projects` | Browse projects or find them by project or client name. |
| `search_cards` | Find cards across projects by title, description, assignee, list, project or client. |
| `get_project_cards` | Get a project board by ID, with cards grouped under their lists in board order. |

The tools query BOS D1 on demand. They read the board JSON saved with each project and rebuild large boards from `project_chunks`. Card descriptions are returned as text, with a 1,200-character preview. To see only active cards and lists, pass `includeArchived: false`. For cross-project search, follow `next` until it is null when you need every match. An empty page can have a continuation if more projects remain to be searched.

## Deployment

| Environment | Worker | Config | Endpoint |
| --- | --- | --- | --- |
| Staging | `bos-mcp-staging` | `wrangler.mcp.jsonc` | `https://staging-mcp-bos.galexia.agency/mcp` |
| Production | `bos-mcp` | `wrangler.mcp.production.jsonc` | `https://mcp-bos.galexia.agency/mcp` |

The Worker reads D1 through a `DB` binding to a single database, so there is no API token to issue, store or rotate. The binding can write, so `d1Query` in `worker.ts` rejects anything other than a single `SELECT`. Keep that guard and its test.

1. Create a Cloudflare Access application for the hostname with a policy that allows only the BOS account authorised to use the plugin. Enable Managed OAuth and allow the redirect URIs `https://chatgpt.com/connector_platform_oauth_redirect` and `https://chatgpt.com/connector/oauth/*`. Leave localhost and loopback clients off.
2. Set `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` (the application's audience tag) as Worker variables, and point the `d1_databases` binding at the environment's database. The Worker verifies signed Access assertions for its own application. Keep `workers_dev` and `preview_urls` off and serve the Worker from a custom domain.
3. Deploy with `pnpm exec wrangler deploy --config <config>`. In ChatGPT, add a custom MCP server with the HTTPS URL ending in `/mcp` and OAuth, then complete the Cloudflare consent. ChatGPT does not let you edit a plugin's server URL, so moving hostnames means creating a new plugin.
4. Verify that an unauthenticated request gets a `401` with `resource_metadata` for the `/mcp` URL, and that all three tools return results.

[Cloudflare Managed OAuth](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/managed-oauth/) · [ChatGPT custom MCP setup](https://developers.openai.com/api/docs/guides/custom-mcp-server)
