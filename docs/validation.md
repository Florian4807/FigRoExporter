# FigRo release checks

The build is local until someone explicitly publishes the plugins and deploys the service. A successful automated run does not authorize either action.

## Repeatable build

Use Node 22.14 or newer and a clean checkout. On Windows PowerShell you can use npm.cmd if script execution is restricted.

1. Run `npm run setup` and `npm run setup:panel`. The first Studio test also downloads a pinned Lune archive if Lune 0.11.2 is unavailable on PATH. Its checksum is checked before extraction.
2. Run `npm run release:windows`. This builds the lightweight edition, the Windows x64 bundle with its Node license, standalone samples and archive checksums.
3. Run `npm run test:panel` and `npm run test:packages`. Keep the configured port available for the packaged service checks. Review the screenshots under test-results.
4. Check the generated manifest, code.js, ui.html, importer and layouts against your source tree. Keep the version in all packages and the configuration synchronized.
5. Verify the SHA-256 digest beside each ZIP. Every archive also has an internal checksum list. Only files explicitly listed by the release script are packed.
6. In a separate checkout, build the hosted variant using a test HTTPS address and a numeric test plugin ID. Run `node tests/hosted.mjs` to exercise its bundled handler with a local stand-in. Never publish these test settings.

GitHub Actions checks pull requests to main and figro-2, version tags and manual builds. Only tags beginning with `v` store download artifacts. The `figro-2.*` rollback tags run the checks without distributing downloads. Neither path deploys services or publishes to stores.

Run `npm run check:secrets` after staging changes. It checks the complete Git index for private configuration paths and common credential patterns, including encoded Roblox key wrappers. Packaging checks the selected files again. These checks cannot identify every secret or determine whether a previously exposed key has been revoked. Follow the [migration checklist](deployment.md#migration-from-an-earlier-deployment) for earlier deployments.

## What automated checks cover

- The Figma tests execute the compiled sandbox with simulated document, selection, rendering and storage APIs. They check pinned roots, layer names, manual references, account and owner changes, offline exports, upload failure recovery and image reuse.
- The browser check drives the compiled HTML and sandbox in Chromium while blocking external requests. It checks replies through a nested Figma desktop bridge and rejects unrelated senders. The host supplies the sample preview and simulated Roblox responses. It exercises responsive layouts, keyboard navigation, copy, file, image manager, ZIP, pairing and group confirmation.
- Service tests use real loopback HTTP with fake upstream responses. They check pairing expiry, one-use tickets, owner routing, denial, error redaction and shared-store operations.
- The Luau tests compile the distributed plugin and exercise the importer with Roblox datatypes through Lune. They check validation, stable identity, protected edits, history cancellation, legacy metadata migration, matching selected decals and sample reloads.
- The dock test drives the distributed review callbacks with simulated widget events and real Roblox datatypes. It covers widths of 388, 176 and 160 px, both theme callbacks, stale decisions, paste recovery and repeat imports. It checks control state and labels. Actual font rendering and mouse targeting require Studio.
- The artwork check exports six layers sharing five PNGs, including duplicate names and a non-ASCII layout filename. It runs the built importer against the package, checks damaged and unsupported archives, and verifies that changing one image preserves the other matches through a serialized place reload. The dock checks include cancellation, pagination, invalid IDs and changes after review.
- The transfer test sends six layouts from the compiled Figma sandbox through local Connect to the Luau receiver and planner. It checks that revised shop artwork and prices preserve a wired button, local position and caption. It reorders 30 inventory cards, keeps one removed card and a local child, and verifies that repeated art uploads once per owner. A simulated group upload failure blocks delivery until retry, which sends only the failed image to the simulated asset service.
- Package tests verify the ZIP entries, launch the extracted services, send and collect a layout and load the offline guide at desktop and mobile widths.

## Studio results on 28 December 2026

Tested the FigRo 2.0.0 local import engine in Studio Edit mode on temporary copies of both sample places. The generated importer in both ZIPs had SHA-256 `1c00e26b56b32e2879171ca6ad047f7730d34c22264352634797accadb7a2290`.

- Both original layouts proposed zero writes. The second shop layout proposed four property updates on the untouched shop.
- With a renamed Buy button, an attached LocalScript and a locally edited caption, the update applied three properties. Undo restored the price to 400 and Redo returned it to 325. After saving and reopening, the script, button name and caption remained, and the same revision proposed zero writes.
- Redrawing Buy with the same name and moving a locally deleted Buy under a new parent each stopped the import before any writes.

### Live plugin transfer on 28 December 2026

Used the development manifest in Figma desktop, a local copy of that Studio importer, a blank test place and FigRo Connect on the same Windows computer. The first pass exposed two issues. A rebuild could briefly leave the watched manifest empty. Desktop sandbox replies came from the Figma editor above the bridge iframe. Both fixes are covered by regression tests.

1. Created an editable Item shop on the canvas. The corrected panel opened on the selected frame with 103 editable layers, no images and no reported issues.
2. Paired through the Studio toolbar and the Figma plugin. **Send to Studio** proposed 194 objects. StarterGui stayed empty until **Create**.
3. Renamed the tonic button to PurchaseTonic, edited the caption, added an object reference, input binding and a test LocalScript. Clicking the button in Play mode displayed the original price of 400.
4. Edited the original Price layer in Figma to 325. The pinned export still included the entire shop. The Studio dock proposed one change and two kept edits. After **Update**, the same button, script, binding, reference, Studio name and custom caption remained. Clicking in Play mode displayed 325.
5. Sent the identical frame again. The review showed zero additions, zero updates and two kept edits. Saved the local test place.

The 2.0 shop fit the desktop, phone and tablet viewports without clipped text. The default jump control overlapped the rightmost purchase button on small phones and tablets. This was a layout issue in the sample. The test did not use real purchases, upload any Roblox assets or publish a place. Upload tests used simulated upstream responses.

### Studio review and touch layouts on 28 December 2026

Tested the FigRo 2.1 release candidate with local copies of the sample projects. Changing Caption while the review was open stopped the first confirmation without writing to the shop. The refreshed review kept the local caption and the skipped price. Applying the two selected colors left the price and its history at 400. The next review offered the single remaining change to 325. Studio Undo and Redo restored all three properties together on a full revision.

The review remained usable at a floating content width of 176 px. Below 166 px the dock asks for more space. Scrolling and resizing preserved which changes were skipped.

The release candidate importer with SHA-256 `a4c5e18fcabaf1a915668dbdc3e21f74bf407079509cc89a9a2706ab544d13d1` opened the generated Item shop with zero writes. The Studio file picker opened the second layout, which offered four changes and applied them after confirmation. The paste field rejected incomplete JSON, then accepted the original 30,836-byte layout and showed all four reverse changes before applying them. The next review showed zero writes.

Both samples passed 30 landscape presets in Studio Play mode. [Measurements and tablet screenshot](device-checks.md) include the actual viewport after device insets. These are simulator checks using the default controls. Verify custom controls and interactions on your target devices.

### Figma desktop and Studio clipboard on 28 December 2026

The 2.1.0-rc.2 local plugin pair was tested with a fresh blank place, without Connect or Roblox uploads. The importer SHA-256 was `9b2e5a1dee5768d6adcdc4436c37beaaee060d57a0b06c30bae78e8175e38569`. Figma reported a sync warning. These checks cover the local canvas and the saved Studio file.

1. The 2.0 shop flagged three controls across devices and two collisions on Tablet. Selecting a warning selected the corresponding Buy button in Figma and kept the shop pinned. A fresh 117-layer shop showed no warnings or images.
2. **Copy for Studio** delivered a 34,328-byte layout. The dock listed 218 objects. StarterGui stayed empty until **Create**. Renamed the Speed tonic button to SelectTonic and attached a local test script, a custom attribute and an ObjectValue reference.
3. **Try second import → Change sample in Figma** changed the caption, price and two accents. The new 34,284-byte layout proposed four edits and one kept name. Skipping the caption applied the two colors and price. The caption stayed unchanged. A broken paste produced a visible error and **Clear** removed the error and the draft. Repeating the valid paste offered just the skipped caption.
4. Applied the caption and saved the place locally. One shop remained, with its original button, script, reference and attribute. Clicking it in Play displayed “Selected for 325”. The transferred shop passed the 30 landscape presets with a minimum side of 44.5 px and minimum control clearance of 12.3 px. The test script is separate from the distributed samples.

### Competing edits on 28 December 2026

Tested 2.1.0-rc.3 in the 388 px wide Studio dock, using a temporary local copy of the sample shop. Changing the Studio caption after selecting **Use Figma** invalidated that choice and stopped the first apply. Saving **Keep Studio** while skipping all three ordinary edits left the price at 400 and recorded just the caption choice. A later apply combined the three visual edits and a saved choice. Undo and Redo restored the price, colors and decision together.

Reopened the saved place with the updated confirmation labels in importer `c2eedff6d71c9fdf95f666eb5eb6e929608eb2fd82d1b80017ce793f6d9cfe68`. The same revision offered zero changes and showed the local caption and renamed button under **Kept**. Sending the older design reopened the caption conflict. **Use Figma** applied all four changes, retaining the name, script, custom attribute and button reference.

In the [176 × 626 Studio dock](images/studio-compact.png), switching from **Use Figma** to **Keep Studio** updated the confirmation counts. Skipping the price, shrinking to 160 px and widening again preserved both choices. The first apply changed two colors and saved the caption choice. Only the price remained on the next review. After applying it, the renamed button retained its script, attribute and reference.

### Daily quests artwork on 28 December 2026

In Figma desktop with 2.1.0-rc.3, created a Daily quests sample and mapped three layers called Badge to ImageLabel. The pinned 760 × 456 frame exported a 10,663-byte layout and three distinct 116 × 116 PNGs. The colors, transparent corners and filename prefixes matched the pixels and file hashes. Figma displayed a sync warning. Only the local export was checked.

Opening the extracted layout before matching images left StarterGui unchanged and reported only one missing badge. Using **Match selected decals** on a folder of three local test decals in reverse order, then reopening the file, offered 46 objects. **Create** assigned the correct test ID to each badge. Reopening proposed zero changes. The PNGs came from Figma. Roblox IDs were placeholders, so this test does not cover uploading, moderation or Roblox delivery.

### Direct ZIP import on 28 December 2026

Tested the 2.1.0-rc.4 candidate in Figma desktop and a blank local place. The [image matcher](images/studio-images.png) showed the three original colors and separate layer paths. Extracting the new ZIP yielded the same JSON and PNG bytes as rc.3. An older archive opened without thumbnails. A temporary ID was rejected. Matching a folder filled an empty field and kept a different typed ID.

With importer `5c70b830993768ce6476529cb2a495974b39ced0459727418e4e21c2d313fbb7`, entered two test IDs, resized to 176 px and used **Find missing**. Studio scrolled to and focused the last field. The review listed 46 objects. **Create** added them and the place was saved with a test script, attribute and object reference on the second badge.

Changed only the second badge from mint to coral in Figma and exported another ZIP. After restarting Studio and opening FigRo from the Plugins toolbar, two matches were ready. The new preview was coral. Entering the third ID proposed exactly one edit. Skipping preserved the old match. Applying the change, Undo and Redo switched the ID and its saved match together. The local script read the new ID in Play, and the reference and attribute survived. A misleading history-sync label when skipping was corrected afterward and is covered by a dock regression test.

These checks used local placeholder IDs. They do not establish successful image delivery from Roblox, moderation, group permissions or production availability.

### Existing Roblox image through paired plugins on 28 December 2026

Ran the Windows package of 2.1.0-rc.4 with its bundled Node runtime and importer `470d3a8a0061498900885946f2706b4512104f9ec8e0f7a7a5f96bb71516daa5`. Connect listened on loopback only. Browser sign-in was off.

1. Selected Quest 2 in Figma desktop and linked its Badge to the existing lock image from [Roblox’s UIScale example](https://create.roblox.com/docs/reference/engine/classes/UIScale). The image manager accepted the URI and showed the numeric ID.
2. Paired the actual plugins. **Send to Studio** offered 15 objects in an empty local place. After **Create**, the image loaded in Edit and Play. The client reported a successful fetch and the lock appeared behind the number.
3. Repeated the transfer while the first result was still open. **Import another screen** received the waiting layout and showed zero changes. Disconnected from Figma, cleared the test link, stopped Connect and restored the previous Studio plugin on disk.

This verifies delivery of an existing image. No new asset was uploaded and no place was published. The Figma file had a sync warning, so the checks cover the local canvas.

### Read-only Studio preview on 28 December 2026

Tested 2.1.0-rc.5 in an isolated place. The first build displayed a linked image without updating the loaded count. The corrected importer `cdd7a54ea3d1c840184060c82ad97f7b65b80580f6e704aadebe92e6b97c22f6` rechecks pending layers for up to 13 seconds.

- The Figma ZIP showed three badge colors before entering IDs. The 760 × 456 layout fit at 49% in a 388 px dock. Original size enabled scrolling. The preview had no interactive controls inside the design. StarterGui stayed empty.
- With one valid ID, **Load Roblox images** showed the linked lock and kept the other two ZIP thumbnails. The counter reported one of one loaded. Switching to **Local only** restored the coral thumbnail and preserved the zoom and scroll position. Adding an unavailable ID reported one of two loaded and suggested checking access.
- Returning to image matching at 176 px kept the partial ID and restored the exact scroll offset. The built-in shop opened from review with 218 objects including the screen. **Back** returned to review without applying.
- Opened the [bundled artwork example](../samples/layouts/Quest%20badges.figro.zip) with the Studio file picker. The [preview](images/studio-preview.png) survived a resize down to 100 px and back to 818 px. The example uses the three original PNGs and thumbnails from the sample in Figma with a separate layout built from the public quest design. It contains no linked Roblox IDs.

### Windows setup on 28 December 2026

Tested the extracted Windows x64 package of 2.1.0-rc.6 with the supplied runtime. A temporary profile covered cancel, first installation, upgrade, restore in both directions, removal and recovery. Separate filesystem tests exercised changed inputs, a damaged backup, duplicate FigRo copies and redirected directories.

With Studio closed, the launcher recognized an existing unversioned importer and saved its exact bytes outside the Plugins folder. Opened a local copy of the packaged Item shop. The **Plugins → FigRo** toolbar button launched 2.1.0-rc.6. Reviewing the original shop offered zero changes and **Preview** displayed the incoming design. The importer SHA-256 was `2a411ac7fb3fbc7db338a203106e06ae6eb23761e1e1547e7a9f50c48280b93e`. **R** restored the previous importer on disk with its original hash. The launcher now omits instructions for the latest preview when restoring an older build.

### Paired review status on 28 December 2026

Ran the bundled 2.1.0-rc.7 Connect service on loopback with Figma desktop and a blank local Studio place. The importer SHA-256 was `eff00dd903f0e4fb6c62c975f67517aefb803a42039abcfa59c6b1f77e222ec2`. Figma reported a sync warning. The canvas and saved place were tested locally.

1. With the Studio guide open, sending the new sample shop showed **Waiting for Studio**. Returning home showed **In review** with 218 objects. Previewing and leaving the review changed the Figma result to **Review closed**. StarterGui remained empty.
2. Sent the same frame again and chose **Create**. Figma reported **Applied in Studio**. Renamed Buy to SelectTonic in Studio and attached a test script, an attribute and an object reference.
3. Changed the original sample through the Figma revision exercise. The next transfer waited while the first result was open. **Import another screen** received a four-change review. Skipped the caption, previewed the incoming design and applied the other three changes. Figma reported **Selected changes applied**.
4. The next transfer offered only the caption. Skipping all produced **Changes skipped**. Applying it on the following pass produced **Applied in Studio**. An identical transfer reported **No changes needed**. Disconnecting with one more layout waiting produced **Pairing ended**.
5. Saved the place locally. The [updated shop](images/studio-updated.jpg) had one screen, the original renamed button, the reference, the script and the custom attribute. In Play, [clicking the button](images/studio-selected.jpg) displayed “Selected for 325”. Stopped Play and Connect. No uploads or purchases were made.

Automated checks also cover legacy sends, temporary connection loss, out-of-order acknowledgements, cross-session isolation, expiration, stopping status checks, rejection of arbitrary status values and a failure to record collection. The host test runs locally against a simulated shared store.

### Layer overrides and recovery on 28 December 2026

Tested the development plugins in Figma desktop and Studio using the original pinned shop and isolated local place copies. The 2.1.0-rc.8 importer SHA-256 was `98f9bad68eb148f8cf394188633abb1c0ad5eb2508d16e0c72ff94a258322521`. The previously installed importer was restored byte for byte on disk. No Roblox uploads or publishing took place.

1. In Figma, renamed the middle Buy layer to Buy #2. Changed the Studio name to Checkout #2 and the class to TextBox. The downloaded JSON kept the full 760 × 456 Item shop. Reset cleared both overrides and kept the original child ID and Figma name. This exposed an incorrect Auto label in RC7. In RC8 the menu correctly predicted Frame under both TextButton and TextBox, and selecting Auto produced Frame.
2. In the place with a wired SelectTonic button, opening the saved TextBox layout produced [a class mismatch](images/studio-class.png). Both paths and the required TextButton class were visible at 388 and 176 px. **Select in Explorer** selected exactly the original button. The script, object reference, custom attribute, price of 325 and all 220 objects stayed intact.
3. Restored the original Buy name and explicit TextButton class in Figma. The RC8 export produced [one kept Studio name](images/studio-kept.png) and zero changes. **Done** reported **Up to date**. Opening that same export against the unrelated packaged shop stopped at **Screen name in use**. Selection located the existing ScreenGui. Its 218 objects and price of 400 were unchanged.
4. An earlier Daily quests file saved without explicit lighting triggered a Compatibility migration dialog on its second open. New example files specify Voxel with Soft lighting in the generator only. Opened, saved and reopened copies of Daily quests from the Windows ZIP and Item shop from the lightweight build. Both retained brightness 1, reopened without the prompt and matched their built-in layouts with zero proposed changes.

The compiled dock tests cover duplicate screens and layers, a layer moving during review, an object disappearing before selection, a stale pasted layout and conflicts between new and kept names. Both offline guides switch between the blocked and corrected screenshots at 320, 375, 780 and 1250 px.

### Level up and style updates on 28 December 2026

Used the development plugin in Figma desktop, the native Studio file picker and an isolated local place. The RC9 importer used for this live run had SHA-256 `9d36e45e3f6e4d4079cd19a423ccdb7ea888f99dc533f86e7f93a3c0986fd5ff`. Figma displayed a sync warning. These tests cover the local canvas. The original installed Studio importer was restored on disk and its hash was verified.

1. Created [Level up](images/figma-level.png) from Help. The editable export had 33 design layers. The first Studio import created 72 objects. Verified [the gradient design](images/studio-level.jpg) with editable text, a rounded medal, a stroke inside the button and alternating corner radii of 30 and 10 design pixels.
2. Renamed the button to ClaimTrail in Studio. Attached a test script, a custom attribute and five references to the button and its styling. Changed one corner and shifted the border gradient in Studio. Ran the Figma sample revision and exported the same frame. The second file preserved all 33 layer identities and their order.
3. The review proposed four ordinary changes, two conflicts and one kept name. Applied the four, then accepted the two remaining Figma changes. The [gold screen](images/studio-gold.jpg) had square corners, a disabled border and two disabled gradients. Studio Undo restored the local corner and enabled border. Redo restored the gold state. The script, five references, custom attribute and local gradient shift survived both operations.
4. Saved the local place. In Play, clicking the button changed its label from “Continue” to “Aurora equipped” at each of the [four tested viewports](device-checks.md#level-up-interaction). All five references resolved and every text label reported that it fit. Stopped Play and restored the original desktop simulator preset. The test script and references are absent from the distributed place.

The packaged RC9 importer has SHA-256 `33f24062b7c5b2a14dacbd21d177494608199c8e2327c90d19774c1ed6cb2438`. After the live run, added a warning for hidden border edits, shorter percentage labels and a check for changes to Studio-only gradients during review. Corrected the downloadable sample's duplicate corner definition. The final changes passed the compiled importer and dock tests, including a 176 px resize, a saved decision and a repeat with zero writes. The exact final package still needs a fresh pass through both desktop apps.

The automated style checks also cover translated and angled gradients, transparent stops, the 20-keypoint limit, invalid data, legacy baselines and reactivation. Building the three sample places includes a serialization round trip and a check for scripts. The unchanged Level up place offered six changes from its packaged gold revision.

### RC9 installation and RC10 upgrade on 28 December 2026

Verified both RC9 ZIPs and their internal checksums. The Windows launcher refused an empty profile without a Roblox folder. With a fresh Roblox folder and no importer, installation, removal and restore passed. The Studio tests used a temporary local copy of the packaged place and the exact packaged importer. The previously installed importer was restored and verified on disk.

- RC9 opened Level up with 72 objects. The original file offered no changes. After attaching a script, attribute and five references, renaming Continue, modifying a corner and shifting the stroke gradient, the gold file offered four changes, two conflicts and the kept name. The conflict warning identified the hidden gradient. Undo and Redo restored both designs. The button changed to “Aurora equipped” in Play.
- The shop exercise created 218 objects and changed the price to 325. Daily quests previewed at 49% in the dock and created 49 objects. The ZIP matcher displayed all three badge previews before an ID was entered.
- RC10 reopened that saved RC9 place. The gold file offered zero changes and one kept name. All five references, the custom attribute and the script resolved. Moved the example screens aside in the temporary copy before testing delivery.
- The existing Figma development entry ran RC10 on the local sample canvas. Figma reported a sync warning. Sent Item shop through the bundled loopback service. The panel progressed from waiting through review to applied. StarterGui stayed empty until confirmation. The same 34,284-byte layout pasted through the native clipboard produced no changes. A test script on the renamed button returned 325 in Play on desktop, iPhone 7 and iPad 6th Generation presets. Restored the original desktop preset and stopped Connect.

The RC10 Windows package was also exercised with a fresh local profile. The development outputs matched the packaged files at the time of the walkthrough. Subsequent changes to the panel's pending label and help text are covered by automated checks. A fresh RC9 Figma manifest installation is still outstanding.

### RC10 upload verification

Automated tests cover image verification, authorization failures, lost creation responses, operation polling, a simulated plugin restart, pending and rejected moderation, a mismatched creator, an outdated service and storage failures. The compiled panel shows a pending state and resumes with one creation request after the simulated approval. The test server uses simulated upstream responses. These checks do not establish live authorization, ownership, moderation or asset delivery.

For the private live pass, use [the local OAuth setup](deployment.md#browser-sign-in) with a dedicated test app. Use original artwork and a test place. Keep IDs and screenshots with private account details outside the repository.

1. Cancel browser sign-in, then repeat and accept. Disconnect, reconnect and verify the selected creator before each upload.
2. Export a single badge to the user. Confirm the image type and owner in Creator Dashboard. Re-export unchanged bytes, then change the color. Expect one reused and one new ID. Repeat with the authorized group. Verify its inventory independently.
3. Check pending moderation without resubmitting the PNG. Close and reopen FigRo to test recovery. Test denied access with a restricted test grant. Verify a failed export never reaches Studio. Use fixtures for rejection and rate limits.
4. For approved images, verify Preview and the actual ImageLabel in Edit and Play on desktop, phone and tablet. Record creation, owner match, moderation and rendering as separate results. Disconnect, stop the local service and restore the prior plugins.

### RC11 sign-in checks on 28 December 2026

- In Figma desktop, RC10 opened the private Roblox app and offered the expected personal and group accounts. Waiting past three minutes returned the plugin to sign-in. The browser gave the same generic advice for a stale link and a cancellation.
- Repeated the cancellation in RC11 with the packaged Windows Connect service, a client ID and no client secret. The Figma development entry matched all three packaged Figma files. The real Roblox cancellation returned through localhost. Both the browser and plugin reported cancellation, and Figma offered a fresh sign-in.
- The simulated checks cover expired links, expired approvals, a failed callback write, successful PKCE exchange, late errors after cancellation, switching owners and disconnecting. A browser callback alone cannot establish successful sign-in. Verify the connected owner in Figma before recording a pass.
- Verified both archive checksums and internal manifests. Tested install, removal and reinstall in an isolated Windows profile. The package tests also covered rollback and recovery.

### RC11 live image delivery on 28 December 2026

- Started the Windows Connect service with the private app's client ID and PKCE. Granted personal and group asset access on Roblox. The plugin received the signed-in profile. Converted the original Level up sample's Level badge to one ImageLabel.
- Personal creation returned pending moderation. FigRo withheld the layout. Retrying after approval exported the original asset ID. Another unchanged download reused it. Switching to the authorized group produced a distinct approved ID for the same PNG. Independently checked both IDs and their creator types and IDs against Roblox asset details. Both images were off sale.
- Sent the group version from Figma through the paired importer. Studio Preview loaded the group image on request. StarterGui stayed empty through review. Applying created 61 objects, and Figma reported the completed import. The ImageLabel loaded in Edit and Play on HD 1080, iPhone 7 and iPad 6th Generation presets.
- Switched back to the personal owner and sent again. Studio offered one Image property change and zero additions. The personal preview loaded. Applying preserved an ObjectValue reference to the same ImageLabel. The personal asset loaded in Edit and Play on HD 1080, iPhone 17 Pro and iPad 6th Generation presets.
- With Connect stopped, the already verified badge still exported in the same session. Adding a previously uncached star stopped export before creation. The offline fallback ZIP contained the layout and both PNGs. Restored the star, disconnected the plugin, restored the desktop preset and original importer, and closed the local test place.

This pass used a local place and Studio simulation. It does not establish access from a published experience. Restricted grants, rejected moderation, changed image bytes and rate limits remain simulated. No experience, plugin or service was published.

### RC12 follow-up

The live owner switch exposed a missing personal username and an ambiguous repeat upload prompt. RC12 restores the name and describes reuse and moderation checks. Verification is scoped to the active credentials. A new login or replacement key must recheck a saved image before delivery. Automated coverage includes denial after a key change and rejection after disconnecting and reconnecting to the same owner. The live delivery results above are for RC11.

## Asset access and clean package checks on 29 December 2026

**Live, private place.** The two approved images from the earlier personal and group tests were saved as separate ImageLabels in a new private test place. The place contained no scripts. After closing it and reopening the published copy from Roblox, both expected image references were intact. In the owner's Studio Play session, both labels rendered, both reported `IsLoaded` and both returned `Success` from `ContentProvider:PreloadAsync`. Roblox's asset API reported both approved.

A second account received 524 when joining the private place through Roblox Player. That run stopped before any image requests could be checked. A successful standalone Player session still needs an authorized account. The place remains private.

**Simulated service responses.** The packaged Figma panel ran in an isolated Chromium profile after extracting its manifest, HTML and sandbox from the ZIP to a clean directory. The test used sample PNGs, simulated Figma APIs and a real loopback Connect handler with a simulated Roblox upstream. It covered a signed-out ZIP, denied creation, denied verification after creation, resuming the same ID, pending then rejected moderation, offline recovery and approval after replacing the image. A separate paired test restarted the sandbox with its saved history and verified that no incomplete layout reached the receiver.

This exercise leaves three distinct live checks open. Import the current manifest into a fresh Figma desktop profile, exercise an authorized restricted Roblox credential, and verify an existing rejected asset if one is available. Use the simulated fixture for repeatable rejection coverage. Do not upload policy-violating content to provoke a moderation decision.

### RC14 recovery checks

The packaged panel tests cover an account change after a denied write, a read-only moderation check, direct selection of the rejected layer and a signed-out fallback. The sandbox tests also cover a replaced credential, an edited or removed layer, changed local history, a different document, denied ownership, an expired verification decision and a stale recovery prompt. A manual match requires approved artwork for the selected owner. Resetting one interrupted creation leaves every other history entry intact. The failure cases use simulated Roblox responses.

### RC15 upload review

The two-step confirmation compares the serialized design, settings, PNG fingerprints and history again at approval. Tests change pixels under an existing ID, replace a layer with identical pixels, flip the destination, change keys, adjust the layout, cancel mid-render and replay a used confirmation. The panel test covers pagination, a long name, seven layers using six PNGs, an interrupted response and the switch from direct transfer to a file above the Connect limit. The file-size tests use multibyte names and text. All asset responses in this section are simulated.

### RC16 first use and support

The compiled panel previews all three samples and two revisions without changing the simulated Figma document or calling Connect. Light and dark tests cover the welcome screen at 680 × 480, 800 × 550, 1040 × 684, 1440 × 480 and 1800 × 1200. Browser checks cover keyboard navigation, search, group expansion, focus restoration, the resize handle and visible text contrast on solid backgrounds. These checks exclude artwork and do not establish full accessibility compliance.

The connection check is on demand. Tests cover matching and mismatched versions, missing capabilities, offline and refused requests, a late reply after cancellation and switching sign-in on and off. The simulated service receives an empty health request. Support output is checked for sample account details, service addresses, artwork names and unexpected server strings.

### RC17 offline screen review

The browser checks create and reopen named and anonymous HTML reviews, opt in to names, cancel, refresh the frame during confirmation and save again. The sample review shipped in both archives uses the same renderer and a 1440 × 864 capture of the bundled Item shop fixture. A separate test compares its markup with the file saved by the compiled panel, excluding image encoding.

The file opens with JavaScript disabled and external network requests blocked. Test widths run from 320 to 1360 px. The test checks the five views, keyboard operation, touch zones, target numbers and one-page Letter and A4 output for the sample. Tests also cover untrusted names, hidden and skipped controls, invalid dimensions, 1,000 controls, clipping, and the full device counts when rows have been limited.

### RC18 interrupted uploads

Sandbox tests hold a ZIP render, pause the first storage write, interrupt a retry delay and stop a seven-image batch with three requests in flight. Four receipts are retained and the next export sends three new images. Tests also cover a reopened session, a changed page, a removed source, a delayed stop intended for a different job and an unresponsive response body. An uncertain creation remains blocked for manual review. The panel test holds a simulated Roblox reply while the user stops an export, then reuses the receipt for pending and approved moderation. The private live checks above cover earlier builds.

### RC19 Studio review

The dock test creates 32 offers and searches by name, property, value, punctuation and reason. A filtered bulk action and an individual skip leave 18 automatic edits selected. Applying them preserves a separately edited caption and a renamed object. A repeat import offers the other 13 changes. A second test matches text whose RichText mode also changed and checks both are shown and deferred together. Search retains the page across Preview, theme and resize. The import summary omits sample identifiers, names and values. These checks use simulated widget events with the compiled importer. Text selection and focus in Studio still need a live pass.

### RC20 installation guide

The Windows, lightweight and hosted instructions are built from the same offline guide. Tests check the available launchers, manual setup state, internal links and four optional checkpoints. They switch between the sample picker, tablet preview and Studio Play at 320, 375, 780 and 1250 px. The sample picker and tablet screenshots come from the compiled panel with a simulated Figma host. Studio captures show earlier live builds. Opening the guide, marking progress and switching screenshots require no script or connection. The hosted check uses a placeholder origin and a test plugin ID.

### RC21 Connect launchers

On Windows, the package tests start each edition through its real Start FigRo.cmd, check a second launch on the occupied port, transfer a layout and hold an HTTP request open during shutdown. The response must complete with the same version before the process exits. Setup and Connect compare the packaged runtime's size before starting it. The Windows test covers a missing service, missing and truncated runtimes, error status propagation, a folder with spaces and punctuation and inherited Node options. The shell fixture runs on Linux in CI. Native macOS launch and platform trust prompts are still separate checks.

### RC22 image results

The compiled dock test opens a five-layer layout, simulates one delayed Roblox image, distinguishes missing IDs, jumps from the second results page to a field, retries, changes theme, resizes across all three dock states and returns to the existing review with a skipped edit. It verifies a 20-digit direct ID, plain text for a layer name containing markup and a separate result for two layers sharing a PNG. The preview timing tests cover delayed loads, timeout and cancellation. These checks simulate image readiness. The live private-place check above used the two earlier approved images.

## Before public release

Use private development files, an isolated Studio test place and authorized test accounts. Record the exact build and any issues. Keep credentials, pairing codes and design contents out of public test reports.

- [ ] Install the Figma manifest through Figma desktop. Run on a preselected frame, a blank page and a nested component. Select a child named Buy #2, change class and reset it. Check that its original name and the root remain correct.
- [ ] Confirm the shop and quests samples create native, editable Figma layers. Check text and spacing with Inter available and with a design that uses mixed fonts. Review gradients, image bounds, masks, scrolling and layout on phone and desktop aspect ratios.
- [ ] Open the actual Studio toolbar and dock, resize, close and reopen the widget. Check both themes, file selection, copy and paste, a long layout, a malformed layout and manual decal matching.
- [ ] Open each generated sample place in Studio. Reimport the equivalent JSON and expect zero proposed changes. Apply the second shop layout and expect a new caption, price, button color and category color. Repeat it and expect no writes.
- [ ] Attach a local script, rename a button and edit the caption in Studio. Review and update. Confirm the script, linked button, local name and caption survive. Check Undo, Redo, save, reopen and repeat.
- [ ] In separate copies, redraw Buy with the same name, then try moving a button in Figma after deleting it in Studio. Both reviews should stop before any writes. Restore the original layer and parent, export again and verify the local deletion stays in effect.
- [ ] Test pairing with the real plugins and Connect, including denying HTTP permission, closing the dock, expiring a code and disconnecting. A received design must always wait for review. Check direct transfer across two machines when using hosted mode.
- [ ] With explicit approval for test uploads, check sign-in acceptance, cancellation, expiry, an authorized user, an authorized group, a denied group, moderation and an image that changes under the same layer name. Verify the actual owner in Roblox.
- [ ] Check production hosting configuration, support contact, terms, log redaction, privacy notice, backups, rate limits, secret rotation and retirement of older routes. Verify the real plugin ID, domain and callback before submitting to the stores.
