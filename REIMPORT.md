# Updating a screen in FigRo 2

Start with a copy of your place. Use both plugins from the same build. Stop Play mode before importing.

## First import

1. Select the frame in Figma. FigRo pins that screen while you inspect layers. To switch, select another frame and choose **Use … as screen**.
2. Choose **Export**. Copy a layout, open a layout file, send through a paired session or download a ZIP. Use **Choose layout or ZIP** in Studio for either file type.
3. In Studio, check the target in **StarterGui** and the proposed objects. Choose **Create**. Save your place.

The source is the Figma document ID and root layer ID. Each generated object has a stable FigRoId and a baseline called FigRoBase. Keep these attributes. The importer builds UI and never imports executable code from the design.

## Updating selected layers

Import the whole screen once. Keep the same frame pinned and select one or more existing layers in Figma. Choose **Export → Selection only** and check the selected name or count. The same option works with clipboard, paired transfer, JSON and ZIP. Closing the dialog resets the next export to **Whole screen**.

Use the same sizing mode as the original import. Only the selected branches and the path needed to locate them are sent. The preview isolates these branches, so the live screen can look different around them. Review changes, conflicts and new descendants in Studio as usual. Missing siblings outside the selection stay untouched.

New selected roots, a missing target, a changed parent or a mismatched screen size require a full review. To add a new child, select its existing parent. A selection cannot create a new screen. Both plugins and Connect must support selection updates.

## Previewing a layout

Choose **Preview** from image matching or review. The dock shows a separate, read-only copy of the incoming design at the original frame size. Use **100%** to scroll around it or **Fit** to see the whole frame. Local changes, skipped edits and protected properties appear in the review. **Back** keeps your choices and image IDs.

ZIP previews use small thumbnails when available. A tinted area marks a missing thumbnail. **Load Roblox images** requests linked assets, including any IDs you entered. On a narrow dock, the button reads **Load images**. The counter tracks linked image layers that loaded in Studio. **Local only** returns to the thumbnail view.

Choose **Image list** (**List** in a narrow dock) for a snapshot of individual layers. If two layers use the same PNG, each has a result. The list puts unresolved requests first, followed by layers without a valid ID, then loaded layers. A ZIP thumbnail never counts as a loaded Roblox image.

- **Unconfirmed** means the snapshot was taken while loading. Choose **Check again** and wait for the count to settle.
- **Not loaded** means the preview timed out. Check the ID, permission to use the image and the connection. The preview cannot diagnose a moderation or permission decision.
- **Needs ID** means the layer has no usable ID. **Edit ID** opens the matching field, even on another page. For IDs supplied directly by Figma, update the original layer there.
- **Loaded** means this layer loaded in the Studio preview. Check the actual experience and account in Play and Roblox Player before release.

Back returns to the original list or review. Editing a match can change the proposed import. Review the new total before applying.

## Responsive layouts

**Scale** uses the space left after padding for child sizes and gaps. It preserves the measured size of auto-layout frames as the screen resizes. Equal cells in a regular Figma grid or a wrapped list can use a Studio grid with distinct horizontal and vertical gaps. **Pixels** keeps those measurements in design pixels. A fixed screen can extend past the edges of a smaller device.

If a list contains a floating control, or a grid has uneven sizes or custom placement, check the warning in Figma. FigRo can keep those layers at their design positions. Moving one of them later in Studio will not cause the others to flow around it.

In Scale, the scroll area uses the visible children's bounds at export, including trailing auto-layout padding. If a game adds new children after import, its code should also update the canvas. A new screen whose root scrolls has a fitted **FigRoViewport** around that root. Older screens keep their original hierarchy. Check those older scrolling roots on screens with a different aspect ratio.

When a parent changes size, padding or scrolling area, review the full screen before updating a single child. If a different layout already controls the parent, Studio stops the update. Restore the original Figma layout or inspect the old Studio layout and move it outside the screen before applying the change. FigRo keeps local layouts intact.

## Import history

**History** lists up to 12 recent import results, including selection updates. Open **View details** to see the result, select the linked screen or review the original input again. The saved input includes skipped changes and matched ZIP image IDs. Your decisions are made again against the current place. Review the destination and changes before applying. To reverse the last operation exactly, use Studio Undo.

History keeps review copies up to 256 KB each within a 1 MB total. Older or larger entries may show a summary only. Keep your original Figma file and exported packages. History does not store the image files.

By default the list lasts for this Studio session. **Save history on device** stores recent and future inputs, including design text, in your local Studio plugin settings. **Stop saving history** removes the saved copy. **Clear history** removes the entries, leaving your storage preference unchanged. Neither action changes your place. If saving pauses because another window changed the list, close the other window before reloading the saved list. Reloading replaces this window's session list.

## Edit in Studio

Select one or more GUI objects in Explorer, then open **Edit**. These tools work on imported and hand-built UI. Each action is one Studio Undo step. Edits to linked layers stay local and follow the same review rules as changes made in Properties.

- **Move** nudges by 1, 4, 8 or 16 logical pixels. Set X or Y to position the top-left corner relative to the parent's inner edge. A group moves together. Leave a coordinate blank to keep it.
- **Align** snaps to each parent or the edges and center of the selection. With three or more siblings, use equal gaps to distribute the controls. **Anchor** accepts a point in the nine-position grid or X and Y between 0 and 1. Position compensates for the new anchor using the current size.
- **Size** changes width or height around the current anchor. Turn on proportional resizing and enter one dimension to keep the ratio. **Convert units** uses the current inner parent size. Offsets round to whole pixels. Parent scaling can magnify rounding. Check the result at other screen sizes.

FigRo checks the entire selection before writing. Choose up to 150 separate controls. Move a group or distribute gaps among siblings with the same parent. Protected layers and layout-managed children stop the action. Automatic size, constraints or rotated parents can prevent precise edits. Use **Refresh** after changing properties in Studio.

## Change a Studio class

Select one control, choose **Edit → Change class**, pick a target and review the change.

- **Copy** creates a hidden sibling. Supported visual descendants and modifiers are rebuilt. Scripts, tags, attributes, links and object references stay on the original. Review skipped content. Turn on **Visible** in Properties when ready.
- **Replace** creates a new instance. It retains the name, compatible properties, tags, attributes and the existing children, including linked modifiers. It cannot preserve the identity of the original object. The review checks for scripts under the object, unsupported content, protected layers, incompatible properties, common object and GUI navigation references and large reference scans. Use Copy if it cannot finish.

Outside scripts, runtime connections and references beyond those checks can still depend on the old instance or class. Test the result in Play. If you replace a linked layer, match its class on the original Figma layer before reimporting. Undo reverses the conversion in Studio.

## Check layout and text

During import, Studio counts potential layout problems in a separate copy of the design. Click **Check layout and text** or the warning count to measure text as well. The check uses the original design dimensions, before review choices or local edits. For a selection update, it can only check the included branches.

After applying, choose **Check imported screen**, or select a screen or control in Explorer and choose **Check → Check selection**. **Issues** puts overflow first. **Text** lists measured layers, including ones that fit. **Layout** shows clipped objects, bounds outside a scrolling canvas, small controls and overlapping sibling controls. **Select in Explorer** selects the original object. **Recheck** runs against the same roots. **Check selection** starts with the current selection.

- Choose **Text fit** in Figma to control wrapping, scaling and truncation. Studio reviews the three properties as one change because turning wrapping off can also disable scaling. Explicit line spacing is approximated from the Figma font size.
- **Scale to fit** can make a long caption difficult to read. The scan checks whether text can fit at 12 px. **Wrap lines**, **Single line** and **End with …** use the design font size within Studio's supported range. Add space, adjust the wording or change the fitting mode in Figma.
- A cropped decoration, an intentional ellipsis or overlapping controls may be deliberate. The 12 px text and 44 px touch guides are estimates. Use Studio device emulation and Play to verify the result.
- Each scan covers up to 5,000 visible controls with up to 500 text measurements and 30,000 sibling comparisons. It skips hidden branches and avoids axis-aligned bounds checks on rotated controls. For an unavailable measurement or a partial scan, select a smaller subtree or wait for fonts to load.

## Matching images

Open the original `.figro.zip` in FigRo for Studio. The importer reads it in memory and leaves the files on disk untouched. Each distinct PNG needs a Roblox image ID. A single match can serve multiple layers. Preview thumbnails come from the Figma export. They cannot confirm whether Roblox will display the asset.

- Paste an image ID such as `1234` or a version such as `rbxassetid://1234&version=3`. The prefix is optional in the ID field. FigRo keeps the version when saving the match. Changing just the version shows an Image change in review. Choose **Find missing** to focus the next empty or invalid field.
- To pin an existing image before export, enter its reference under **Existing image ID** in Figma. This skips uploading. Check access to that version in the destination experience. The separate recovery prompt for an interrupted upload requires the numeric asset ID so Connect can verify the upload with Roblox.
- For new artwork, extract the PNGs and upload them to the intended owner through Roblox. Keep the filename prefixes. Select the corresponding decals, textures, image controls or their folder in Explorer and choose **Match selection**. This fills blank shared fields only. Clear an existing ID first if you want to replace it.
- While matching, inserting images with the original filename prefixes can offer **Use … exact matches**. Conflicting IDs stay unresolved. A filename match does not verify image contents or access.
- Choose **Review … uses** to see which layers share a PNG. A layer with a blank field uses the shared ID. A layer with its own ID keeps it until you clear the field or choose **Use shared ID for all**. You can set every layer separately and leave the shared field blank.
- In Figma, **Images** can filter the current screen by name, ID or status. Choose **Shared links**, select a layer and expand **Shared by … layers** to see the affected layers before replacing a link. This changes only layers with the exact same manually linked ID and version, across the entire pinned screen. Editing **Existing image ID** alone changes one layer.
- Choose **Review layout**. The **Images** button takes you back to the matches. If you change a match after reviewing, check the new review again. Your place changes only when you confirm.
- The imported screen remembers the PNG fingerprint and the last accepted design ID. Later imports of that same frame reuse the match, even after you reopen Studio. A different PNG needs its own match. Skipping the change retains the original association. You can review local image edits under **Kept** or **Conflicts**.

Studio accepts original uncompressed FigRo packages up to 64 MiB and layouts up to 16 MiB. For larger or repacked archives, extract the ZIP yourself and open the included `.figro.json`. Older packages and extracted JSON work without thumbnails. The exporter prepares previews for up to 128 unique PNGs as time permits. Numbered tiles appear where previews are unavailable.

## Second import

Edit the original frame and export it again. Check the destination, then review the lists.

- **New** lists objects to add. New branches are added as a unit. Go back and edit your Figma export if you do not want them.
- **Changes** shows the current Studio value and the proposed Figma value. In a narrow window the tab reads **Edits**. Choose **Skip** to defer a property, or **Include** to bring it back. **Skip all** and **Select all** cover every page of changes. Text and its rich-text mode stay together.
- **Kept** shows Studio edits, protected properties and removed layers. These entries are read-only.
- **Conflicts** appears when the same property has changed in both places or an incoming change would hide an edited effect. Review the current Studio value and the incoming Figma value together. For text, one choice covers the content and its rich-text mode.

Choose **Find** beside the screen name to search the current list. Enter a layer, property, value or reason and press Enter or click **Find**. Search treats punctuation literally. Text and RichText stay together even if only one row matches. **Skip matches** and **Select matches** cover all matching pages and preserve the other selections. Check the count outside the search. **Back to full review** returns to the original page. Changing sections also closes search. Applying is available only in the full review.

Apply the selected changes. Skipping a property leaves its previous import history intact. It will be offered again if the same change is still applicable next time. **Sync import history** can appear when values already match or older history needs upgrading. This only refreshes the link metadata.

Choose **View import details** in the result. Select and copy the summary before starting another import. It lists counts by property, kept edits and deferred decisions. It omits layer names, source IDs and property values. It describes the import at that time. Undo and later edits do not update it.

FigRo checks the linked objects, values and locks again just before applying. If the place changed, it clears conflict choices, refreshes the review and waits for you to confirm again. Studio Undo covers a completed import and its saved choices in one recording.

### Choose between competing edits

If you changed a caption in Studio and the designer changed the same caption in Figma, you have three options.

- **Leave undecided** to preserve the local caption and review both versions again next time. Click an active choice a second time to clear it. Skipping or selecting all ordinary changes leaves these decisions alone.
- **Keep Studio** to preserve the local caption and acknowledge the incoming version. Choose **Save** or **Apply** to record the choice. Save the place to keep it across sessions. Importing the same design again lists the caption under **Kept**. A new design edit can reopen the conflict.
- **Use Figma** to replace the local caption on apply. It will follow subsequent design changes unless someone edits it locally again.

No bulk action approves replacing Studio edits. Linked names, locked objects, deletions and structural conflicts never offer a replacement button.

| Situation | Result |
| --- | --- |
| Figma changes a property untouched in Studio | The existing instance receives the new value if selected. |
| Only a developer changes a property in Studio | The Studio value stays. The property appears under Kept. |
| Both sides change the same unlocked property differently | The Studio value stays unless a reviewer chooses Use Figma and applies it. |
| A designer changes an existing layer name | The linked instance retains its Studio name so code can keep finding it. Set a Studio name before first import. |
| A new layer has a unique ID | FigRo adds the branch unless its name conflicts with a local child, a sibling kept after removal from Figma, or a sibling whose Studio name differs from the design. |
| A layer disappears from Figma | Its Studio object stays for manual review. |
| A linked layer loses a linear gradient, border or corner rounding | Review a change to Enabled or CornerRadius. The modifier stays on the same object. |
| A developer deletes a linked object in Studio | Its prior parent remembers the deletion. Reimport keeps it removed. Moving the deleted layer to another parent in Figma blocks the update. |
| A class or parent changes, metadata is damaged, or a source ID is duplicated | The import stops. Review the conflicting objects first. |
| A developer adds a script, tag or custom attribute | It stays attached to the existing instance. |
| You import an unchanged layout again | No new objects or recording are needed. |

Select imported objects in Explorer, then use **More import tools → Protect or unlock selection** to protect their own imported properties. A selection containing any unprotected object becomes protected. Select only protected objects to unlock them. Children have independent protection. The attribute is FigRoLocked.

### Restyling an existing control

Open the packaged **Level up.rbxl** in Studio and import **Level up v2.figro.json**. On a fresh example, two color changes, two disabled gradients, a disabled border and one corner change turn the blue design gold. The four corners share a single review choice. Import the same revision again to check for zero changes. Reimport **Level up.figro.json** to restore the original style.

Disabling a border also hides its nested gradient. If you edited that gradient or added one yourself, FigRo asks for a decision before hiding it. **Keep Studio** leaves the border on for the current revision. **Use Figma** turns the border off and keeps the gradient attached. Re-enabling the border can make your edit visible again.

To repeat the exercise from Figma, start in a separate place. In FigRo choose **Help → Level up**, export and import the frame, then choose **Try second import → Change sample in Figma** in the export result. Export that same frame again. The packaged example and the Figma-created frame have separate identities.

### Resolving a conflicting revision

If an update stops, **Select in Explorer** finds the affected Studio object or both copies of a duplicated link. Check the Studio and Figma export paths. A path in the export uses the layer's Studio name. You can search for either name in the Figma plugin. Selecting an object leaves your place unchanged.

For a class mismatch, set **Class** on the original Figma layer to the Studio class in the message. For example, a **TextBox** cannot update a linked **TextButton**. **Auto** previews the detected class before you choose it. Export the same frame again. If the change was intentional, **Review conversion** opens the conversion tool with the requested class selected. A hidden copy leaves the mismatch in place. Only use **Replace** after checking the dependencies above.

For a moved layer, undo the move so the linked parents match in both apps. When two Studio objects share a link, move the extra copy outside the imported screen. For duplicate screens, move the extra copies outside StarterGui.

If you delete and redraw **Buy** in Figma, the replacement gets a new ID. FigRo stops before adding a second **Buy** beside the original. To keep its scripts connected, restore the original Figma layer and edit it in place. If you want both buttons, assign the new layer a different Studio name in Figma and export again.

If a layer was deleted in Studio and moved in Figma, return it to its original Figma parent to keep the Studio deletion. To intentionally create a separate control elsewhere, duplicate the layer in Figma and remove the moved original. The copy gets a new ID.

## World displays

A SurfaceGui or BillboardGui is an editable snapshot. The original ScreenGui remains in StarterGui and can still appear on the player's screen. Disable the original ScreenGui in Properties if you only want the world display. Future imports still update the source. To refresh an independent display, review the updated design, preserve any custom work, then make a new copy on a free face or part.

FigRo copies supported visual properties, children and UI modifiers. Scripts, object references, tags, attributes and design links stay behind. A selected control is made visible and fitted to the new design rectangle. The review lists omitted branches. Live cameras, editable image objects and protected layers stop creation.

The design and surface canvas are limited to 4096 px per side. Billboard dimensions are limited to 2048 px per side. Previews are available for up to 600 visual objects. Check against your actual design size if Studio has no measured dimensions. The placement check covers displays mounted directly on the target part or linked from StarterGui. Check for other overlays, runtime scripts and streaming behavior in Play.

## Copies and older screens

A duplicated Figma file may carry over its original document ID. In the duplicate, choose **Settings → Storage & document links → Start new document links** only when the entire file should create independent screens. This changes matching for every frame in that file. A new screen still needs a unique name in StarterGui.

For older screens without source IDs or history, rename or archive the original first and transfer local logic deliberately. FigRo cannot infer links from names. If multiple copies of a linked ScreenGui exist, keep one in StarterGui and move the others to a safe backup. Avoid adding or deleting FigRo metadata by hand.

## Example

In Studio, start with the built-in Item shop. Under Speed tonic, rename Buy to PurchaseTonic and attach a LocalScript. Change Caption in Studio. Choose **Try second import** and select **Keep Studio** for Caption. Under **Changes**, skip the price and apply the two color changes with the saved choice. The edited caption, script and name should remain. Choose **Review again**, apply the price change from 400 to 325 and review once more to verify there are no changes left.

The built-in samples and the supplied example JSON files share IDs. A new sample created in Figma has its own IDs. Use a separate place or rename the earlier screen when switching sources.
