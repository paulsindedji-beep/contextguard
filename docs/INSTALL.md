# Install & deploy (free)

1. Get a free Atlassian Cloud developer site: https://developer.atlassian.com/console/install/
2. Use **Node 22+** and install dependencies: `npm install`
3. Log in: `npx forge login` (or set `FORGE_EMAIL` and `FORGE_API_TOKEN` from https://id.atlassian.com/manage-profile/security/api-tokens)
4. Register the app (writes the app id into `manifest.yml`): `npx forge register`
5. Validate, deploy, install:
   ```bash
   npx forge lint
   npx forge deploy -e development
   npx forge install -e development      # choose Jira (and Confluence), enter your site
   ```
6. Open Jira → Apps → **ContextGuard** → click **Load demo data**, or enter a project key and **Sync project** (queues its issues).
7. Rovo: open Rovo chat, pick the **ContextGuard** agent, ask *"What does a delay in PAY-101 put at risk?"*
8. Optional Teamwork Graph enrichment: `npx forge variables set CG_TWG_QUERY_KEY <saved-cypher-query-key>`.
9. After manifest scope changes run `forge install --upgrade`. Watch logs with `forge logs`.
10. Shareable install link (for judges): Developer Console → your app → Distribution → enable sharing.
