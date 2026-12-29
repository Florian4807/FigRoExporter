local fs = require("@lune/fs")
local luau = require("@lune/luau")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")
local source = fs.readFile("roblox-plugin/FigRoImporter.lua")
local first = assert(source:find("local allowedClasses =", 1, true))
local stop = assert(source:find("local function palette", first, true))
local env = table.clone(roblox)
env.MAX_NODES = 5000
env.StarterGui = roblox.Instance.new("StarterGui")
env.HttpService = {
    JSONEncode = function(_, data)
        return serde.encode("json", data)
    end,
    JSONDecode = function(_, data)
        return serde.decode("json", data)
    end,
}
local diagnostics, plan = luau.load(
    "local positionMode\n" .. source:sub(first, stop - 1) .. "\nreturn Diagnostics,planImport",
    { environment = env, injectGlobals = true }
)()
local function add(kind, parent, name, x, y, w, h)
    local obj = roblox.Instance.new(kind)
    obj.Name = name
    if obj:IsA("GuiObject") then
        obj.Position = roblox.UDim2.fromOffset(x, y)
        obj.Size = roblox.UDim2.fromOffset(w, h)
    end
    obj.Parent = parent
    return obj
end
local function box(item)
    if not item:IsA("GuiObject") then
        return { x = 0, y = 0, w = 500, h = 400 }
    end
    local s, p = item.Size, item.Position
    return {
        x = p.X.Offset,
        y = p.Y.Offset,
        w = s.X.Offset,
        h = s.Y.Offset,
        rotated = item.Rotation ~= 0,
        canvasSize = roblox.Vector2.new(100, 600),
    }
end
local screen = add("ScreenGui", env.StarterGui, "Shop")
local root = add("Frame", screen, "Root", 0, 0, 500, 400)
root.ClipsDescendants = true
local label = add("TextLabel", root, "Label", 0, 0, 100, 40)
label.TextSize = 20
label.Text = "Too long"
label.TextWrapped = true
label.TextTruncate = roblox.Enum.TextTruncate.AtEnd
local padding = add("UIPadding", label, "Inset")
padding.PaddingLeft = roblox.UDim.new(0, 10)
padding.PaddingRight = roblox.UDim.new(0.1, 0)
local fitted = add("TextLabel", root, "Scaled", 0, 100, 100, 18)
fitted.RichText = true
fitted.Text = "<b>Fit</b>"
fitted.TextScaled = true
local input = add("TextBox", root, "Input", 0, 140, 160, 52)
input.Text = ""
input.PlaceholderText = "Type here"
input.TextSize = 18
local hidden = add("Frame", root, "Hidden", 0, 0, 0, 0)
hidden.Visible = false
add("TextLabel", hidden, "Ignore", 0, 0, 1, 1)
local a = add("ImageButton", root, "Button A", 100, 200, 30, 34)
local b = add("ImageButton", root, "Button B", 109, 200, 90, 45)
local clipped = add("Frame", root, "Clipped", 410, 310, 140, 140)
local rotated = add("Frame", root, "Rotation", 410, 330, 140, 140)
rotated.Rotation = 15
local list = add("ScrollingFrame", root, "List", 0, 250, 100, 124)
list.ScrollingDirection = roblox.Enum.ScrollingDirection.Y
add("Frame", list, "Visible after scroll", 0, 770, 100, 40)
add("Frame", list, "Past end", 0, 890, 100, 40)
local measured = {}
local function measure(item, text, size, width, rich)
    measured[item.Name] = { text = text, size = size, width = width, rich = rich }
    if item.Name == "Label" then
        return roblox.Vector2.new(78, 60)
    end
    if item.Name == "Scaled" then
        return roblox.Vector2.new(90, 24)
    end
    return roblox.Vector2.new(85, 18)
end
local function scan(roots)
    return diagnostics.scan(roots, { box = box, measure = measure })
end
local roots = diagnostics.selection({ label, screen, root })
assert(#roots == 1 and roots[1] == screen)
assert(not pcall(diagnostics.selection, {}))
local result = scan(roots)
local found = {}
for _, r in ipairs(result.issues) do
    found[r.item] = r.title
end
assert(result.hidden == 1 and result.skipped == 1)
assert(#result.labels == 3 and #result.layout == 4 and #result.issues == 6)
assert(result.issues[1].item == label and found[label] == "Text truncated")
assert(math.abs(measured.Label.width - 80) < 0.0001 and measured.Label.size == 20)
assert(measured.Scaled.rich and measured.Scaled.size == 12 and found[fitted] == "May read below 12 px")
assert(measured.Input.text == "Type here" and not found[input])
assert(found[clipped] == "Clipped by parent" and not found[rotated] and not found[hidden])
assert(found[a] == "Small control" and found[b] == "Overlapping controls")
assert(found[list["Past end"]] == "Outside scroll area" and not found[list["Visible after scroll"]])
assert(#scan({ clipped }).issues == 1 and #scan({ hidden }).issues == 0)
local constraint = add("UITextSizeConstraint", fitted, "Minimum")
constraint.MinTextSize = 14
assert(scan({ fitted }).issues[1].title == "Text overflow")
assert(measured.Scaled.size == 14)
local partial = diagnostics.scan({ screen }, { box = box, measureLimit = 1, measure = measure })
assert(partial.unmeasured == 2 and partial.measures == 1)
local nofont = diagnostics.scan({ label }, {
    box = box,
    measure = function()
        error("not loaded")
    end,
})
assert(nofont.unmeasured == 1 and nofont.labels[1].title == "Measurement unavailable")
local inaccessible = add("Folder", env.StarterGui, "No GUI here")
assert(not pcall(diagnostics.selection, { inaccessible }))
local fixture = {
    documentId = "native",
    positionMode = "offset",
    root = {
        id = "root",
        name = "Panel",
        type = "FRAME",
        width = 300,
        height = 180,
        children = {
            { name = "Label", id = "a", type = "TEXT", width = 100, height = 30, characters = "hello", fontSize = 20, children = {} },
        },
    },
}
local review = plan(fixture)
local copy = diagnostics.incoming(review, fixture, { box = box, measure = measure })
assert(#copy.labels == 1 and not copy.labels[1].item and copy.labels[1].path == "Panel / Label")
assert(not env.StarterGui:FindFirstChild("Panel") and review.staged.Panel.Label.Parent == review.staged.Panel)
for i = 1, 120 do
    add("Frame", root, tostring(i), 0, 0, 100, 20)
end
local paused = false
assert(not pcall(diagnostics.scan, { screen }, {
    box = box,
    quick = true,
    pause = function()
        paused = true
    end,
    cancelled = function()
        return true
    end,
}))
assert(paused)
print(
    "Layout checks passed text fit, wrapping, minimum size, truncation, touch, clipping, scrolling, bounded scans, missing fonts and isolation"
)
