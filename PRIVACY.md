# FigRo 2 data and privacy

Check Settings in the Figma plugin for the exact FigRo Connect address. The local edition uses a service on this computer. A hosted edition uses the operator's HTTPS service. Only connect to a service you trust.

## Working in Figma

- Previewing, inspecting, assigning classes, creating samples and preparing offline ZIPs run within the Figma plugin. There is no external ZIP library download or automatic sign-in request.
- On export, FigRo stores a non-secret document identifier in Figma plugin data. Class, Studio name, image overrides, text fit and the Fit large headings setting are stored on their layers. These values travel with the design according to Figma's own save and sharing behavior.
- Copy and file exports that have no new uploads need no service. They include layer names, text, geometry, styles, source IDs, settings and image references. ZIP packages can contain PNG images and small thumbnails in the ZIP metadata. Consider these files and your clipboard private design material.
- **Save review** creates an offline HTML file with a PNG of the selected Figma frame, dimensions, control positions, counts and device estimates. Visible artwork and text can include content skipped on import. Control numbers are used by default. You can choose to include the Studio names of the screen, visible controls and their parent layers. Check the file before sharing it. FigRo does not send it to a service.
- **Check Connect** sends an empty health request to the configured service. It does not send your keys, owner IDs or artwork. **Copy for support** copies the status and version details shown in that dialog.
- FigRo does not collect analytics. Recent activity is a short list in the panel for the current session.

## Optional pairing

Studio requests a short-lived receiver session. Figma claims a one-use code within five minutes. Pairing lasts up to 30 minutes. Opening a pairing session sends network requests to the configured service. The service receives the layout when you choose Send to Studio. The transfer contains design data and image IDs. Account credentials and PNG files are handled separately.

For up to five minutes after a tracked send, Connect stores a transfer identifier and status. Studio reports when the review opens and whether changes were applied, partly applied, skipped, unnecessary, dismissed or rejected. Status reports contain no Studio place names, scripts, property values or user IDs. Figma checks for these updates while the result is open. Closing it stops checking. Disconnecting ends access to the status. The result describes the review at that point in time and does not track subsequent edits or Undo.

The service queues one layout until pickup or expiry, up to five minutes. It removes a queued layout when either plugin disconnects successfully. Closing or losing a plugin without disconnecting may leave the session until it expires. Local storage is process memory. The provided hosted deployment uses a shared Redis store. Its operator controls region, backups and infrastructure retention. A rate limit uses a hash of the network address and route for about one minute. Expired local entries are periodically swept. Treat codes and paired windows as private.

## Optional Roblox access

- Connecting checks service availability. When configured, browser sign-in requests Roblox identity, profile and asset read and write access. The service stores a one-time login state and verifier for up to three minutes, then a temporary approval code and verifier for up to 90 seconds. It exchanges them with Roblox and sends the profile and short-lived access token to the originating plugin session. The service does not persist the access or refresh token. FigRo does not save browser sign-in between sessions.
- When you use an Open Cloud key, the plugin keeps it in memory for this session unless you explicitly select Remember. Remembered keys are stored in Figma client storage along with their label, user or group and numeric ID. This storage is not a password vault. Legacy profiles in the same plugin namespace can be reused.
- For an upload, FigRo Connect receives the credential, intended owner, image name and PNG and forwards the request to Roblox. It uses the credential again to check upload status, ownership and moderation. The application does not persist these uploads or log tokens, authorization codes, full requests, user details or images. Roblox retains uploaded assets under its own policies. Disconnecting does not delete uploads.
- The image history in Figma client storage stores owner-scoped PNG fingerprints, asset IDs and progress markers including pending operation paths. Each save limits the combined history to 2,000 entries when possible. Unfinished entries are retained to prevent duplicate uploads. It contains no PNG data. Matching an uncertain upload by ID sends the selected ID, owner and credential through Connect to Roblox for verification. Checking status never sends new PNG data. Resetting one uncertain request removes its progress marker. Clear the full history separately in Settings.
- Hosting providers, application gateways and browsers may retain metadata or callback URLs. Operators must configure log redaction and retention for their deployment. This document describes the supplied application code. It does not guarantee deletion from third-party infrastructure.

## Studio and removal

Layout checks read the selected UI or an incoming design copy. Text measurements use Roblox's text service, which can load font resources. Results stay in the dock. FigRo does not send these checks to Connect or change your layout.

Windows setup checks the local Studio Plugins folder for other FigRo copies. It reads the installed importer and the packaged file. Installing or restoring saves a local backup of the previous importer, including any edits to that file. **REMOVE** moves the matching plugin into backups. Setup uses no network connection. You can delete unneeded backups from `%LOCALAPPDATA%\FigRo\Studio backups` after verifying your installation.

The importer reads a selected ZIP in memory. FigRo keeps thumbnail data while you review the import. It discards the temporary display images when you leave the image list or preview. The preview uses a separate copy of the incoming design in the dock. Choosing **Load Roblox images** or **Check again** in the preview requests the linked images from Roblox. The **Image list** snapshot contains the layer paths, IDs and loading results. It stays in the Studio dock. **Local only** switches back to the ZIP thumbnails. It does not clear Roblox's cache. The Studio plugin does not upload your files. While the matching page is open, FigRo can read the names, filename identifiers and image IDs of decals, textures and image controls inserted into Workspace, ReplicatedStorage and ServerStorage. Suggestions stay in that review. **Match selection** can query Roblox for asset names when a selection has no usable filename prefix. FigRo leaves those objects in place.

When you apply a layout, FigRo writes UI instances, a source identifier, stable layer IDs and a baseline of imported properties to the selected place. That baseline can include original text, PNG fingerprints and approved image IDs. These attributes may reach collaborators or players with the UI. Do not include confidential information. Keep the attributes if you want safe updates.

Use Disconnect to end the current account session. Use Settings → Storage & document links → Forget all saved keys to remove saved keys and older profiles for this plugin ID on the current client. Clear image history separately. Keys saved under another development or published plugin ID must be cleared there. Delete exported files where you saved them. To invalidate access, revoke the key or application authorization with Roblox. Uninstalling the plugins does not delete design data or existing game UI.
