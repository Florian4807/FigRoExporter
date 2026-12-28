-- Run from the repository root with Lune 0.11.2. Use the exact builder and
-- merge code shipped in the single-file plugin, without the Studio toolbar.
local fs = require("@lune/fs")
local luau = require("@lune/luau")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")
local source = fs.readFile("roblox-plugin/FigRoImporter.lua")
local start = assert(source:find("local allowedClasses =", 1, true))
local stop = assert(source:find("-- End import engine", start, true))
local starter = roblox.Instance.new("StarterGui")
local history = { count = 0 }
function history:TryBeginRecording()
    return if self.busy then nil else "test"
end
function history:FinishRecording(_, op)
    self.last = op
    self.count += 1
end
local pool = {}
local env = table.clone(roblox)
env.StarterGui = starter
env.MAX_NODES = 5000
env.ChangeHistoryService = history
env.pool = pool
env.HttpService = {
    JSONEncode = function(_, data)
        return serde.encode("json", data)
    end,
    JSONDecode = function(_, data)
        return serde.decode("json", data)
    end,
}
local plan, apply = luau.load(
    "local positionMode\n" .. source:sub(start, stop - 1) .. "\nreturn planImport, applyImport",
    { environment = env, injectGlobals = true }
)()
local function layer(id, name, tags)
    return { id = id, name = name, type = "FRAME", tags = tags, width = 300, height = 70, children = {} }
end
local root = layer("1:1", "Shop")
root.width, root.height = 1280, 720
local buy = layer("1:2", "Buy", { "button" })
buy.type, buy.characters, buy.cornerRadius = "TEXT", "Buy now", 12
local image = layer("1:3", "Icon", { "button", "image" })
image.isImage, image.assetId = true, "rbxassetid://999"
root.children = {
    buy,
    image,
    layer("1:4", "Search", { "textbox" }),
    layer("1:5", "Scene", { "vpf" }),
    layer("1:6", "Panel", { "canvas" }),
}
local data = { documentId = "doc-A", root = root }
local function blocked(pattern)
    local ok, msg = pcall(plan, data)
    assert(not ok and string.find(tostring(msg), pattern, 1, true), tostring(msg))
    assert(#starter:GetChildren() == 1)
end
local first = plan(data)
assert(#starter:GetChildren() == 0)
apply(first)
assert(history.last == roblox.Enum.FinishRecordingOperation.Commit)
local screen = starter.Shop
local frame = screen.Shop
assert(frame.Panel:IsA("CanvasGroup") and frame.Scene:IsA("ViewportFrame") and frame.Search:IsA("TextBox"))
assert(frame.Icon:IsA("ImageButton") and frame.Buy:IsA("TextButton"))
local btn = frame.Buy
local scriptObj = roblox.Instance.new("LocalScript")
scriptObj.Parent = btn
btn:SetAttribute("MyKey", "local")
btn:AddTag("Clickable")
btn.Name = "BuyButton"
btn.Position = roblox.UDim2.fromOffset(5, 6)
local originalPosition = btn.Position
buy.x, buy.name, buy.characters, buy.cornerRadius = 50, "PurchaseCTA", "New text", 18
image.assetId = "rbxassetid://111"
local new = layer("1:7", "New")
new.children = { layer("1:8", "Inside") }
table.insert(root.children, new)
local second = plan(data)
assert(btn.Text == "Buy now" and not frame:FindFirstChild("New"))
print("Preview, classes and initial import passed")
apply(second)
assert(#starter:GetChildren() == 1 and starter.Shop == screen and frame.BuyButton == btn)
assert(btn.Position == originalPosition and btn.Text == "New text")
assert(btn:HasTag("Clickable") and btn:GetAttribute("MyKey") == "local" and scriptObj.Parent == btn)
assert(frame.Icon.Image == "rbxassetid://111")
assert(frame.New.Inside and #frame.New:GetChildren() == 1)
assert(#btn:GetChildren() == 2 and math.abs(btn.UICorner.CornerRadius.Scale - 18 / 70) < 0.00001)
local noChange = plan(data)
assert(#noChange.changes == 0)
apply(noChange)
assert(history.count == 2)
print("In-place update, local overrides, new subtree and unchanged repeat passed")

-- A redrawn layer has a new ID, even when the designer reused the old name.
local replacement = layer("1:9", btn.Name, { "button" })
root.children[1] = replacement
blocked("Kept Studio object")
assert(frame.BuyButton == btn and scriptObj.Parent == btn and history.count == 2)
replacement.name = "NewBuy"
assert(plan(data).added == 1)
root.children[1] = buy
replacement.name = btn.Name
table.insert(root.children, replacement)
blocked("Kept Studio object")
replacement.name = "Inside"
local localChild = roblox.Instance.new("Folder")
localChild.Name, localChild.Parent = "Inside", frame
blocked("Local child already named")
localChild:Destroy()
-- Repeated design names are still valid, and other parents have their own scope.
replacement.name = "Icon"
assert(plan(data).added == 1)
table.remove(root.children)
assert(#plan(data).changes == 0)
print("Redrawn controls and protected names cannot shadow existing Studio children")
table.remove(root.children, 1)
local removed = plan(data)
assert(#removed.notes > 0)
apply(removed)
assert(scriptObj.Parent == btn and btn.Parent == frame)
table.insert(root.children, 1, buy)
apply(plan(data)) -- Restore the original layout order as well.
image.assetId = ""
blocked("Missing image")
image.assetId = "000"
blocked("Load the ZIP decal")
pool["000"] = "rbxassetid://111"
assert(#plan(data).changes == 0)
image.assetId = "rbxassetid://111"
local copy = btn:Clone()
copy.Parent = frame
blocked("Duplicate FigRo")
copy:Destroy()
table.insert(root.children, buy)
blocked("Duplicate FigRo")
table.remove(root.children)
buy.tags = {}
blocked("changed type")
buy.tags = { "button" }
btn.Parent = frame.New
blocked("moved")
btn.Parent = frame
data.documentId = "other"
blocked("already has this name")
data.documentId = nil
blocked("Missing document ID")
data.documentId = "doc-A"
local duplicate = screen:Clone()
duplicate.Parent = starter
local ok = pcall(plan, data)
assert(not ok)
duplicate:Destroy()
print("Removals, failed images, ZIP placeholders, duplicate IDs, collisions and structural conflicts passed")
history.busy = true
buy.characters = "changed"
assert(not pcall(apply, plan(data)))
assert(btn.Text == "New text")
history.busy = false
btn:SetAttribute("FigRoLocked", true)
assert(#plan(data).changes == 0)
btn:SetAttribute("FigRoLocked", nil)
local broken = plan(data)
broken.changes = { { obj = btn, field = "Position", value = "invalid" } }
assert(not pcall(apply, broken))
assert(history.last == roblox.Enum.FinishRecordingOperation.Cancel)
print("Busy history, locked button and cancellation passed")

-- Saving and reopening a model should not turn untouched values into conflicts.
buy.characters = "New text"
local bytes = roblox.serializeModel({ screen })
local restored = roblox.deserializeModel(bytes)[1]
screen.Parent = nil
restored.Parent = starter
assert(#plan(data).changes == 0)
buy.characters = "Fresh after reload"
apply(plan(data))
assert(restored.Shop.BuyButton.Text == "Fresh after reload")
assert(restored.Shop.BuyButton:FindFirstChildWhichIsA("LocalScript"))
restored.Shop.New:Destroy()
local withoutNew = plan(data)
assert(#withoutNew.changes == 0)
local removedNew = false
for _, note in ipairs(withoutNew.notes) do
    if note.reason == "Removed in Studio" and note.path == "Shop / New" then
        removedNew = true
    end
end
assert(removedNew)
table.remove(root.children)
table.insert(buy.children, new)
blocked("removed in Studio")
table.remove(buy.children)
local wrap = layer("1:10", "Wrapper")
wrap.children = { new }
table.insert(root.children, wrap)
blocked("removed in Studio")
assert(not restored.Shop:FindFirstChild("Wrapper"))
root.children[#root.children] = new
assert(#plan(data).changes == 0)
print("Serialized model reload and local subtree removal passed")

-- A deferred field must not move its baseline even when another edit to
-- the same instance is committed in the same recording.
local liveButton = restored.Shop.BuyButton
local originalBaseline = serde.decode("json", liveButton:GetAttribute("FigRoBase"))
buy.characters, buy.fontSize = "Later", 22
local offer = plan(data)
local skip = {}
for _, row in ipairs(offer.updates) do
    skip[row.key] = true
end
local count = history.count
local deferred = plan(data, skip)
assert(deferred.skipped == 2 and #deferred.changes == 0 and deferred.edited == 0)
apply(deferred)
assert(history.count == count)
for _, row in ipairs(offer.updates) do
    if row.field == "TextSize" then
        skip[row.key] = nil
    end
end
local partial = plan(data, skip)
assert(partial.edited == 1 and partial.skipped == 1)
apply(partial)
assert(history.count == count + 1 and liveButton.TextSize == 22 and liveButton.Text == "Fresh after reload")
local after = serde.decode("json", liveButton:GetAttribute("FigRoBase"))
assert(after.Text == originalBaseline.Text and after.TextSize ~= originalBaseline.TextSize)
local again = plan(data)
assert(again.edited == 1 and again.updates[1].field == "Text")
assert(again.updates[1].before == "Fresh after reload" and again.updates[1].after == "Later")
apply(again)
assert(liveButton.Text == "Later" and #plan(data).changes == 0)
print("Partial imports preserve deferred history and skipping everything creates no recording")

buy.richText = "<b>Today</b>"
local formatted = plan(data)
assert(formatted.edited == 2 and formatted.updates[1].key == formatted.updates[2].key)
assert(#plan(data, { [formatted.updates[1].key] = true }).changes == 0)
liveButton.Text = "Local plain text"
assert(#plan(data).changes == 0 and not liveButton.RichText)
liveButton.Text = "Later"
apply(plan(data))
assert(liveButton.RichText and liveButton.Text == buy.richText)
print("Text and markup mode stay together across local edits, deferral and approval")

-- Use an independent screen for the decision lifecycle. No decision or
-- skip flags carried in the layout may replace a Studio value.
local title = layer("2:2", "Title")
title.type, title.characters = "TEXT", "Original"
local sale = layer("2:1", "Sale")
sale.children = { title }
local revision = { documentId = "example", root = sale }
apply(plan(revision))
local label = starter.Sale.Sale.Title
local ref = roblox.Instance.new("ObjectValue")
ref.Value, ref.Parent = label, starter.Sale
label.Name = "StudioTitle"
label.Text = "Custom"
assert(#plan(revision).conflicts == 0, "A local-only edit must stay read-only")
title.richText = "<b>Sale</b>"
local original = label:GetAttribute("FigRoBase")
local conflictPlan = plan(revision)
assert(#conflictPlan.conflicts == 1 and conflictPlan.deferred == 1)
local pair = conflictPlan.conflicts[1]
assert(#pair.values == 2 and pair.values[1].field == "Text" and pair.values[2].field == "RichText")
assert(#conflictPlan.notes == 1 and conflictPlan.notes[1].reason == "Studio name")
local useFigma = { [pair.key] = "figma", [conflictPlan.notes[1].key] = "figma" }
local keepStudio = { [pair.key] = "studio" }
revision.decisions = useFigma
local last = history.count
apply(plan(revision))
apply(plan(revision, {}, { [pair.key] = true }))
assert(history.count == last and label:GetAttribute("FigRoBase") == original)
assert(label.Text == "Custom" and not label.RichText)
local overwrite = plan(revision, nil, useFigma)
assert(overwrite.edited == 2 and overwrite.replaced == 1 and #overwrite.notes == 1)
local choice = plan(revision, nil, keepStudio)
assert(choice.edited == 0 and choice.remembered == 1 and #choice.changes == 1)
apply(choice)
assert(history.count == last + 1 and label.Text == "Custom" and not label.RichText)
assert(#plan(revision).conflicts == 0 and #plan(revision).changes == 0)
local previous = starter.Sale
local reopened = roblox.deserializeModel(roblox.serializeModel({ previous }))[1]
previous.Parent = nil
reopened.Parent = starter
label = reopened.Sale.StudioTitle
assert(reopened.ObjectValue.Value == label)
assert(#plan(revision).conflicts == 0 and #plan(revision).changes == 0)
title.richText = "<b>New sale</b>"
local offered = plan(revision)
assert(#offered.conflicts == 1 and offered.conflicts[1].key == pair.key)
assert(#offered.changes == 0 and label.Text == "Custom" and not label.RichText)
apply(plan(revision, nil, useFigma))
assert(label.Text == title.richText and label.RichText and label.Name == "StudioTitle")
assert(reopened.ObjectValue.Value == label and #plan(revision).changes == 0 and #plan(revision).conflicts == 0)
title.richText = "<i>Sale is live</i>"
local resumed = plan(revision)
assert(#resumed.conflicts == 0 and resumed.edited == 1)
apply(resumed)
assert(label.Text == title.richText)
print("Saved text decisions survive reload, later edits reopen conflicts, and accepting resumes normal updates")
