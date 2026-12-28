# Updating a screen in FigRo 2

Start with a copy of your place. Use both plugins from the same build. Stop Play mode before importing.

## First import

1. Select the frame in Figma. FigRo pins that screen while you inspect layers. To switch, select another frame and choose **Use … as screen**.
2. Choose **Export**. Copy a layout, open a layout file, send through a paired session or download a ZIP. For a ZIP, upload its images first, then use **More import tools → Match selected decals** in Studio. Preserve the filename prefixes.
3. In Studio, check the target in **StarterGui** and the proposed objects. Choose **Create**. Save your place.

The source is the Figma document ID and root layer ID. Each generated object has a stable FigRoId and a baseline called FigRoBase. Keep these attributes. The importer builds UI and never imports executable code from the design.

## Second import

Edit the original frame, export again and review **Changes** and **Kept**. Choose **Update**. The importer recomputes its plan just before applying it. If the review changed, check the new list before confirming. Studio Undo covers the import as one recording.

| Situation | Result |
| --- | --- |
| Figma changes a property untouched in Studio | The existing instance receives the new value. |
| A developer changes the same property in Studio | The Studio value stays. The property appears under Kept. |
| A designer changes an existing layer name | The linked instance retains its Studio name so code can keep finding it. Set a Studio name before first import. |
| A new layer has a unique ID | FigRo adds the branch unless its name conflicts with a local child, a sibling kept after removal from Figma, or a sibling whose Studio name differs from the design. |
| A layer disappears from Figma | Its Studio object stays for manual review. |
| A developer deletes a linked object in Studio | Its prior parent remembers the deletion. Reimport keeps it removed. Moving the deleted layer to another parent in Figma blocks the update. |
| A class or parent changes, metadata is damaged, or a source ID is duplicated | The import stops. Review the conflicting objects first. |
| A developer adds a script, tag or custom attribute | It stays attached to the existing instance. |
| You import an unchanged layout again | No new objects or recording are needed. |

Select imported objects in Explorer, then use **More import tools → Protect or unlock selection** to protect their own imported properties. A selection containing any unprotected object becomes protected. Select only protected objects to unlock them. Children have independent protection. The attribute is FigRoLocked.

### Resolving a conflicting revision

If you delete and redraw **Buy** in Figma, the replacement gets a new ID. FigRo stops before adding a second **Buy** beside the original. To keep its scripts connected, restore the original Figma layer and edit it in place. If you want both buttons, assign the new layer a different Studio name in Figma and export again.

If a layer was deleted in Studio and moved in Figma, return it to its original Figma parent to keep the Studio deletion. To intentionally create a separate control elsewhere, duplicate the layer in Figma and remove the moved original. The copy gets a new ID.

## Copies and older screens

A duplicated Figma file may carry over its original document ID. In the duplicate, choose **Settings → Storage & document links → Start new document links** only when the entire file should create independent screens. This changes matching for every frame in that file. A new screen still needs a unique name in StarterGui.

For older screens without source IDs or history, rename or archive the original first and transfer local logic deliberately. FigRo cannot infer links from names. If multiple copies of a linked ScreenGui exist, keep one in StarterGui and move the others to a safe backup. Avoid adding or deleting FigRo metadata by hand.

## Example

In Studio, start with the built-in Item shop. Under Speed tonic, rename Buy to PurchaseTonic and attach a LocalScript. Change Caption in Studio. Open Item shop · second import and review the plan. The price should go from 400 to 325, the button color should change, and the edited caption, script and name should remain. Repeat the import to confirm that it is up to date.

The built-in samples and the supplied example JSON files share IDs. A new sample created in Figma has its own IDs. Use a separate place or rename the earlier screen when switching sources.
