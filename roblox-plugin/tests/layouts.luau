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
local plan, commit, match, same, snapshot = luau.load(
    "local positionMode\n"
        .. source:sub(start, stop - 1)
        .. "\nreturn planImport,commitChanges,matchSelected,sameReview,snapshot",
    { environment = env, injectGlobals = true }
)()
local function fixture(name)
    return serde.decode("json", fs.readFile("samples/layouts/" .. name .. ".figro.json"))
end
local first = fixture("Item shop")
local revision = fixture("Item shop v2")
local a = plan(first)
assert(#a.additions == a.added and a.added > 100)
commit(a)
local root = starter["Item shop"]["Item shop"]
assert(root.BackgroundTransparency == 0 and root:FindFirstChildWhichIsA("UIGradient"))
assert(root["Gold pack"].Buy:IsA("TextButton") and root["Gold pack"].Buy.Text == "")
local nextPlan = plan(revision)
assert(same(nextPlan, plan(revision)))
root.Caption.Text = "Local caption"
local changed = plan(revision)
assert(not same(nextPlan, changed))
assert(#changed.notes == 1 and #changed.updates == changed.edited)
commit(changed)
assert(#plan(revision).changes == 0 and root.Caption.Text == "Local caption")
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
