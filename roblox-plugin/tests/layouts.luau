local fs = require("@lune/fs")
local luau = require("@lune/luau")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")
local source = fs.readFile("roblox-plugin/FigRoImporter.lua")
-- Parse the entire distributed plugin as well as running its importer.
assert(luau.load(source))
local start = assert(source:find("local allowedClasses =", 1, true))
local stop = assert(source:find("local function palette", start, true))
local starter = roblox.Instance.new("StarterGui")
local pool, selection = {}, {}
local env = table.clone(roblox)
env.MAX_NODES = 5000
env.pool = pool
env.StarterGui = starter
env.Selection = {
    Get = function()
        return selection
    end,
}
env.HttpService = {
    JSONEncode = function(_, value)
        return serde.encode("json", value)
    end,
    JSONDecode = function(_, value)
        return serde.decode("json", value)
    end,
}
local plan, commit, match, same, snapshot, value, countSelected, confirm, summary, counts = luau.load(
    "local positionMode\n"
        .. source:sub(start, stop - 1)
        .. "\nreturn planImport,commitChanges,matchSelected,sameReview,snapshot,reviewValue,selectedCount,confirmationLabel,importSummary,decisionCounts",
    { environment = env, injectGlobals = true }
)()
local function fixture(name)
    return serde.decode("json", fs.readFile("samples/layouts/" .. name .. ".figro.json"))
end
local first = fixture("Item shop")
local revision = fixture("Item shop v2")
local a = plan(first)
assert(#a.additions == a.added and a.added > 100)
assert(same(a, plan(first)))
local different = fixture("Item shop")
different.root.children[2].characters = "Unreviewed"
assert(not same(a, plan(different)))
commit(a)
local root = starter["Item shop"]["Item shop"]
assert(root.BackgroundTransparency == 0 and root:FindFirstChildWhichIsA("UIGradient"))
assert(root["Gold pack"].Illustration.Star.TextSize == 34)
for _, layer in ipairs(root:GetDescendants()) do
    if layer:IsA("TextLabel") then
        assert(layer.TextSize % 1 == 0 and layer.TextSize >= 1 and layer.TextSize <= 100)
    end
end
assert(root["Gold pack"].Buy:IsA("TextButton") and root["Gold pack"].Buy.Text == "")
local nextPlan = plan(revision)
assert(same(nextPlan, plan(revision)))
local priceLabel = root["Speed tonic"].Buy.Price
local priceRow
for _, row in ipairs(nextPlan.updates) do
    if row.path == "Item shop / Speed tonic / Buy / Price" then
        priceRow = row
    end
end
assert(priceRow and priceRow.field == "Text" and priceRow.before == "400" and priceRow.after == "325")
local custom = plan(revision, { [priceRow.key] = true })
assert(same(nextPlan, custom) and custom.edited == 3 and custom.skipped == 1)
assert(value(roblox.Color3.fromRGB(108, 238, 219)) == "#6CEEDB")
assert(value(roblox.UDim2.new(0.5, 0, 0, 8)) == "50%, 8 px")
assert(value("") == "(empty)" and value(false) == "Off")
assert(value("a\nb"):find("a\\nb", 1, true))
assert(value(root.UIGradient.Color):find("#241F47", 1, true))
assert(countSelected(nextPlan, { [priceRow.key] = true }) == 3)
assert(confirm(custom, 3) == "Apply 3 changes" and confirm(custom, 1) == "Apply 1 change")
assert(confirm(custom, 0) == "Skip this update")
assert(summary(custom) == "3 changes applied  ·  1 skipped")
local copy = priceLabel:Clone()
local parent = priceLabel.Parent
priceLabel.Parent, copy.Parent = nil, parent
assert(not same(nextPlan, plan(revision)), "Swapping an identical-looking object must invalidate approval")
copy:Destroy()
priceLabel.Parent = parent
priceLabel:SetAttribute("FigRoLocked", true)
assert(not same(nextPlan, plan(revision)))
priceLabel:SetAttribute("FigRoLocked", nil)
assert(same(nextPlan, plan(revision)))
root.Caption.Text = "Local caption"
local changed = plan(revision)
assert(not same(nextPlan, changed))
assert(#changed.notes == 0 and #changed.updates == changed.edited and #changed.conflicts == 1)
local conflict = changed.conflicts[1]
assert(conflict.values[1].before == "Local caption" and conflict.values[1].after == "A new drop just landed!")
assert(changed.deferred == 1 and changed.replaced == 0 and changed.remembered == 0)
assert(summary(changed) == "3 changes applied  ·  1 conflict deferred")
local studioChoice = { [conflict.key] = "studio" }
local figmaChoice = { [conflict.key] = "figma" }
local keep, replace, edits = counts(changed, figmaChoice)
assert(keep == 0 and replace == 1 and edits == 1)
assert(same(changed, plan(revision, nil, figmaChoice)))
assert(confirm(changed, 3, 1) == "Apply 3  ·  Save 1 choice")
root.Caption.Text = "Different caption"
assert(not same(changed, plan(revision)), "Kept values can change even if paths and counts stay identical")
root.Caption.Text = "Local caption"
print("Review compares values, locks and linked instances independently of selections")
commit(changed)
local pending = plan(revision)
assert(#pending.changes == 0 and root.Caption.Text == "Local caption")
assert(#pending.conflicts == 1 and confirm(pending, 0, 0) == "Keep for now")
local useDesign = plan(revision, nil, figmaChoice)
assert(useDesign.edited == 1 and useDesign.replaced == 1 and useDesign.deferred == 0)
root.Caption:SetAttribute("FigRoLocked", true)
local protected = plan(revision, nil, figmaChoice)
assert(not same(pending, protected) and #protected.conflicts == 0 and #protected.changes == 0)
assert(#protected.notes == 1 and protected.notes[1].reason == "Protected")
root.Caption:SetAttribute("FigRoLocked", nil)
local saved = plan(revision, nil, studioChoice)
assert(saved.edited == 0 and saved.remembered == 1 and saved.deferred == 0)
assert(confirm(pending, 0, 1) == "Save 1 choice" and summary(saved):find("1 Studio choice saved"))
commit(saved)
local repeatSaved = plan(revision, nil, figmaChoice)
assert(#repeatSaved.changes == 0 and #repeatSaved.conflicts == 0 and root.Caption.Text == "Local caption")
assert(repeatSaved.notes[1].reason == "Local edit")
print("Deferred and saved Studio choices, explicit Figma overrides and lock priority passed")
assert(root["Speed tonic"].Buy.Price.Text == "325")
local quests = fixture("Daily quests")
quests.positionMode = "offset"
commit(plan(quests))
assert(starter["Daily quests"]["Daily quests"].Size.X.Offset == 760)
assert(#starter:GetChildren() == 2)
print("Built-in projects, theme fills, review refresh and pixel sizing passed")

local function invalid(update)
    local data = fixture("Daily quests")
    update(data)
    assert(not pcall(plan, data), "Expected rejection")
    assert(#starter:GetChildren() == 2)
end
invalid(function(d)
    d.root.robloxClass = "Script"
end)
invalid(function(d)
    d.root.id = "x/y"
end)
invalid(function(d)
    d.root.robloxClass = "ImageButton"
end)
invalid(function(d)
    d.root.children[1].width = 0 / 0
end)
invalid(function(d)
    d.root.children[1].children = "bad"
end)
invalid(function(d)
    d.root.children[1].id = d.root.id
end)
invalid(function(d)
    d.root.isImage = true
    d.root.robloxClass = "ImageLabel"
    d.root.assetId = "https://example.com"
end)
invalid(function(d)
    local cursor = d.root
    for i = 1, 102 do
        local child = { id = tostring(i), name = "Frame", children = {}, width = 1, height = 1 }
        cursor.children = { child }
        cursor = child
    end
end)
print(
    "Invalid class, geometry, hierarchy, duplicate identifiers, excessive depth and malformed asset paths blocked"
)

local decal = roblox.Instance.new("Decal")
local key = "fr" .. string.rep("a", 24)
local folder = roblox.Instance.new("Folder")
decal.Name = key .. "__Gem.png"
decal.Texture = "rbxassetid://100"
decal.Parent = folder
local unrelated = roblox.Instance.new("Decal")
unrelated.Name = "Other"
unrelated.Texture = "rbxassetid://200"
unrelated.Parent = folder
table.insert(selection, folder)
assert(match() == 1 and pool[key] == decal.Texture)
assert(decal.Parent == folder and unrelated.Parent == folder)
assert(not decal:GetAttribute("Id") and not unrelated:GetAttribute("Id"))
local other = decal:Clone()
other.Texture = "rbxassetid://300"
other.Parent = folder
assert(not pcall(match))
assert(pool[key] == decal.Texture and #folder:GetChildren() == 3)
other.Texture = "rbxassetid://100&version=2"
assert(not pcall(match))
decal.Texture = "https://www.roblox.com/asset/?id=100&version=2"
assert(match() == 1 and pool[key] == "rbxassetid://100&version=2")
other.Texture = "rbxassetid://100&version=3"
assert(not pcall(match) and pool[key] == "rbxassetid://100&version=2")
print("Matching selected images leaves originals intact and blocks ambiguous matches")

local function legacyHistory(object)
    local previous = snapshot(object, true)
    previous.children = serde.decode("json", object:GetAttribute("FigRoBase")).children
    object:SetAttribute("FigRoBase", serde.encode("json", previous))
end
local category = root["Speed tonic"].Category
local price = root["Speed tonic"].Buy.Price
legacyHistory(category)
legacyHistory(price)
price.Text = "Discount"
local migrate = plan(first)
commit(migrate)
assert(price.Text == "Discount")
assert(serde.decode("json", price:GetAttribute("FigRoBase")).format == 2)
assert(serde.decode("json", category:GetAttribute("FigRoBase")).format == 2)
assert(#plan(first).changes == 0)
print("Legacy snapshot upgrade respects local edits and converges on a repeat")
local layout = {
    documentId = "layout",
    root = {
        type = "FRAME",
        id = "1",
        name = "Aligned",
        width = 300,
        height = 120,
        children = {},
        autoLayout = {
            direction = "HORIZONTAL",
            spacing = 12,
            paddingTop = 4,
            paddingBottom = 4,
            paddingLeft = 4,
            paddingRight = 4,
            primaryAxisAlign = "SPACE_BETWEEN",
            counterAxisAlign = "CENTER",
        },
    },
}
local aligned = plan(layout)
commit(aligned)
local list = starter.Aligned.Aligned.UIListLayout
assert(
    list.HorizontalFlex == roblox.Enum.UIFlexAlignment.SpaceBetween
        and list.VerticalAlignment == roblox.Enum.VerticalAlignment.Center
)
assert(#plan(layout).changes == 0)
print("Native list layout alignment and spacing passed")

do
    local title = {
        type = "TEXT",
        name = "Title",
        id = "title",
        characters = "Chapter",
        width = 150,
        height = 20,
        textScaled = true,
        children = {},
    }
    local data = {
        documentId = "textfit",
        root = { name = "Type", type = "FRAME", id = "type", width = 400, height = 300, children = { title } },
    }
    commit(plan(data))
    local live = starter.Type.Type.Title
    local old = serde.decode("json", live:GetAttribute("FigRoBase"))
    old.TextFit, old.LineHeight = nil, nil
    old.TextScaled, old.TextWrapped = "true", "true"
    live:SetAttribute("FigRoBase", serde.encode("json", old))
    assert(#plan(data).changes == 0)
    title.textFit = "ellipsis"
    title.textScaled = false
    title.lineHeight = 1.4
    local update = plan(data)
    assert(update.edited == 2 and #update.conflicts == 0)
    local skip = plan(data, { ["layer:title/TextFit"] = true })
    commit(skip)
    assert(live.TextScaled and live.TextWrapped and math.abs(live.LineHeight - 1.4) < 0.01)
    assert(plan(data).edited == 1)
    commit(plan(data))
    assert(not live.TextScaled and not live.TextWrapped and live.TextTruncate == roblox.Enum.TextTruncate.AtEnd)
    assert(#plan(data).changes == 0)
    live.TextTruncate = roblox.Enum.TextTruncate.None
    title.textFit = "wrap"
    local both = plan(data)
    assert(#both.conflicts == 1 and both.conflicts[1].field == "TextFit")
    commit(plan(data, nil, { [both.conflicts[1].key] = "figma" }))
    assert(live.TextWrapped and not live.TextScaled and #plan(data).changes == 0)
    title.lineHeight = 6
    assert(not pcall(plan, data))
    print("Text flow upgrades older screens and groups wrapping, scaling and truncation into one review decision")
end

do
    local function near(value, expected)
        assert(math.abs(value - expected) < 0.00001, tostring(value) .. " differs from " .. tostring(expected))
    end
    local function rect(id, x, y, w, h, children)
        return {
            name = id,
            id = id,
            type = "FRAME",
            width = w,
            height = h,
            x = x,
            y = y,
            children = children or {},
        }
    end
    local row = rect("Padded", 0, 0, 400, 120, { rect("A", 20, 10, 170, 100), rect("B", 210, 10, 170, 100) })
    row.autoLayout = {
        direction = "HORIZONTAL",
        paddingTop = 10,
        paddingBottom = 10,
        paddingLeft = 20,
        paddingRight = 20,
        spacing = 20,
        counterAxisAlign = "CENTER",
    }
    local grid = rect(
        "Tiles",
        0,
        150,
        400,
        130,
        { rect("C", 20, 10, 170, 50), rect("D", 210, 10, 170, 50), rect("E", 20, 70, 170, 50) }
    )
    grid.autoLayout = table.clone(row.autoLayout)
    grid.autoLayout.wrap = "WRAP"
    grid.autoLayout.columns = 2
    grid.autoLayout.crossSpacing = 10
    local scroll = rect("Scroll", 0, 300, 400, 100, { rect("End", 0, 210, 400, 50) })
    scroll.robloxClass = "ScrollingFrame"
    scroll.contentHeight = 260
    local data = { documentId = "responsive", root = rect("Responsive", 0, 0, 500, 400, { row, grid, scroll }) }
    local fresh = plan(data)
    commit(fresh)
    local panel = starter.Responsive.Responsive
    near(panel.Padded.B.Size.X.Scale, 170 / 360)
    near(panel.Padded.B.Size.Y.Scale, 1)
    near(panel.Padded.B.Position.X.Scale, 190 / 360)
    near(panel.Padded.UIListLayout.Padding.Scale, 20 / 360)
    near(panel.Padded.UIPadding.PaddingTop.Scale, 10 / 120)
    local tiles = panel.Tiles.UIGridLayout
    near(tiles.CellPadding.Y.Scale, 10 / 110)
    near(tiles.CellSize.X.Scale, 170 / 360)
    assert(tiles.FillDirectionMaxCells == 2)
    near(panel.Scroll.CanvasSize.Y.Scale, 260 / 400)
    assert(panel.Scroll.AutomaticCanvasSize == roblox.Enum.AutomaticSize.None)
    near(panel.Scroll.End.Position.Y.Scale, 210 / 260)
    assert(#plan(data).changes == 0)
    local pixel = serde.decode("json", serde.encode("json", data))
    pixel.documentId = "pixels"
    pixel.root.name = "Pixels"
    pixel.positionMode = "offset"
    commit(plan(pixel))
    local fixed = starter.Pixels.Pixels
    assert(fixed.Padded.UIListLayout.Padding.Offset == 20 and fixed.Padded.B.Position.X.Offset == 190)
    assert(fixed.Scroll.CanvasSize.Y.Offset == 260 and fixed.Scroll.End.Position.Y.Offset == 210)
    assert(
        fixed.Tiles.UIGridLayout.CellSize.X.Offset == 170 and fixed.Tiles.UIGridLayout.CellPadding.Y.Offset == 10
    )
    assert(#plan(pixel).changes == 0)
    local outer = { documentId = "scrollroot", root = scroll }
    commit(plan(outer))
    local scroller = starter.Scroll.FigRoViewport.Scroll
    near(scroller.CanvasSize.Y.Scale, 2.6)
    assert(#plan(outer).changes == 0)
    outer.positionMode = "offset"
    commit(plan(outer))
    assert(scroller.CanvasSize.Y.Offset == 260 and #plan(outer).changes == 0)
    local slice = serde.decode("json", serde.encode("json", data))
    local path = slice.root.children[1]
    local item = path.children[2]
    item.sourceOrder = 2
    path.sourceOrder = 1
    path.children = { item }
    slice.root.children = { path }
    slice.figmaVersion = "2.1-selection"
    slice.selection = { "B" }
    assert(#plan(slice).changes == 0)
    path.autoLayout.paddingRight = 60
    assert(not pcall(plan, slice))
    grid.children[1].width = 140
    local change = plan(data)
    assert(change.edited >= 2 and #change.conflicts == 0)
    commit(change)
    near(tiles.CellSize.X.Scale, 140 / 360)
    assert(#plan(data).changes == 0)
    tiles.CellSize = roblox.UDim2.fromOffset(155, 65)
    grid.children[1].width = 165
    local conflict = plan(data)
    assert(#conflict.conflicts == 1 and conflict.conflicts[1].field == "CellSize")
    assert(tiles.CellSize.X.Offset == 155)
    row.autoLayout.paddingTop = 0
    row.autoLayout.paddingBottom = 0
    row.autoLayout.paddingLeft = 0
    row.autoLayout.paddingRight = 0
    commit(plan(data))
    assert(panel.Padded.UIPadding.PaddingLeft.Scale == 0 and #plan(data).changes == 0)
    row.autoLayout.spacing = "big"
    assert(not pcall(plan, data))
    row.autoLayout.spacing = 10
    row.autoLayout.wrap = "WRAP"
    assert(not pcall(plan, data))
    row.autoLayout = nil
    assert(not pcall(plan, data))
    print(
        "Proportional list, padding, grid, scrolling, selection, safe layout changes and fixed pixel mode passed"
    )
end

do
    local function box(id, children)
        return { name = id, id = id, type = "FRAME", width = 160, height = 100, children = children or {} }
    end
    local item = box("Selected", { box("Inside") })
    local route = box("Route", { box("Left"), item, box("Right") })
    local entire = { documentId = "slice", root = box("Shelf", { box("Sibling"), route }) }
    route.cornerRadius = 15
    commit(plan(entire))
    local shelf = starter.Shelf.Shelf
    local selected = shelf.Route.Selected
    local base = shelf.Route:GetAttribute("FigRoBase")
    local scope = serde.decode("json", serde.encode("json", entire))
    scope.figmaVersion = "2.1-selection"
    scope.selection = { "Selected" }
    local branch = scope.root.children[2]
    branch.sourceOrder = 2
    branch.cornerRadius = nil
    branch.x = 90
    scope.root.children = { branch }
    local node = branch.children[2]
    branch.children = { node }
    node.sourceOrder = 2
    node.x = 55
    node.children[1].width = 107
    table.insert(node.children, box("NewChild"))
    local update = plan(scope)
    assert(update.edited == 2 and update.added == 1 and #update.notes == 0 and update.scope.label == "Selected")
    assert(same(update, plan(scope)))
    selected:SetAttribute("FigRoLocked", true)
    assert(not same(update, plan(scope)) and plan(scope).edited == 1)
    selected:SetAttribute("FigRoLocked", nil)
    local function rejects(edit)
        local bad = serde.decode("json", serde.encode("json", scope))
        edit(bad)
        assert(not pcall(plan, bad))
        assert(shelf.Route.Selected == selected and not selected:FindFirstChild("NewChild"))
    end
    rejects(function(d)
        d.documentId = "different"
        d.root.name = "Different"
    end)
    rejects(function(d)
        d.positionMode = "offset"
    end)
    rejects(function(d)
        d.selection = {}
    end)
    rejects(function(d)
        d.selection = { "Selected", "Selected" }
    end)
    rejects(function(d)
        d.selection = { "Selected", "Inside" }
    end)
    rejects(function(d)
        d.selection = { "Missing" }
    end)
    rejects(function(d)
        d.figmaVersion = "2.0"
    end)
    rejects(function(d)
        d.root.children[1].id = "Other"
    end)
    rejects(function(d)
        d.root.children[1].sourceOrder = nil
    end)
    rejects(function(d)
        d.root.children[1].children[1].id = "New"
        d.selection = { "New" }
    end)
    rejects(function(d)
        table.insert(d.root.children, box("Unrelated"))
    end)
    selected.Parent = shelf
    assert(not pcall(plan, scope))
    selected.Parent = shelf.Route
    commit(plan(scope))
    assert(selected.LayoutOrder == 2 and selected.NewChild and shelf.Route:GetAttribute("FigRoBase") == base)
    assert(
        shelf.Route.Left and shelf.Route.Right and shelf.Sibling and shelf.Route.UICorner.CornerRadius.Scale > 0
    )
    assert(#plan(scope).changes == 0)
    selected.Parent = nil
    assert(not pcall(plan, scope))
    selected.Parent = shelf.Route
    print(
        "Selection scope preserves ancestor styles, history and siblings, rejects missing targets and stale links"
    )
end
