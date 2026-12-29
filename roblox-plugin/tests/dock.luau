-- Drive the shipped dock callbacks without a running Studio. Simulate widget
-- events and sizing, but use the actual import engine and Roblox datatypes.
local fs = require("@lune/fs")
local luau = require("@lune/luau")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")

local function signal()
    local event = {}
    function event:Connect(fn)
        self.fire = fn
        return {
            Disconnect = function()
                self.fire = nil
            end,
        }
    end
    return event
end

local function widget(class)
    local obj =
        { ClassName = class, children = {}, events = {}, MouseButton1Click = signal(), FocusLost = signal() }
    obj.AbsolutePosition = roblox.Vector2.new()
    obj.AbsoluteSize = roblox.Vector2.new(100, 36)
    obj.AbsoluteWindowSize = roblox.Vector2.new(388, 509)
    function obj:CaptureFocus()
        self.focused = true
    end
    function obj:GetPropertyChangedSignal(key)
        self.events[key] = self.events[key] or signal()
        return self.events[key]
    end
    function obj:FindFirstChild(name, recursive)
        for _, child in ipairs(self.children) do
            if child.Name == name then
                return child
            end
            if recursive then
                local found = child:FindFirstChild(name, true)
                if found then
                    return found
                end
            end
        end
    end
    function obj:Destroy()
        table.remove(self.Parent.children, assert(table.find(self.Parent.children, self)))
        self.Parent = nil
    end
    return setmetatable(obj, {
        __newindex = function(self, key, value)
            if key == "Parent" and value then
                table.insert(value.children, self)
            end
            rawset(self, key, value)
        end,
    })
end

local source = fs.readFile("roblox-plugin/FigRoImporter.lua")
local first = assert(source:find("local allowedClasses =", 1, true))
local panel = assert(source:find("local function palette", first, true))
local last = assert(source:find("-- Studio toolbar integration", panel, true))
local env = table.clone(roblox)
env.Widgets = { new = widget }
env.task = {
    delay = function(_, fn)
        fn()
    end,
    defer = function(fn, ...)
        fn(...)
    end,
    wait = function() end,
}
env.MAX_NODES = 5000
env.VERSION = "test"
env.IS_LOCAL = true
env.SAMPLE_LAYOUTS = assert(source:match("local SAMPLE_LAYOUTS = %[%=%=%[(.-)%]%=%=%]"))
env.StarterGui = roblox.Instance.new("StarterGui")
env.pool = {}
env.delivery = {}
local chosen, selected = nil, {}
env.Selection = {
    SelectionChanged = signal(),
    Get = function()
        return selected
    end,
    Set = function(_, items)
        selected = table.clone(items)
    end,
}
env.StudioService = {
    PromptImportFileAsync = function(_, types)
        assert(types[1] == "json" and types[2] == "zip")
        return chosen
    end,
}
env.RunService = {
    Heartbeat = { Wait = function() end },
    IsRunning = function()
        return false
    end,
}
env.HttpService = {
    JSONEncode = function(_, obj)
        return serde.encode("json", obj)
    end,
    JSONDecode = function(_, text)
        return serde.decode("json", text)
    end,
}
local recordings = 0
env.ChangeHistoryService = {
    TryBeginRecording = function()
        return "test"
    end,
    FinishRecording = function(_, _, operation)
        assert(operation == roblox.Enum.FinishRecordingOperation.Commit)
        recordings += 1
    end,
}
local create = luau.load(
    "local positionMode\n"
        .. source:sub(first, panel - 1)
        .. "\nlocal Instance = Widgets\n"
        -- Lune instances cannot be parented to our Lua widget tables.
        -- The engine tree itself is checked separately in artwork.luau.
        .. [[
        local makeDesign = preparePreview
        local function preparePreview(data, art)
            local design = makeDesign(data, art)
            local shell = Widgets.new("Frame")
            shell.Name = design.root.Name
            design.root:Destroy()
            design.root = shell
            for _, row in design.rows do
                row.object = Widgets.new("ImageLabel")
                row.object.IsLoaded = row.asset ~= nil and delivery[row.asset] == true
            end
            return design
        end
        ]]
        .. source:sub(panel, last - 1)
        .. "\nreturn makePanel",
    { environment = env, injectGlobals = true }
)()
local host = widget("Host")
local imports = { DescendantAdded = signal() }
local historyValue = nil
local space = roblox.Instance.new("Workspace")
local camera = roblox.Instance.new("Camera")
camera.CFrame = roblox.CFrame.new(2, 3, 4)
camera.FieldOfView = 70
camera.ViewportSize = roblox.Vector2.new(1280, 720)
camera.Parent = space
space.CurrentCamera = camera
host.AbsoluteSize = roblox.Vector2.new(388, 626)
local controller = create(host, false, function()
    return true
end, {
    artRoots = { imports },
    space = space,
    referenceRoots = { env.StarterGui },
    history = {
        read = function()
            return historyValue
        end,
        write = function(value)
            historyValue = value
        end,
        encode = function(value)
            return value
        end,
        decode = function(value)
            return value
        end,
    },
    editGeometry = function(obj)
        local w, h = obj.Size.X.Scale * 400 + obj.Size.X.Offset, obj.Size.Y.Scale * 200 + obj.Size.Y.Offset
        return {
            w = w,
            h = h,
            x = obj.Position.X.Scale * 400 + obj.Position.X.Offset - obj.AnchorPoint.X * w,
            y = obj.Position.Y.Scale * 200 + obj.Position.Y.Offset - obj.AnchorPoint.Y * h,
            parentW = 400,
            parentH = 200,
            factor = 1,
            unit = 1,
        }
    end,
    diagnosticBox = function(item)
        return {
            x = 0,
            y = 0,
            w = if item:IsA("TextLabel") then 100 else 500,
            h = if item:IsA("TextLabel") then 25 else 400,
            canvasSize = roblox.Vector2.new(500, 400),
        }
    end,
    measure = function()
        return roblox.Vector2.new(175, 50)
    end,
})
local function get(name)
    return assert(host:FindFirstChild(name, true), "Missing " .. name)
end
local function click(name)
    local item = get(name)
    assert(item.Visible ~= false and item.MouseButton1Click.fire, "Disabled " .. name)
    item.MouseButton1Click.fire()
end
local function resize(w)
    host.AbsoluteSize = roblox.Vector2.new(w, 626)
    host.events.AbsoluteSize.fire()
end
local function pasteField()
    -- The card also contains a UIListLayout named Layout.
    for _, child in ipairs(get("Manual").children) do
        if child.ClassName == "TextBox" then
            return child
        end
    end
    error("Missing paste field")
end
pasteField().Text = "{"
pasteField().events.Text.fire()
click("Tabcheck")
click("CheckSelection")
assert(get("Notice").Text:find("Select a GUI"))
click("Tabhome")
assert(pasteField().Text == "{")
click("ReviewPaste")
assert(get("Notice").Text:find("incomplete"))
click("ClearPaste")
assert(pasteField().Text == "")
-- Emulate the Text signal raised by the engine after assigning an empty string.
pasteField().events.Text.fire()
assert(get("Notice").Visible == false and get("ClearPaste").Visible == false)
click("Shop")
assert(recordings == 0 and get("Apply").Text == "Create Item shop")
click("ReviewCheck")
assert(get("Title").Text == "Design check" and not host:FindFirstChild("Apply", true))
click("Tablabels")
assert(get("CheckTitle1").Text:find("12 px") or get("CheckTitle1").Text:find("overflow"))
assert(not host:FindFirstChild("LocateCheck1", true))
resize(175)
controller.changeTheme(true)
assert(get("CheckDetail1").Text:find("available"))
resize(388)
controller.changeTheme(false)
click("Back")
assert(recordings == 0 and get("Apply").Text == "Create Item shop")
get("Body").CanvasPosition = roblox.Vector2.new(0, 95)
click("Preview")
assert(not host:FindFirstChild("Apply", true) and not env.StarterGui:FindFirstChild("Item shop"))
assert(get("Incoming").Text:find("Item shop") and get("ZoomMode").Text == "100%")
click("ZoomMode")
assert(get("Zoom").Scale == 1 and get("ZoomMode").Text == "Fit")
click("Back")
assert(get("Body").CanvasPosition.Y == 95 and recordings == 0)
click("Apply")
local root = env.StarterGui["Item shop"]["Item shop"]
local price = root["Speed tonic"].Buy.Price
click("InspectImport")
click("Tablabels")
click("LocateCheck1")
local checked = selected[1]
assert(checked:IsDescendantOf(root))
local oldName = checked.Name
checked.Name = "Moved"
selected = {}
click("LocateCheck1")
assert(#selected == 0 and get("Notice").Text:find("changed"))
checked.Name = oldName
click("Recheck")
click("Back")
assert(get("State").Text == "Screen created" and recordings == 1)
do
    click("OpenHistory")
    assert(historyValue == nil and get("HistoryName1").Text == "Item shop")
    click("SaveHistory")
    assert(get("Question").Text:find("device"))
    click("CancelHistory")
    assert(historyValue == nil)
    click("SaveHistory")
    click("ConfirmHistory")
    assert(historyValue and get("StorageSummary").Text:find("Saved"))
    click("ImportDetails1")
    click("LocateImport")
    assert(selected[1] == root.Parent)
    selected = {}
    click("ReplayImport")
    assert(get("HistoryNotice").Text:find("earlier") and get("Apply").Text == "Done")
    click("Back")
    assert(recordings == 1 and get("HistoryName").Text == "Item shop")
    click("ForgetImport")
    click("ConfirmHistory")
    assert(get("EmptyHistory") and historyValue and not historyValue:find("Item shop"))
    click("SaveHistory")
    click("ConfirmHistory")
    assert(historyValue == "")
    click("Tabhome")
    click("Shop")
    click("Apply")
    assert(get("State").Text == "Up to date" and recordings == 1)
    print(
        "History dock replayed a layout through review without writing and honored save, remove and disable choices"
    )
end
print("Dock checks preserve the draft, summary, review choices and undo stack and reject stale result paths")
root.Caption.Text = "Studio edit"
click("ReviewRevision")
assert(get("Apply").Text == "Apply 3 changes" and get("Decision").Text:find("Undecided"))
click("UseFigma1")
assert(get("Apply").Text == "Apply 4 changes")
resize(176)
assert(get("Apply").Text == "Apply 4" and get("KeepStudio1").Size.X.Scale == 1)
resize(160)
assert(get("Resize").Text:find("Enlarge"))
resize(176)
controller.changeTheme(true)
assert(get("Apply").Text == "Apply 4" and get("UseFigma1").Text == "Use Figma")
root.Caption.Text = "Intervening edit"
click("Apply")
assert(recordings == 1 and price.Text == "400" and root.Caption.Text == "Intervening edit")
assert(get("Notice").Text:find("cleared") and get("Decision").Text:find("Undecided"))
click("KeepStudio1")
assert(not host:FindFirstChild("Notice", true))
assert(get("Apply").Text == "Apply 3\nSave 1")
resize(388)
controller.changeTheme(false)
assert(get("Apply").Text == "Apply 3  ·  Save 1 choice")
click("updates")
click("ToggleAll")
assert(get("Apply").Text == "Save 1 choice")
click("Preview")
resize(176)
resize(160)
resize(388)
assert(get("Incoming").Text:find("Item shop"))
click("Back")
assert(get("Apply").Text == "Save 1 choice" and recordings == 1)
click("Apply")
assert(recordings == 2 and get("State").Text == "Choices saved" and price.Text == "400")
click("ReviewRevision")
assert(not host:FindFirstChild("conflicts", true))
assert(get("Apply").Text == "Apply 3 changes")
click("Apply")
assert(recordings == 3 and root.Caption.Text == "Intervening edit" and price.Text == "325")
click("ReviewRevision")
assert(get("Apply").Text == "Done")
click("Apply")
assert(recordings == 3)
click("NextImport")
click("Shop")
click("UseFigma1")
click("UseFigma1")
assert(get("Decision").Text:find("Undecided"))
click("UseFigma1")
click("Apply")
assert(recordings == 4 and root.Caption.Text == "Fresh picks for your next run" and price.Text == "400")
click("NextImport")
click("Open")
assert(not host:FindFirstChild("Notice", true))
local function file(name, bytes, size)
    chosen = {
        Name = name,
        Size = size or #bytes,
        GetBinaryContents = function(self)
            self.read = true
            return bytes
        end,
        Destroy = function(self)
            self.closed = true
        end,
    }
    click("Open")
    assert(chosen.closed)
end
file("large.zip", "", 70 * 1024 * 1024)
assert(not chosen.read and get("Notice").Text:find("64 MB"))
file("damaged.zip", "PK")
assert(chosen.read and get("Notice").Text:find("original FigRo ZIP"))
do
    -- A Figma Studio-name override and a local rename may both differ from
    -- the old name. The recovery action must follow identity, never a string.
    local design = serde.decode("json", env.SAMPLE_LAYOUTS)["Item shop"]
    local function child(node, name)
        for _, layer in node.children do
            if layer.name == name then
                return layer
            end
        end
        error("Missing sample layer " .. name)
    end
    local tonic = child(design.root, "Speed tonic")
    local buy = child(tonic, "Buy")
    local live = root["Speed tonic"].Buy
    local attached = roblox.Instance.new("LocalScript")
    attached.Parent = live
    live.Name = "SelectTonic"
    buy.name, buy.robloxClass = "Checkout #2", "TextBox"
    local function open()
        file("shop.figro.json", serde.encode("json", design))
        assert(recordings == 4 and attached.Parent == live and live.Price == price)
    end
    open()
    assert(get("BlockReason").Text == "Class mismatch" and not host:FindFirstChild("Apply", true))
    assert(get("StudioObject"):FindFirstChild("Label").Text:find("TextButton"))
    assert(get("StudioObject"):FindFirstChild("Path").Text == "Item shop / Speed tonic / SelectTonic")
    assert(get("FigmaObject"):FindFirstChild("Label").Text:find("TextBox"))
    assert(get("FigmaObject"):FindFirstChild("Path").Text == "Item shop / Speed tonic / Checkout #2")
    assert(get("Remedy").Text:find("Class to TextButton"))
    assert(#selected == 0)
    resize(176)
    controller.changeTheme(false)
    click("Locate")
    assert(#selected == 1 and selected[1] == live and recordings == 4)
    selected = {}
    live.Parent = nil
    click("Locate")
    assert(#selected == 0 and get("Notice").Text:find("selection changed"))
    live.Parent = root["Speed tonic"]
    resize(388)
    pasteField().Text = serde.encode("json", design)
    pasteField().events.Text.fire()
    click("ReviewPaste")
    assert(get("BlockReason").Text == "Class mismatch")
    click("ClearPaste")
    pasteField().events.Text.fire()
    assert(get("Notice").Visible == false)
    buy.robloxClass = "TextButton"
    open()
    assert(get("Apply").Text == "Done" and not host:FindFirstChild("Locate", true))
    -- A move during review must also stop the confirmation step.
    live.Parent = root
    click("Apply")
    assert(recordings == 4 and get("BlockReason").Text == "Layer moved")
    click("Locate")
    assert(selected[1] == live)
    live.Parent = root["Speed tonic"]
    click("Back")
    local duplicate = live:Clone()
    duplicate.Parent = live.Parent
    open()
    assert(get("BlockReason").Text == "Duplicate layer link")
    click("Locate")
    assert(#selected == 2 and table.find(selected, live) and table.find(selected, duplicate))
    duplicate:Destroy()
    local copy = env.StarterGui["Item shop"]:Clone()
    copy.Parent = env.StarterGui
    open()
    assert(get("BlockReason").Text == "Duplicate screen link")
    click("Locate")
    assert(#selected == 2 and table.find(selected, copy) and table.find(selected, root.Parent))
    copy:Destroy()
    local originalId = design.documentId
    design.documentId = "another-design"
    open()
    assert(get("BlockReason").Text == "Screen name in use")
    click("Locate")
    assert(#selected == 1 and selected[1] == root.Parent)
    design.documentId = originalId
    buy.id, buy.name = "replacement", live.Name
    open()
    assert(get("BlockReason").Text == "Layer name in use")
    click("Locate")
    assert(#selected == 1 and selected[1] == live)
    selected = {}
    live.Name = "Buy"
    attached:Destroy()
    print("Studio recovery located class, parent, duplicate and name conflicts without writes")
end
local layout = {
    documentId = "art-test",
    root = { id = "a", name = "Icons", type = "FRAME", width = 320, height = 240, children = {} },
}
local icons = layout.root.children
for i = 1, 5 do
    local hash = "fr" .. string.rep(tostring(i), 24)
    icons[i] = {
        id = "n" .. i,
        name = "Badge" .. i,
        type = "VECTOR",
        isImage = true,
        assetId = hash,
        imageFileName = hash .. "__Badge.png",
        width = 32,
        height = 32,
        children = {},
    }
end
local function openImages()
    file("Icons.figro.json", serde.encode("json", layout))
end
local function enter(i, text)
    local field = get("ImageId" .. i)
    field.Text = text
    field.events.Text.fire()
end
-- Linked images from Figma have no matching ZIP field. Never offer to
-- edit them as if they were local artwork, or apply from the report.
do
    local linked = serde.decode("json", serde.encode("json", layout))
    linked.root.name = "Linked icons"
    linked.documentId = "linked-check"
    local imageLayers = linked.root.children
    for i, node in ipairs(imageLayers) do
        node.assetId = "rbxassetid://" .. tostring(100 + i)
        node.imageFileName = nil
    end
    imageLayers[5].name = "<b>Same</b>"
    imageLayers[5].assetId = "rbxassetid://99000000000000000001"
    for i = 1, 4 do
        env.delivery[imageLayers[i].assetId] = true
    end
    file("Direct.figro.json", serde.encode("json", linked))
    click("Preview")
    click("LoadImages")
    click("ImageList")
    local first = get("ImageResult1")
    assert(get("LoadCount").Text == "4 of 5 linked layers loaded")
    assert(first:FindFirstChild("LayerPath").Text:find("<b>Same</b>", 1, true))
    assert(not first:FindFirstChild("LayerPath").RichText)
    assert(first:FindFirstChild("RobloxId").Text == "ID 99000000000000000001")
    assert(get("DirectImage").Text:find("Figma") and not host:FindFirstChild("FixImage1", true))
    env.delivery[imageLayers[5].assetId] = true
    resize(160)
    resize(388)
    assert(get("LoadCount").Text == "4 of 5 linked layers loaded")
    click("RetryImages")
    click("ImageList")
    assert(get("LoadCount").Text == "5 of 5 linked layers loaded" and not host:FindFirstChild("LoadHelp", true))
    click("Back")
    assert(get("Apply").Text == "Create Linked icons")
    click("Back")
    assert(recordings == 4 and not env.StarterGui:FindFirstChild("Linked icons"))
    table.clear(env.delivery)
    print("Image list separated unloaded, unlinked and ready layers, retained IDs and reopened the matching field")
end
do
    local other = table.clone(icons[1])
    other.id = "added"
    other.name = "Shared icon"
    table.insert(icons, other)
    openImages()
    local function insert(i, value)
        local img = roblox.Instance.new("ImageLabel")
        img.Image = "rbxassetid://" .. value
        img.Name = icons[i].imageFileName
        img.Parent = roblox.Instance.new("Folder")
        imports.DescendantAdded.fire(img)
    end
    assert(not get("UseMatches").Visible)
    insert(1, "123&version=2")
    assert(get("UseMatches").Visible and get("ImageId1").Text == "")
    enter(2, "222")
    enter(2, "")
    insert(2, "123")
    insert(3, "44")
    insert(3, "45")
    assert(get("Ambiguity").Visible and get("UseMatches").Text == "Use 1 exact match")
    click("UseMatches")
    assert(get("ImageId1").Text == "123&version=2" and get("ImageId2").Text == "" and get("ImageId3").Text == "")
    click("Uses1")
    assert(not imports.DescendantAdded.fire)
    get("LayerId2").Text = "234"
    get("LayerId2").events.Text.fire()
    click("SharedBack")
    assert(get("Status1").Text == "Per layer")
    click("Uses1")
    assert(get("LayerId2").Text == "234")
    click("UseShared")
    assert(get("Status1").Text == "Inserted")
    click("CancelImages")
    assert(not imports.DescendantAdded.fire and recordings == 4)
    table.remove(icons)
    print("Newly inserted artwork offers exact matches, preserves clears and detects ambiguity until review")
end
openImages()
assert(get("ImageCount").Text == "0 / 5 ready" and not env.StarterGui:FindFirstChild("Icons"))
enter(1, "rbxtemp://101")
assert(get("Status1").Text == "Invalid ID")
click("Preview")
assert(not host:FindFirstChild("LoadImages", true))
click("Back")
assert(get("ImageId1").Text == "rbxtemp://101")
enter(2, "111")
click("Preview")
click("LoadImages")
assert(get("Sources").Text:find("Check IDs"))
click("ImageList")
assert(get("LoadCount").Text == "0 of 1 linked layer loaded  ·  4 without a valid ID")
assert(get("ImageResult1"):FindFirstChild("LayerStatus").Text == "Not loaded  ·  Layer 2")
assert(get("ImageResult1"):FindFirstChild("RobloxId").Text == "ID 111")
assert(get("ImageResult2"):FindFirstChild("LayerStatus").Text:find("Needs ID"))
assert(not get("ImageResult2"):FindFirstChild("RobloxId") and not host:FindFirstChild("Apply", true))
assert(not host:FindFirstChild("LoadImages", true))
click("Next")
resize(176)
controller.changeTheme(false)
assert(get("Index").Text == "2 / 2" and get("ImageResult5"):FindFirstChild("LayerPath").Text == "Icons / Badge5")
click("FixImage5")
assert(get("ImageId5").focused and get("ImageId5").Text == "")
click("Previous")
assert(get("ImageId2").Text == "111" and get("ImageId1").Text == "rbxtemp://101")
click("Preview")
assert(not host:FindFirstChild("ImageList", true))
click("LoadImages")
assert(get("ImageList").Text == "List")
click("ImageList")
env.delivery["rbxassetid://111"] = true
click("RetryImages")
assert(get("Sources").Text:find("1 / 1 loaded"))
click("ImageList")
assert(get("LoadCount").Text == "1 of 1 linked layer loaded  ·  4 without a valid ID")
click("Next")
assert(get("ImageResult5"):FindFirstChild("LayerStatus").Text == "Loaded  ·  Layer 2")
assert(not host:FindFirstChild("FixImage5", true) and not next(env.pool))
click("Back")
assert(get("ImageId2").Text == "111" and recordings == 4)
resize(388)
click("Preview")
click("LoadImages")
click("LoadImages")
assert(get("Sources").Text:find("Images hidden"))
click("Back")
assert(get("ImageId2").Text == "111" and not env.StarterGui:FindFirstChild("Icons"))
enter(2, "")
click("ReviewImages")
assert(get("ImageId1").focused)
enter(1, "101")
enter(2, "rbxassetid://102")
resize(176)
assert(get("ImageId1").Text == "101" and get("ImageId2").Text == "rbxassetid://102")
resize(160)
resize(388)
controller.changeTheme(true)
click("Match")
assert(get("Notice").Text:find("Explorer"))
for i = 3, 4 do
    local d = roblox.Instance.new("Decal")
    d.Name = icons[i].imageFileName
    d.Texture = "rbxassetid://" .. (100 + i)
    table.insert(selected, d)
end
click("Match")
assert(get("ImageCount").Text == "4 / 5 ready" and get("ImageId3").Text == "103")
click("ReviewImages")
assert(get("ImageId5").focused and get("ImageId5").Text == "")
enter(5, "105")
click("Previous")
assert(get("ImageCount").Text == "5 / 5 ready")
click("ReviewImages")
assert(recordings == 4 and get("Apply").Text == "Create Icons")
click("Back")
click("CancelImages")
assert(not next(env.pool) and not env.StarterGui:FindFirstChild("Icons"))
openImages()
assert(get("ImageCount").Text == "0 / 5 ready")
for i = 1, 4 do
    enter(i, tostring(100 + i))
end
click("Next")
enter(5, "105")
click("ReviewImages")
click("Apply")
local art = env.StarterGui.Icons.Icons
assert(recordings == 5 and art.Badge2.Image == "rbxassetid://102")
click("NextImport")
openImages()
assert(get("Apply").Text == "Done" and get("Back").Text == "Images")
click("Back")
enter(2, "202")
click("ReviewImages")
assert(get("Apply").Text == "Apply 1 change")
click("Toggle1")
assert(get("Apply").Text == "Skip this update")
click("Preview")
click("LoadImages")
click("ImageList")
assert(get("LoadCount").Text == "0 of 5 linked layers loaded")
assert(get("ImageResult2"):FindFirstChild("RobloxId").Text == "ID 202")
assert(get("Back").Text == "Back to review")
click("Back")
assert(get("Apply").Text == "Skip this update" and art.Badge2.Image == "rbxassetid://102")
click("Preview")
click("LoadImages")
click("ImageList")
click("FixImage2")
assert(get("ImageId2").focused and get("ImageId2").Text == "202")
enter(2, "302")
click("ReviewImages")
assert(get("Notice").Text:find("changed") and get("Apply").Text == "Apply 1 change")
click("Apply")
assert(recordings == 6 and art.Badge2.Image == "rbxassetid://302")
print("Dock matched paginated artwork, recovered after cancel, retained drafts and refreshed revised IDs")
do
    local original = fs.readFile("samples/layouts/Level up.figro.json")
    local gold = fs.readFile("samples/layouts/Level up v2.figro.json")
    click("NextImport")
    resize(388)
    file("Level up.figro.json", original)
    assert(get("Apply").Text == "Create Level up")
    click("Apply")
    local button = env.StarterGui["Level up"]["Level up"].Continue
    button.Name = "ClaimTrail"
    button.UICorner.BottomLeftRadius = roblox.UDim.new(0.25, 0)
    button.UIStroke.UIGradient.Offset = roblox.Vector2.new(0.04, 0)
    click("NextImport")
    file("Level up v2.figro.json", gold)
    assert(get("Apply").Text == "Apply 4 changes")
    assert(get("Effect").Text:find("edited gradient", 1, true))
    assert(get("Before").Text:find("35.71%%") and get("Before").Text:find("25%%"))
    click("UseFigma1")
    resize(176)
    assert(get("Effect").Text:find("stays attached", 1, true))
    click("KeepStudio2")
    resize(388)
    assert(get("Apply").Text == "Apply 5  ·  Save 1 choice")
    click("Apply")
    assert(button.UIStroke.Enabled and button.UICorner.BottomLeftRadius.Scale == 0)
    assert(not button.UIGradient.Enabled and recordings == 8)
    click("NextImport")
    file("Level up v2.figro.json", gold)
    assert(get("Apply").Text == "Done" and not host:FindFirstChild("conflicts", true))
    click("Apply")
    assert(recordings == 8)
    print("Dock displayed mixed corners and nested gradient conflicts across resize, apply and repeat")
end
do
    local function search(text, useEnter)
        local field = get("SearchTerm")
        field.Text = text
        field.events.Text.fire()
        if useEnter then
            field.FocusLost.fire(true)
        else
            click("FindRows")
        end
        return get("SearchSummary").Text
    end
    local catalog = serde.decode("json", env.SAMPLE_LAYOUTS)["Item shop"]
    catalog.documentId = "review-search"
    catalog.root.name = "Offers"
    local title
    for _, node in catalog.root.children do
        if node.name == "Title" then
            title = node
        end
    end
    assert(title and title.type == "TEXT")
    catalog.root.children = {}
    for i = 1, 32 do
        local entry = table.clone(title)
        entry.id = "entry" .. i
        entry.name = (if i <= 12 then "Item [sale]% " else "Card ") .. i
        entry.characters = "Price " .. i
        entry.y = i * 8
        table.insert(catalog.root.children, entry)
    end
    local function openCatalog()
        click("NextImport")
        resize(388)
        file("offers.figro.json", serde.encode("json", catalog))
    end
    openCatalog()
    click("Next")
    local formerPage = get("Index").Text
    click("Find")
    assert(get("SearchTerm").focused and not host:FindFirstChild("Apply", true))
    assert(search("  [SALE]%  ", true):find("12 of", 1, true))
    assert(get("Detail1").Text:find("Item [sale]%", 1, true))
    assert(not host:FindFirstChild("ToggleAll", true))
    assert(search("(", false):find("results", 1, true)) -- Match literal class parentheses.
    assert(search("[", true):find("12 of", 1, true))
    assert(search("[does-not-exist", true):find("No results", 1, true))
    assert(search(string.rep("X", 513), false):find("shorter"))
    click("ShowAll")
    assert(get("Index").Text == formerPage and recordings == 8)
    click("Apply")
    assert(recordings == 9)
    local offers = env.StarterGui.Offers.Offers
    offers["Card 32"].Text = "Studio promotion"
    offers["Card 31"].Name = "Local name"
    for i, entry in catalog.root.children do
        entry.characters = "Updated " .. i
    end
    openCatalog()
    click("Find")
    assert(search("studio promo", true):find("1 of 1", 1, true))
    click("KeepStudio1")
    assert(get("Decision").Text:find("save this choice", 1, true))
    click("ShowAll")
    click("notes")
    click("Find")
    assert(search("studio NAME", false):find("1 of 1", 1, true))
    click("updates")
    assert(not host:FindFirstChild("SearchTerm", true))
    click("Find")
    assert(search("  updated 23  ", true):find("1 of 31", 1, true))
    assert(get("SearchTerm").Text == "updated 23")
    click("Toggle1")
    assert(get("Count").Text == "0 of 1 selected")
    assert(search("Item [sale]%", false):find("18 selected outside", 1, true))
    assert(get("ToggleAll").Text == "Skip matches")
    click("Next")
    assert(get("Index").Text == "2 / 2")
    click("Preview")
    click("Back")
    assert(get("Index").Text == "2 / 2" and get("SearchTerm").Text == "Item [sale]%")
    resize(176)
    assert(get("ToggleAll").Size.X.Scale == 1 and get("FindRows").Size.X.Scale == 1)
    resize(160)
    resize(388)
    controller.changeTheme(true)
    assert(not host:FindFirstChild("Apply", true))
    click("ToggleAll")
    assert(get("ToggleAll").Text == "Select matches")
    assert(get("Count").Text == "0 of 12 selected")
    local input = get("SearchTerm")
    input.Text = "Price 24"
    input.events.Text.fire()
    input.FocusLost.fire(false)
    assert(get("Count").Text == "0 of 12 selected")
    click("ToggleAll") -- Changed query must run first, never toggle the stale list.
    assert(get("Count").Text == "1 of 1 selected")
    assert(search("Text", true):find("31 of 31"))
    assert(get("Count").Text == "18 of 31 selected")
    click("ShowAll")
    assert(get("Apply").Text == "Apply 18  ·  Save 1 choice")
    click("Apply")
    assert(recordings == 10)
    click("Details")
    local receipt = get("ImportSummary")
    assert(not receipt.TextEditable and not receipt.RichText)
    assert(receipt.Text:find("Text  ×  18", 1, true) and receipt.Text:find("Text  ×  13", 1, true))
    assert(receipt.Text:find("Studio name  ×  1", 1, true) and receipt.Text:find("Keep Studio  ×  1", 1, true))
    for _, private in
        { "Offers", "Item [sale]%", "Card 23", "Local name", "promotion", "Updated", "entry", "review-search" }
    do
        assert(not receipt.Text:find(private, 1, true))
    end
    resize(176)
    assert(get("ImportSummary").Text == receipt.Text)
    click("Details")
    assert(not host:FindFirstChild("ImportSummary", true) and recordings == 10)
    assert(offers["Card 32"].Text == "Studio promotion" and offers["Local name"].Text == "Updated 31")
    assert(offers["Item [sale]% 7"].Text == "Price 7" and offers["Card 23"].Text == "Price 23")
    assert(offers["Card 24"].Text == "Updated 24")
    openCatalog()
    assert(get("Apply").Text == "Apply 13 changes")
    click("Apply")
    assert(recordings == 11 and offers["Card 23"].Text == "Updated 23")
    catalog.root.children[24].richText = "<b>Sale valid today</b>"
    catalog.root.children[25].characters = "Not included in this search"
    openCatalog()
    click("Find")
    local linked = search("valid today", true)
    assert(linked:find("2 of 3") and linked:find("stay together"))
    click("ToggleAll")
    assert(get("Count").Text == "0 of 2 selected")
    click("ShowAll")
    assert(get("Apply").Text == "Apply 1 change")
    click("Apply")
    assert(recordings == 12 and not offers["Card 24"].RichText and offers["Card 24"].Text == "Updated 24")
    assert(offers["Card 25"].Text == "Not included in this search")
    print("Review search passed 32 rows, paths, values, conflicts, punctuation, safe bulk actions and resume")
end
do
    click("NextImport")
    selected = {}
    click("Tabedit")
    assert(get("EditIntro").Text:find("Explorer"))
    local screen = roblox.Instance.new("ScreenGui")
    screen.Name = "Edit test"
    screen.Parent = env.StarterGui
    local item = roblox.Instance.new("Frame")
    item.Name = "Box"
    item.Size = roblox.UDim2.fromOffset(80, 40)
    item.Position = roblox.UDim2.fromOffset(0, 0)
    item.Parent = screen
    selected = { item }
    env.Selection.SelectionChanged.fire()
    local old = recordings
    click("Tab8")
    click("NudgeRight")
    assert(item.Position.X.Offset == 8 and recordings == old + 1)
    click("Tabalign")
    click("Anchor11")
    assert(item.AnchorPoint.X == 0.5 and item.Position.X.Offset == 48)
    click("AlignRight")
    assert(item.Position.X.Scale == 1 and item.Position.X.Offset == -40)
    click("Tabsize")
    local function typeInto(key, value)
        local field = get(key)
        field.Text = value
        field.events.Text.fire()
    end
    typeInto("EditW", "200")
    resize(176)
    controller.changeTheme(true)
    click("Ratio")
    assert(get("EditW").Text == "200")
    click("SetSize")
    assert(item.Size.X.Offset == 200 and item.Size.Y.Offset == 100)
    click("Unitsscale")
    assert(item.Size.X.Scale == 0.5 and item.Position.X.Offset == 0)
    typeInto("EditH", "not a number")
    click("SetSize")
    assert(recordings == old + 5 and get("Notice").Text:find("number"))
    click("Tabmove")
    selected = {}
    click("NudgeRight")
    assert(recordings == old + 5 and get("Notice").Text:find("Selection changed"))
    env.Selection.SelectionChanged.fire()
    assert(not host:FindFirstChild("NudgeRight", true))
    resize(388)
    controller.changeTheme(false)
    click("Tabhome")
    print("Editor callbacks retained numeric drafts on resize and refused a stale selection")
end
do
    local child = {
        type = "TEXT",
        name = "Label",
        id = "label",
        width = 100,
        height = 32,
        robloxClass = "TextLabel",
        characters = "Test",
        children = {},
    }
    local layout = {
        documentId = "class",
        root = { type = "FRAME", id = "menu", name = "Menu", width = 400, height = 200, children = { child } },
    }
    local function openDesign()
        file("menu.figro.json", serde.encode("json", layout))
    end
    openDesign()
    click("Apply")
    click("NextImport")
    local n = recordings
    local live = env.StarterGui.Menu.Menu.Label
    local scriptObject = roblox.Instance.new("LocalScript")
    scriptObject.Parent = live
    child.robloxClass = "TextButton"
    openDesign()
    click("ResolveClass")
    env.Selection.SelectionChanged.fire()
    assert(selected[1] == live and get("ClassTitle").Text == "Change class")
    click("Tabreplace")
    click("PlanConversion")
    assert(get("Notice").Text:find("LocalScript") and recordings == n)
    click("Tabcopy")
    click("PlanConversion")
    assert(get("Omitted").Text:find("LocalScript"))
    click("CommitConversion")
    local duplicate = selected[1]
    assert(
        not duplicate.Visible
            and duplicate.ClassName == "TextButton"
            and scriptObject.Parent == live
            and recordings == n + 1
    )
    scriptObject:Destroy()
    selected = { live }
    env.Selection.SelectionChanged.fire()
    click("EditClass")
    click("ToTextButton")
    click("Tabreplace")
    click("PlanConversion")
    assert(get("Identity") and get("Link"))
    resize(175)
    click("CommitConversion")
    env.Selection.SelectionChanged.fire()
    assert(
        selected[1].Parent == env.StarterGui.Menu.Menu
            and selected[1].Name == "Label"
            and selected[1].ClassName == "TextButton"
    )
    assert(not live.Parent and recordings == n + 2)
    resize(388)
    click("Tabhome")
    openDesign()
    assert(get("Apply").Text == "Done" and recordings == n + 2)
    click("Back")
    print(
        "Class mismatch can enter review, protect scripts, create a hidden copy, convert and reopen with no writes"
    )
end
do
    local data = {
        documentId = "world",
        root = {
            type = "FRAME",
            id = "wall",
            name = "Shop",
            width = 480,
            height = 240,
            children = {
                {
                    type = "TEXT",
                    robloxClass = "TextButton",
                    name = "Buy",
                    id = "buy",
                    characters = "Buy",
                    width = 120,
                    height = 50,
                    children = {},
                },
            },
        },
    }
    file("world.figro.json", serde.encode("json", data))
    click("Apply")
    local n = recordings
    click("WorldImport")
    local source = env.StarterGui.Shop
    assert(source == selected[1] and get("Worldwidth").Text == "480" and get("Worldheight").Text == "240")
    click("PlanWorld")
    assert(get("WorldDepth") and recordings == n)
    click("WorldBack")
    local field = get("Worldstuds")
    field.Text = "11"
    field.events.Text.fire()
    resize(176)
    assert(get("Worldstuds").Text == "11")
    click("PlanWorld")
    click("CommitWorld")
    local attached = selected[1]
    assert(
        attached:IsA("SurfaceGui") and attached.Adornee.Size.X == 11 and get("EditStatus").Text:find("SurfaceGui")
    )
    assert(recordings == n + 1 and source.Shop.Buy)
    selected = { source, attached.Adornee }
    env.Selection.SelectionChanged.fire()
    click("EditWorld")
    click("PlanWorld")
    assert(get("Notice").Text:find("already") and recordings == n + 1)
    click("FaceBack")
    click("Tabpart")
    click("PlanWorld")
    assert(get("WorldStatic") and get("WorldType").Text:find("Back"))
    attached.Adornee.Name = "Updated part"
    click("CommitWorld")
    assert(get("Notice") and recordings == n + 1)
    click("WorldBack")
    click("EditWorld")
    click("Tabbillboard")
    click("WorldTop")
    click("PlanWorld")
    assert(get("WorldOnTop") and get("WorldOffset"))
    resize(388)
    click("CommitWorld")
    assert(selected[1]:IsA("BillboardGui") and selected[1].Adornee == attached.Adornee and recordings == n + 2)
    selected = { source.Shop.Buy }
    env.Selection.SelectionChanged.fire()
    click("EditWorld")
    click("Tabpart")
    click("PlanWorld")
    selected = { source }
    env.Selection.SelectionChanged.fire()
    assert(get("EditWorld") and not host:FindFirstChild("CommitWorld", true) and recordings == n + 2)
    click("Tabhome")
    print("World review preserved edits, blocked occupied and stale faces and created a linked sign and billboard")
end
controller.destroy()
assert(not env.Selection.SelectionChanged.fire)
assert(#host.children == 0)
print("Dock callbacks passed conflict choices, stale edits, paste recovery, resizing, themes and repeat imports")
