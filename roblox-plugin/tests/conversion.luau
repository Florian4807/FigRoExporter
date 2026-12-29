local fs = require("@lune/fs")
local luau = require("@lune/luau")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")
local source = fs.readFile("roblox-plugin/FigRoImporter.lua")
local start = assert(source:find("local allowedClasses =", 1, true))
local stop = assert(source:find("local function palette", start, true))
local starter = roblox.Instance.new("StarterGui")
local env = table.clone(roblox)
env.MAX_NODES = 5000
env.pool = {}
env.StarterGui = starter
env.HttpService = {
    JSONEncode = function(_, value)
        return serde.encode("json", value)
    end,
    JSONDecode = function(_, value)
        return serde.decode("json", value)
    end,
}
local commits, cancels = 0, 0
local fail = false
env.RunService = {
    IsRunning = function()
        return false
    end,
}
env.ChangeHistoryService = {
    TryBeginRecording = function()
        return "ticket"
    end,
    FinishRecording = function(_, _, mode)
        if mode == env.Enum.FinishRecordingOperation.Commit then
            if fail then
                error("cannot commit")
            end
            commits += 1
        else
            cancels += 1
        end
    end,
}
local convert, plan, commit, visual = luau.load(
    "local positionMode\n"
        .. source:sub(start, stop - 1)
        .. "\nreturn ClassConversion,planImport,commitChanges,Visual",
    { environment = env, injectGlobals = true }
)()
local title = {
    name = "Title",
    id = "title",
    type = "TEXT",
    textScaled = true,
    characters = "Original",
    fontSize = 30,
    robloxClass = "TextLabel",
    width = 300,
    height = 44,
    children = {},
    cornerRadii = { 4, 8, 12, 16 },
}
local data = { documentId = "test", root = {
    name = "Card",
    type = "FRAME",
    id = "frame",
    width = 420,
    height = 300,
    children = { title },
} }
commit(plan(data))
local root = starter.Card.Card
local old = root.Title
local originalCorner = old.UICorner
old:SetAttribute("Note", "retained")
old:AddTag("Caption")
local roots = { starter }
local function apply(p, item)
    return convert.apply(p, { item or old }, roots)
end
local function review(target, replace)
    return convert.plan(old, target, replace, roots)
end
local function blocked(target)
    local n = commits
    assert(not pcall(review, target or "TextButton", true))
    assert(old.Parent == root and originalCorner.Parent == old and n == commits)
end
blocked("Script")
blocked("Frame")
local custom = roblox.Instance.new("LocalScript")
custom.Parent = old
blocked()
local preview = review("TextButton", false)
local copy = apply(preview)
assert(commits == 1 and copy.Parent == root and copy.Name == "Title (TextButton)" and not copy.Visible)
assert(copy.Text == "Original" and not copy:GetAttribute("FigRoId") and not copy.UICorner:GetAttribute("FigRoId"))
assert(
    not copy:HasTag("Caption")
        and not copy:GetAttribute("Note")
        and not copy:FindFirstChildWhichIsA("LuaSourceContainer")
)
assert(copy.UICorner.BottomRightRadius == originalCorner.BottomRightRadius)
assert(custom.Parent == old)
custom:Destroy()
local pointer = roblox.Instance.new("ObjectValue")
pointer.Value = old
pointer.Parent = starter
blocked()
pointer:Destroy()
copy.NextSelectionDown = old
blocked()
copy.NextSelectionDown = nil
old:SetAttribute("FigRoLocked", true)
blocked()
old:SetAttribute("FigRoLocked", nil)
local reviewed = review("TextButton", true)
old.Text = "Edited"
assert(not pcall(apply, reviewed))
old.Text = "Original"
old:SetAttribute("Note", "new")
assert(not pcall(apply, reviewed))
old:SetAttribute("Note", "retained")
local hidden = review("TextButton", false)
copy.Name = "Rename"
assert(not pcall(apply, hidden))
local approve = review("TextButton", true)
fail = true
assert(not pcall(apply, approve))
assert(old.Parent == root and originalCorner.Parent == old and cancels == 1 and commits == 1)
fail = false
local new = apply(approve)
assert(commits == 2 and new.Parent == root and not old.Parent and originalCorner.Parent == new)
assert(new.Text == "Original" and new:GetAttribute("Note") == "retained" and new:HasTag("Caption"))
assert(new:GetAttribute("FigRoId") == "layer:title" and new.UICorner == originalCorner)
assert(not pcall(plan, data))
title.robloxClass = "TextButton"
assert(#plan(data).changes == 0)
title.characters = "Next"
commit(plan(data))
assert(new.Text == "Next" and #plan(data).changes == 0)
local img = roblox.Instance.new("ImageLabel")
img.Image = "rbxassetid://453&version=2"
img.ImageRectOffset = roblox.Vector2.new(20, 10)
img.ImageRectSize = roblox.Vector2.new(64, 64)
img.Parent = root
local imagePlan = convert.plan(img, "ImageButton", true, roots)
local second = apply(imagePlan, img)
assert(
    second.Image == img.Image
        and second.ImageRectOffset == img.ImageRectOffset
        and second.ImageRectSize == img.ImageRectSize
)
assert(not pcall(convert.plan, second, "TextButton", true, roots))
local clean = visual.make(visual.capture(root).root, nil, true)
assert(not clean:GetAttribute("FigRoBase") and clean.Title.ClassName == "TextButton")
print(
    "Conversion preserved child identity, tags, import links and versioned sprite rectangles, isolated copies and blocked unsafe or stale replacements"
)
