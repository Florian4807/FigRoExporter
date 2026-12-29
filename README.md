# FigRo 2

Design a screen in Figma, import it into Roblox Studio and update the same screen as the design changes. Review additions, changed properties and protected Studio edits before applying a revision.

![Item shop created in Roblox Studio with FigRo](docs/images/studio-shop.jpg)

## Try it

Open **START HERE.html** from an extracted release. Choose **Preview the shop** to inspect four device estimates before installing. The guide walks through setup, the first import and the 400 to 325 price update. The **Examples** folder includes three editable, script-free Studio places, five layouts and a ZIP with sample artwork. You can open the places without installing either plugin.

On **Windows x64**, extract the entire Windows ZIP to a folder you plan to keep. Run **Set up FigRo for Studio.cmd**, check the proposed destination, then type **I** and press Enter. Restart Studio and open **Plugins → FigRo**. In Figma desktop, import **Figma/manifest.json** from the same folder through **Plugins → Development**. In the lightweight ZIP, follow the manual steps in **START HERE.html**.

Setup verifies the importer and saves a copy of any previous version in `%LOCALAPPDATA%\FigRo\Studio backups`. To undo an update, run setup again and choose **R**. A restore is available only when the installed file matches the recorded replacement. **REMOVE** moves a matching installation into backups. Press Enter without typing to leave everything unchanged. You can still install manually if you use a custom Plugins folder.

| Goal | How to get there |
| --- | --- |
| Try an example in Figma | On a blank page, open FigRo and preview **Item shop**, **Daily quests** or **Level up**. Choose **Add sample shop**, **Add sample quests** or **Add sample reward** to create editable layers. The same samples are available in **Help**. |
| Preview in Studio | Open [Quest badges.figro.zip](samples/layouts/Quest%20badges.figro.zip) using **Choose layout or ZIP**. Click **Preview** before entering any IDs. |
| Check controls before exporting | Choose **Phone**, **Wide phone**, **Tablet** or **Desktop** below the preview. Click the estimate to inspect a warning and locate the control in Figma. |
| Import without signing in | Select an image-free frame. Choose **Export → Copy for Studio**, paste in FigRo, then review and create. For larger layouts choose **Download layout**. |
| Update an existing screen | Export the original frame again. Compare values under **Changes**, skip any you want to revisit, check **Kept**, then apply the selection. See [Reimport rules](REIMPORT.md). |
| Resolve competing edits | When the same property changed on both sides, compare the two values. **Keep Studio** remembers your choice for this revision. **Use Figma** replaces it on apply. Leave it undecided to review it later. |
| Send directly | Start FigRo Connect for the local edition. Choose **Pair with Figma** in Studio and **Pair Studio** in Figma. Enter the code, then **Export → Send to Studio**. |
| Use images without a key | Choose **Download package** in Figma. Open the ZIP in Studio, match the images and review. You can also enter existing image IDs in Figma. |
| Upload through FigRo | Connect an account with asset read and write access. Confirm which user or group will own the new images. |

Selecting or inspecting a child does not move the export root. To change screens, select another frame and choose **Use … as screen**. Class, name and image choices are stored as plugin data. The original Figma layer names remain intact.

FigRo follows the Figma editor theme. On the blank screen, **Preview update** compares the original sample with its revision. Only **Add** creates layers. Use **Try second import** after exporting the original to apply the sample update.

**Keyboard shortcuts** work while the panel has focus. Use Ctrl+F or ⌘F to find a layer, arrow keys to browse and expand groups, Enter to inspect and Escape to clear the search. Use Left and Right on the Preview, Images and Review tabs. Focus the resize handle and press an arrow key to resize, or hold Shift for a larger step.

The local launcher shows whether browser sign-in is configured. Leave it open during transfers. After the last transfer, type **Q** and press Enter. Connect waits for open requests and clears the pairing session when it exits.

**Settings → Check Connect** tests whether the service responds, compares versions and shows available image features. **Copy for support** copies only the displayed status and version details. The check sends no design data, keys or pairing codes. Roblox permissions are checked separately when you upload.

### Share a screen review

Open **Examples/Item shop review.html** in the extracted folder to try the standalone review. Select a device, turn on **Mark controls** and match the numbers to the listed buttons. Print the current view or save it as a PDF from your browser.

To make your own, choose **Review → Save review** in FigRo for Figma. Check the artwork before saving. The file includes a preview of the Figma frame, even if you plan to skip some layers in Studio. Names are off by default. Turning them on includes the screen, visible controls and their parent names. Each view lists up to 80 controls with warnings first. The counts cover all visible controls.

The review uses estimates. Verify the imported screen in Studio. No sign-in, service, scripts or editable layout file are needed to read it.

### Track a direct transfer

Leave the result open in Figma after **Send to Studio**. **Waiting for Studio** means the layout is queued. In Edit mode, open FigRo, finish any prior review and choose **Import another screen**. If you have a draft in the paste field, review it or clear it first.

**In review** means Studio has opened the layout. The final status tells you whether Studio applied all or part of the selection, skipped the update, found no changes or closed the review. The Studio user makes every decision. Only a status comes back to Figma. **Done** stops checking without canceling the transfer. Status is available for up to five minutes. If a connection fails, check Studio before sending again.

| Original screen | Updated in Studio | Clicked in Play mode |
| --- | --- | --- |
| [![Speed tonic at 400](docs/images/studio-shop.jpg)](docs/images/studio-shop.jpg) | [![Blue button at 325](docs/images/studio-updated.jpg)](docs/images/studio-updated.jpg) | [![Existing click handler reading the new price](docs/images/studio-selected.jpg)](docs/images/studio-selected.jpg) |

The [live test](docs/validation.md#paired-review-status-on-28-december-2026) used a separate LocalScript attached to the button. The packaged examples contain no scripts or purchase actions.

### Try an update from Figma

Create the sample shop in Figma, copy the layout and create it in a blank Studio place. Rename **Buy** under **Speed tonic** in Explorer. Return to the Figma export result and choose **Try second import → Change sample in Figma**. This edits the caption, price and two colors on the original canvas. Copy the same frame again. In Studio, choose **Import another screen**, paste and review four changes and the retained name. Skip the caption, apply the other three and import the revision again. Only the caption should remain.

The guided change works on a freshly created shop or Level up sample in the same plugin session. Closing the plugin, creating another sample or editing the target styles can end the tutorial. You can continue by editing and exporting the original frame yourself.

![FigRo preview with tablet touch guides](docs/images/figma-panel.png)

The four presets use landscape viewports. **Review** counts affected controls once across devices. It also flags a clipped screen once. The phone and tablet presets check for a 44 px touch target and overlap with the default thumbstick and jump button.

Choose **Review → Custom** or **Custom…** in the preview menu to try a portrait phone, a console or your own viewport. Enter the usable width and height after insets. Swap the dimensions to check the other orientation. With touch checks on, select the warning above the artwork to see the minimum size to use in Figma. Custom sizes omit the movement guides. The custom size stays in the panel and saved reviews until you remove it or close the plugin. Test actual controls in Studio. See [measured examples](docs/device-checks.md).

### Restyle a reward

Choose **Help → Level up** in FigRo for Figma. Export the blue design and create it in a fresh Studio place. Rename **Continue** in Explorer. In the Figma export result choose **Try second import → Change sample in Figma**. Export the gold revision and review it in Studio.

| Figma frame | First Studio import | Same button after the update |
| --- | --- | --- |
| [![Figma Level up design](docs/images/figma-level.png)](docs/images/figma-level.png) | [![Studio Level up with gradients and mixed corners](docs/images/studio-level.jpg)](docs/images/studio-level.jpg) | [![Studio Level up with a gold button](docs/images/studio-gold.jpg)](docs/images/studio-gold.jpg) |

The update changes two colors, disables two gradients and one border, and resets all four corner radii in one decision. The button keeps its Studio name, attached scripts and references. [Try it with the packaged files](REIMPORT.md#restyling-an-existing-control) or [see the live results](docs/validation.md#level-up-and-style-updates-on-28-december-2026).

### Try an update in Studio

Open a blank place and choose **Item shop** in the FigRo dock. Create the shop, rename the Buy button under Speed tonic in Explorer, then choose **Try second import**. The review shows the price changing from 400 to 325 and highlights two color changes. Skip the price, apply the other changes and choose **Review again**. The price is still available and the renamed button is still linked.

| Review design changes | Resolve a caption edited on both sides |
| --- | --- |
| ![FigRo review showing a price and color changes before applying them](docs/images/studio-review.png) | ![FigRo conflict review keeping the local caption for this version](docs/images/studio-conflict.png) |

**Find** searches the active Studio list across pages. For example, look for `325` to locate the price. **Skip matches** leaves selections outside the search unchanged. Return to the full list before applying. **View import details** shows a copyable summary with counts and property names.

Names and locked properties stay protected. A saved Studio choice travels with the place. The same revision then shows that property under **Kept**. A later design change brings it back for review. If the place changes during review, FigRo clears conflict choices and asks you to check the new values before applying anything.

If a linked button changes class, the [Studio warning](docs/images/studio-class.png) shows both paths and the class to restore. Choose **Select in Explorer** to find the original object. Set that class on the original Figma layer, export again and check the [corrected review](docs/images/studio-kept.png). See [how to resolve a blocked update](REIMPORT.md#resolving-a-conflicting-revision).

### Update a selection

After importing a screen, keep it pinned in FigRo and select the controls to change. Choose **Export → Selection only** and send, copy or download. The importer checks the original screen link and shows just the selected branches. It never creates a screen from a selection. [See the selection rules](REIMPORT.md#updating-selected-layers).

### Preview the incoming design

Choose **Preview** during image matching or import review. Switch between **Fit** and **100%** to check text, spacing and artwork. **Back** returns to your review with your choices intact. This view shows the incoming design before local edits and skipped changes. Previewing leaves StarterGui unchanged.

![The Quest badges example in the Studio preview with three local thumbnails](docs/images/studio-preview.png)

ZIP thumbnails are small copies of the exported artwork. Choose **Load Roblox images → Image list** to see each layer path, asset ID and loading result in Studio. Unresolved images appear first. **Edit ID** jumps to the matching field for a ZIP. For images linked in Figma, correct the source and export again. **Check again** reopens the preview and requests the linked images. **Local only** restores the thumbnails. Test final access in the published experience with an authorized account.

### Match artwork in Studio

In Figma, choose **Export → Download package**. In Studio, choose **Plugins → FigRo → Choose layout or ZIP** and open the original `.figro.zip`. FigRo displays the image previews and layer names before changing your place.

Paste an ID or select uploaded decals, textures or image controls in Explorer and choose **Match selection**. When uploading new PNGs, keep their filename prefixes. While matching, Studio can suggest exact filename matches as you insert images. Review these before accepting them.

If several layers use the same PNG, choose **Review … uses** to give one layer a different ID or version. Choose **Review layout** to check the proposed changes. In Figma, the **Images** tab lets you search by layer or ID. Filter for **Shared links** and expand **Shared by … layers** in the inspector to replace one exact link across the current screen.

![Three identically named badges distinguished by their quest, color and filename in Studio](docs/images/studio-images.png)

The saved screen remembers approved matches. Editing one PNG prompts for just the new artwork. [Read the ZIP limits and update rules](REIMPORT.md#matching-images).

### Review artwork before it leaves Figma

Choose **Copy for Studio**, **Download layout** or **Send to Studio**. If the screen needs image uploads, FigRo renders the PNGs locally and compares them with the selected owner's history. Review the thumbnails, owner and number of new uploads. Identical PNGs share one entry even when their layer names differ. **Verify** checks an existing ID or unfinished operation. **Reuse** uses a recent approval for this owner and credential. Manual IDs stay separate.

Changing the pixels, destination, layer structure or upload history invalidates the previous confirmation. A review expires after five minutes. Choose **Download ZIP instead** to keep the artwork local.

**Stop export** ends a batch before delivery. Leave FigRo open while the current requests finish. The plugin keeps the replies for images already sent to Roblox. Export the same artwork under the same owner to check those images and continue with the rest. Stopping cannot undo an upload or recall a layout already sent to Studio. If a receipt is missing, check Creator Dashboard before retrying.

### Recovering an upload

Use matching versions of both plugins and Connect. Sign in again after an OAuth scope change. FigRo checks the returned image ID, owner and moderation before using a new upload. Existing manual IDs skip those checks. A successful check still requires testing in your target experience.

| What you see | Next step |
| --- | --- |
| Waiting for Roblox | **Check status** looks up the original operation or image ID. It cannot create an upload or deliver a layout. After approval, choose **Review export**. |
| Read or upload permission needed | Choose **Change account or key**. Use the intended owner and a key with asset read and write access. With browser sign-in, check the selected owner or reconnect to grant access. |
| Replace the rejected image | Choose **Select layer in Figma** and replace the artwork before exporting again. |
| Check Creator Dashboard | If the upload exists, enter its image ID and choose **Verify and use this image**. If the dashboard confirms no image was created, use **I checked and found no image** and reset only this request. A delayed original upload could still produce a duplicate. |

A matching image is rechecked after five minutes, a credential change or a new session. **Download ZIP** remains available offline. Clearing image history in Settings removes all saved checks for every owner. Reserve it for a deliberate reset.

### Installation from source

1. Use Node.js 22.14 or newer. Run `npm run setup`, then `npm run build` at the repository root.
2. In a design file in Figma desktop, choose **Plugins → Development → Import plugin from manifest**. Select [figma-plugin/manifest.json](figma-plugin/manifest.json).
3. In Roblox Studio, open the local Plugins Folder. Back up an earlier importer outside it, copy [FigRoImporter.lua](roblox-plugin/FigRoImporter.lua) into it and restart Studio. Open **Plugins → FigRo** in Edit mode. Local plugins have broad permissions. Review the source before installing.
4. For pairing or image uploads, start `npm run connect` and keep it open. The default service listens on loopback only. Browser sign-in is an optional deployment feature. No key or service is needed for the samples.

### What converts

FigRo creates native frames, text, buttons, text boxes, images, scrolling frames, CanvasGroups and ViewportFrames. It handles solid fills, linear gradients, strokes, rounded corners, some rich text and common auto-layout settings. Vector art and some effects are flattened. A flattened layer exports its children in the image. Ignoring a layer skips its entire subtree.

For a large **TextLabel**, switch on **Fit large headings** to let the heading scale further. It enables RichText and escapes literal markup on export. If a script replaces that text later, it should escape special characters such as `&`, `<` and `>`. The setting is optional and does not enable rich text for a text input.

Use **Text fit** on a Figma text layer to choose automatic scaling, wrapped lines, a single line or a trailing ellipsis. During import, Studio flags potential clipping and overlapping controls. Choose **Check layout and text** to compare available space with measured text sizes. After importing, use **Check → Check selection** on a Studio screen or control to locate problems in Explorer. [Read the layout check guide](REIMPORT.md#check-layout-and-text).

Linear gradients can include transparent stops and a shifted or angled color transition. FigRo simplifies gradients with more than 20 stops including endpoints. Review warnings about masks, stacked paints, effects and uneven border widths. To preserve a complex visual as a single image, choose **ImageLabel** and check the result in Studio Preview.

Use **Scale** to resize a screen together with its padding, list gaps, grid cells and scrolling area. Choose **Pixels** for fixed dimensions. The root is centered and preserves its aspect ratio. FigRo keeps floating controls, uneven cells and custom grid placements at their design positions when a native list or uniform grid would move them. [See how sizing works on reimport](REIMPORT.md#responsive-layouts).

In Studio, select controls in Explorer and open **Edit**. Move by a set number of pixels, align to a parent or a group, distribute equal gaps, move an anchor or resize in proportion. **Size → Convert units** switches position, size or both between scale and pixels. [See the edit safeguards](REIMPORT.md#edit-in-studio).

**Edit → Change class** can create a hidden visual copy or replace a compatible control after review. Replacement changes its Studio instance. Check scripts and references before proceeding. [See conversion limits](REIMPORT.md#change-a-studio-class).

**History** lists recent Studio imports. Choose **View details → Review layout** to compare a previous input with the current screen. Saving copies between sessions is optional. [See what history remembers](REIMPORT.md#import-history).

Fonts, gradients, rotations, masks, complex layouts and interaction behavior can differ. Review warnings and test device sizes in Studio. Add your own game logic, scripts and purchase actions.

### Place a design in the world

![The Item shop mounted on a part in Roblox Studio](docs/images/studio-surface.jpg)

After importing, choose **Create world UI**. You can also select a ScreenGui or a single control in Explorer and choose **Edit → World UI**. Add a part in Workspace to the same selection to use it. Otherwise FigRo creates an anchored, noncolliding sign or invisible marker in front of your camera.

* **Surface** uses one face of the part. FigRo centers the design on a fixed canvas and adds margins if the proportions differ. Set the width in studs for a new sign.
* **Billboard** faces the camera. Set its width in pixels, vertical offset and maximum viewing distance in studs. **Always on top** makes it visible through objects.
* **StarterGui** links the copy to the part through Adornee so controls can receive input. Surface buttons require CanQuery on the part. **On part** creates a static display.

Check the design dimensions, placement and omissions in **Review placement**. **Create copy** leaves your source intact. One Studio undo removes the placement. Read the [rules for independent copies](REIMPORT.md#world-displays) before planning updates.

The compatibility reader recognizes older trailing tags such as `_button`, `_image`, `_white`, `_ignore`, `_scroll`, `_canvas`, `_vpf`, `_input`, `_list` and `_grid`. New designs can use the Studio properties panel. The two example routes have separate source identities. Use a fresh place to switch from a built-in Studio sample to a Figma-created sample of the same name.

### Limits

| Item | Default |
| --- | --- |
| Screen | Up to 5,000 source nodes and depth 100 |
| Direct layout | 2,000,000 bytes, one unread transfer per session |
| Pairing | One-use code for 5 minutes, session up to 30 minutes, queued layout up to 5 minutes |
| File import | 16 MiB of JSON in Studio |
| Rendered images | Up to 2× and 2,048 px on the longer side, up to 128 MiB of unique PNGs per export |
| Automatic upload | Up to 20 MiB per image locally or 4 MiB through the hosted function, subject to Roblox limits |

## Build and test

| Command | Result |
| --- | --- |
| `npm run setup` | Install locked dependencies under figma-plugin. |
| `npm run build` | Type-check the exporter and generate both plugins and example layouts. |
| `npm test` | Build and run the Node protocol, exporter and distribution checks. |
| `npm run test:studio` | Run importer and transfer tests, then build and reopen the sample places. Uses Lune 0.11.2 from PATH or a checksum-verified download in .tools. |
| `npm run setup:panel` | Install the Chromium headless shell for browser checks. |
| `npm run check` | Run Node, Luau and headless panel tests. |
| `npm run release` | Test, build and verify the lightweight ZIP and checksums in dist. |
| `npm run release:windows` | Also build a Windows x64 ZIP with a verified Node runtime. |
| `npm run test:packages` | Test both packaged services, extracted Figma files in a simulated host, offline guides and Windows setup. Stop Connect first so the test port is available. |
| `npm run check:secrets` | Check the Git index for private files and credential patterns after staging changes. |
| `npm run release:hosted` | With the deployment variables set, create separate hosted plugin and server ZIPs. |

Edit [figro.config.json](figro.config.json), [the Figma source](figma-plugin/src), [the Studio source](roblox-plugin/src), [the service](backend/src) and [sample definitions](samples/designs.mjs). The Figma controller is [code.ts](figma-plugin/code.ts). The build generates the manifest, code.js, ui.html, FigRoImporter.lua and sample JSON files for direct use. Avoid editing them directly.

The separate Roblox UI kit and earlier product research are outside the customer download. The [build workflow](.github/workflows/build.yml) checks pull requests, rollback tags and manual runs. It only saves downloadable artifacts on tags beginning with `v`. Publishing and deployment are separate decisions.

- [Privacy and data handling](PRIVACY.md)
- [Deploying Connect and enabling sign-in](docs/deployment.md)
- [Release and live validation checklist](docs/validation.md)
