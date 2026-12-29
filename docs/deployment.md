# Running FigRo Connect

FigRo Connect handles optional pairing, browser sign-in and image uploads. A copied or saved image-free screen and manual ZIP creation work without it.

## Local edition

The default build uses a loopback HTTP service at `http://localhost:34892`. Run `npm run connect` from the repository or open the Start FigRo launcher in the release. Use the same computer for Figma, Studio and the service. The packaged launcher checks for the service file and a compatible runtime. It ignores inherited `NODE_OPTIONS` and `NODE_PATH` settings. The Windows bundle also checks the runtime byte length before launching. Verify the ZIP checksum for integrity.

Finish the transfer first, then type Q and press Enter in the launcher. The service closes the listeners and waits for open requests. Use Ctrl+C for `npm run connect`. Stopping the service clears local pairing data. It does not revoke a Roblox credential.

The Windows x64 package includes the pinned Node distribution executable and license. The portable download needs Node.js 22.14 or newer. On macOS or Linux, you can also run `node "FigRo Connect.cjs"` from the Connect folder. A standalone local service is meant for one designer. Never forward this HTTP port to a public network.

## Shared configuration

Edit [figro.config.json](../figro.config.json) for product version, local port and limits. Keep the root, Figma and backend package versions in sync. `scripts/config.mjs` resolves the origin and plugin ID, and the build writes the same settings to the two plugins and the service. Changing the address requires rebuilding and redistributing both plugins.

| Variable | When to set it | Purpose |
| --- | --- | --- |
| FIGRO_SERVICE_ORIGIN | Hosted build | Bare HTTPS origin under your control. No path, query or credentials. |
| FIGRO_FIGMA_ID | Hosted build | Numeric ID assigned by Figma. The default ID retains the earlier development namespace. |
| ROBLOX_CLIENT_ID | Server runtime, optional | Enables browser sign-in for your registered Roblox OAuth app. |
| ROBLOX_CLIENT_SECRET | Server runtime, confidential clients only | Server-side token exchange. Omit for a public PKCE client. |
| UPSTASH_REDIS_REST_URL | Hosted server runtime | Bare HTTPS REST origin for a dedicated shared Redis store. |
| UPSTASH_REDIS_REST_TOKEN | Hosted server runtime | Token for the shared store. |
| PORT | Self-managed hosted Node process only | Port to bind behind a trusted HTTPS reverse proxy. |

Only the first two variables belong in a hosted client build. Configure secrets in the server's runtime environment. The sample [backend/.env.example](../backend/.env.example) is a reference. The process does not automatically read .env files. Never commit local settings, paste credentials into issues or put keys in a Figma layer.

## Browser sign-in

1. Register your own app in Roblox Creator Dashboard. Enable `openid`, `profile`, `asset:read` and `asset:write`. Use the identity and asset scopes required for your approved app. Review [Roblox's OAuth implementation guide](https://create.roblox.com/docs/cloud/auth/oauth2-develop) and [asset upload documentation](https://create.roblox.com/docs/cloud/guides/usage-assets).
2. Register the exact redirect URL. Local debugging uses `http://localhost:34892/oauth/callback` at the default port. A hosted instance uses the configured HTTPS origin followed by `/oauth/callback`. The local callback uses localhost to match Roblox's local development flow.
3. Set the runtime client ID and, for a confidential client, its secret. Restart the service. The plugin checks service availability when you choose Connect Roblox. Browser sign-in uses PKCE, separate browser state and pickup tickets, and an in-memory access token. Approve within three minutes and return to Figma to verify the connected account. If the link expires, close the old tab and choose **Sign in with Roblox** again. Reconnect when the token expires.
4. For group assets, authorize a group you can manage and select that group ID in FigRo. For a key, choose its owner when entering it. **Roblox checks access during upload.** A successful account selection alone does not verify a particular group. Use Assets read and write access for the intended owner.

Each PNG is uploaded as an Image asset. The service sends a userId or groupId in the creation context and checks the creation operation. The plugin then requests image metadata from Connect to confirm the exact image, owner and moderation status. Both read and write access are required. Reconnect after changing OAuth scopes. Image history is scoped to the owner and the PNG fingerprint. Reusing an explicit image ID does not copy ownership or grant permission. Allow for moderation and check use in your target experience.

## Hosted release

1. Obtain a real plugin ID and domain, register the redirect and provision a private shared store supporting GETDEL, SET with NX and EX, GET, DEL, INCR and EXPIRE. Configure TLS, log redaction and retention before testing.
2. In an isolated release checkout, set the two public build variables. Run `npm run setup` and `npm run release:hosted`. Missing hosted settings stop this build. It creates the hosted plugin ZIP and a separate service ZIP in dist. Keep local distribution builds in their own checkout since the build regenerates tracked outputs.
3. For Vercel, extract the service ZIP to a separate deployment directory. Use that directory as project root with the Node runtime and included rewrites. Supply the private runtime variables through the provider. The API module is bundled. It does not need the source checkout. For self-managed hosting use the source checkout, the same public origin and `node backend/server.mjs` behind HTTPS.
4. Keep request body and header logging disabled, especially Authorization, X-Api-Key and the OAuth query string. Review reverse proxy, CDN, tracing, error reporting, application logs, Redis monitoring and backups. Do not enable request replay for these routes. Limit request size, rate and spend at the edge. The application adds per-route rate limits. Configure the trusted client address at the hosting layer.
5. Check the live origin with test accounts and test assets before distributing the hosted plugins. Verify a denied login, group upload, pairing, disconnection and a second import. The local hosted simulation in `node tests/hosted.mjs` exercises the packaged function with a memory stand-in. It makes no deployment.
6. Publish the matching builds through the appropriate Figma and Roblox channels after review. Supply a support contact, deployment-specific privacy policy, data deletion process, terms, licensing and third-party notices. The workflow does not publish, deploy or send secrets to a client build.

## Migration from an earlier deployment

The old worker and callback handlers are retired from this source tree. An existing deployment can continue running its former code. Inventory and replace or disable those routes independently. Revoke any key that appeared in a repository or logs, review old credentials and log retention, and investigate any distribution of historical data. Removing a tracked file does not invalidate its contents or erase Git history.

## Network contract

All API calls below use POST with the header X-FigRo-Protocol set to 2. The body is JSON except for raw PNG uploads. The browser callback is a GET request. Unexpected upstream data is replaced with a generic error. See [the service tests](../backend/tests/service.test.mjs) for executable examples.

| Path | Role |
| --- | --- |
| /v2/health | Report the version, sign-in availability, image size limit and `imageVerification` capability. |
| /v2/auth/start and /v2/auth/poll | Begin browser approval and exchange the one-time pickup ticket. |
| /oauth/callback | Consume the OAuth state and record short-lived approval or denial. |
| /v2/assets/upload and /v2/assets/status | Upload one PNG and check its operation. Use a bearer token or an Open Cloud key and a user or group owner. |
| /v2/assets/inspect | Send `assetId` as a decimal string and `owner` as `user:ID` or `group:ID`. Returns the verified image ID and `moderation` as approved, pending, rejected or unknown. A creator mismatch returns 409. |
| /v2/link/start and /v2/link/connect | Issue a Studio receiver and let a single Figma sender claim the code. |
| /v2/link/send and /v2/link/receive | Queue one reviewed layout and consume it on pickup. A second unread send is rejected. |
| /v2/link/status and /v2/link/report | A sender can check a tracked transfer. Only the paired receiver can report a review or its outcome. No place details are returned. Status expires within five minutes of sending. |
| /v2/link/close and /v2/link/leave | End a session from Studio or Figma and clear unread data. |
