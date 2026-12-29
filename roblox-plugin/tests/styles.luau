local fs = require("@lune/fs")
local roblox = require("@lune/roblox")
local luau = require("@lune/luau")
local serde = require("@lune/serde")
local source = fs.readFile("roblox-plugin/FigRoImporter.lua")
local first = assert(source:find("local allowedClasses =", 1, true))
local stop = assert(source:find("local function palette", first, true))
local env = table.clone(roblox)
env.StarterGui = roblox.Instance.new("StarterGui")
env.pool = {}
env.MAX_NODES = 5000
env.HttpService = {
    JSONEncode = function(_, obj)
        return serde.encode("json", obj)
    end,
    JSONDecode = function(_, text)
        return serde.decode("json", text)
    end,
}
local plan, commit, sameReview, format = luau.load(
    "local positionMode\n"
        .. source:sub(first, stop - 1)
        .. "\nreturn planImport,commitChanges,sameReview,reviewValue",
    { environment = env, injectGlobals = true }
)()

local function near(actual, expected)
    assert(math.abs(actual - expected) < 0.00001, ("wanted %.6f, got %.6f"):format(expected, actual))
end
local function readOnly(data)
    local result = plan(data)
    assert(
        #result.changes == 0 and #result.conflicts == 0 and result.edited == 0 and result.added == 0,
        "Unexpected repeat write"
    )
    return result
end
local function roundTrip(screen)
    local saved = roblox.serializeModel({ screen })
    local copy = roblox.deserializeModel(saved)[1]
    screen:Destroy()
    copy.Parent = env.StarterGui
    return copy
end
local function reject(data, reason)
    local ok, message = pcall(plan, data)
    assert(not ok and tostring(message):find(reason, 1, true), tostring(message))
end

local function layout(name)
    return serde.decode("json", fs.readFile("samples/layouts/" .. name .. ".figro.json"))
end
local blue, gold = layout("Level up"), layout("Level up v2")
local initial = plan(blue)
assert(initial.added == 72 and #initial.additions == 72)
commit(initial)
local screen = env.StarterGui["Level up"]
local frame = screen["Level up"]
local b = frame.Continue

assert(b.ClassName == "TextButton" and b.Action.Text == "Continue")
assert(frame.Headline.RichText and frame.Headline.Text == "Level up!" and frame.Headline.TextScaled)
assert(frame["Level badge"].Rank.RichText and not frame.Unlock.RichText)
local ring = frame["Level badge"]["Fine line"]
assert(ring.UIStroke.LineJoinMode.Name == "Round" and ring.UIStroke.BorderStrokePosition.Name == "Inner")
local corner, stroke, gradient, title = b.UICorner, b.UIStroke, b.UIGradient, frame.Headline.UIGradient
assert(stroke.Enabled and stroke.BorderStrokePosition.Name == "Inner" and stroke.ApplyStrokeMode.Name == "Border")
assert(gradient.Enabled and title.Enabled and stroke.UIGradient.Enabled)
near(stroke.Thickness, 3 / 84)
near(corner.TopLeftRadius.Scale, 30 / 84)
near(corner.TopRightRadius.Scale, 10 / 84)
near(corner.BottomRightRadius.Scale, 30 / 84)
near(corner.BottomLeftRadius.Scale, 10 / 84)
assert(#readOnly(blue).notes == 0)

local revision = plan(gold)
assert(revision.edited == 6 and #revision.updates == 6 and #revision.changes > 0)
local skip = {}
for _, row in revision.updates do
    if row.field == "CornerRadius" then
        assert(
            format(row.before)
                == "Top left 35.71%  /  Top right 11.9%  /  Bottom right 35.71%  /  Bottom left 11.9%"
        )
        skip[row.key] = true
    end
end
local partial = plan(gold, skip)
assert(partial.edited == 5 and partial.skipped == 1 and sameReview(revision, partial))
corner.BottomLeftRadius = roblox.UDim.new(0.25, 0)
stroke.UIGradient.Offset = roblox.Vector2.new(0.04, 0)
b.Name = "ClaimTrail"
b:SetAttribute("ScriptBinding", "Aurora")
local script = roblox.Instance.new("LocalScript")
script.Parent = b
local reference = roblox.Instance.new("ObjectValue")
reference.Name = "ButtonFill"
reference.Value = gradient
reference.Parent = screen
local changed = plan(gold)
assert(not sameReview(revision, changed))
assert(changed.edited == 4 and changed.deferred == 2 and #changed.notes == 1)
local keep, use = {}, {}
for _, item in changed.conflicts do
    keep[item.key] = "studio"
    use[item.key] = "figma"
    if item.field == "Enabled" then
        assert(item.hint and item.hint:find("edited gradient", 1, true))
    else
        assert(item.field == "CornerRadius" and item.values[1].before.corners[4].Scale == 0.25)
    end
end
commit(changed)
assert(stroke.Enabled and not gradient.Enabled and not title.Enabled)
assert(b.BackgroundColor3:ToHex():lower() == "ffda7d" and frame.Headline.TextColor3:ToHex():lower() == "fae8ae")
assert(corner.BottomLeftRadius.Scale == 0.25 and plan(gold).deferred == 2)
local accept = plan(gold, nil, use)
assert(accept.replaced == 2 and accept.edited == 2)
commit(accept)
assert(not stroke.Enabled and corner.BottomLeftRadius.Scale == 0 and corner.TopLeftRadius.Scale == 0)
near(stroke.UIGradient.Offset.X, 0.04)
assert(b == frame.ClaimTrail and script.Parent == b and b:GetAttribute("ScriptBinding") == "Aurora")
assert(
    reference.Value == gradient
        and b.UICorner == corner
        and b.UIStroke == stroke
        and frame.Headline.UIGradient == title
)
assert(#readOnly(gold).notes == 1)
local restore = plan(blue)
assert(restore.edited == 6 and #restore.conflicts == 0)
commit(restore)
assert(stroke.Enabled and gradient.Enabled and title.Enabled)
near(corner.BottomLeftRadius.Scale, 10 / 84)
near(stroke.UIGradient.Offset.X, 0.04)
corner.BottomLeftRadius = roblox.UDim.new(0.25, 0)
local saved = plan(gold, nil, keep)
assert(saved.remembered == 2 and saved.edited == 4)
commit(saved)
screen = roundTrip(screen)
frame = screen["Level up"]
b = frame.ClaimTrail
assert(screen.ButtonFill.Value == b.UIGradient and b:FindFirstChildOfClass("LocalScript"))
assert(b.UIStroke.Enabled and b.UICorner.BottomLeftRadius.Scale == 0.25)
assert(#readOnly(gold).notes == 3)

-- A deleted layer's modifiers stay exactly as they were. A deleted modifier
-- also stays absent when the design is later restored.
local absent = layout("Level up v2")
table.remove(absent.root.children)
readOnly(absent)
assert(b.UIStroke.Enabled and b.UICorner.BottomLeftRadius.Scale == 0.25)
frame.Headline.UIGradient:Destroy()
local changedAgain = plan(blue)
assert(#changedAgain.conflicts == 1 and changedAgain.conflicts[1].field == "CornerRadius")
commit(plan(blue, nil, keep))
assert(not frame.Headline:FindFirstChild("UIGradient"))
readOnly(blue)
screen:Destroy()

-- Treat previously untracked fields as their old defaults. Do not silently
-- change the user's gradient offset, even when its border is disabled.
local shop = layout("Item shop")
commit(plan(shop))
local shopScreen = env.StarterGui["Item shop"]
local downgraded = 0
for _, child in shopScreen:GetDescendants() do
    if child:IsA("UIGradient") or child:IsA("UIStroke") then
        local base = serde.decode("json", child:GetAttribute("FigRoBase"))
        base.Enabled = nil
        base.BorderStrokePosition = nil
        base.Offset = nil
        base.Scale = nil
        child:SetAttribute("FigRoBase", serde.encode("json", base))
        downgraded += 1
    end
end
assert(downgraded > 0 and #readOnly(shop).notes == 0)
local shopGradient = shopScreen["Item shop"].UIGradient
shopGradient.Offset = roblox.Vector2.new(0.17, 0.32)
assert(#readOnly(shop).notes == 1)
shopScreen:Destroy()

-- Keep color and alpha gradients editable, including transparent first
-- stops, translations, non-square canvases and repeated edges.
local fill = {
    type = "GRADIENT_LINEAR",
    opacity = 0.4,
    gradientTransform = { { 1, 0, 0 }, { 0, 1, 0 } },
    gradientStops = {
        { position = 0, color = { r = 1, g = 0, b = 0, a = 0 } },
        {
            position = 1,
            color = { r = 0, g = 0, b = 1, a = 1 },
        },
    },
}
local text = {
    name = "Label",
    id = "2",
    type = "TEXT",
    width = 200,
    height = 60,
    characters = "LEVEL UP",
    children = {},
    textColor = { fill },
}
local root = {
    name = "Test",
    id = "1",
    type = "FRAME",
    width = 300,
    height = 180,
    children = { text },
    fills = { fill },
    strokes = { fill },
    strokeWeight = 2,
    cornerRadius = 18,
}
local data = { documentId = "temporary", root = root }
commit(plan(data))
local target = env.StarterGui.Test.Test

local white = roblox.Color3.new(1, 1, 1)
assert(target.Label.TextColor3 == white and target.BackgroundColor3 == white)
near(target.Label.TextTransparency, 0.6)
near(target.BackgroundTransparency, 0.6)
near(target.UIStroke.Transparency, 0.6)
local g = target.UIGradient
assert(g.Transparency.Keypoints[1].Value == 1 and g.Transparency.Keypoints[2].Value == 0)
near(g.Rotation, 0)
near(g.Scale, 1)
assert(g.Offset == roblox.Vector2.zero)
fill.gradientTransform = { { 1, 0.6, -0.1 }, { 0, 1, 0 } }
commit(plan(data))
near(g.Rotation, 45)
near(g.Scale, 5 / 6)
near(g.Offset.X, -0.2 / 1.36)
near(g.Offset.Y, -0.12 / 1.36)
fill.gradientTransform = { { -2, 0, 1.75 }, { 0, 1, 0 } }
commit(plan(data))
near(g.Rotation, 180)
near(g.Scale, 0.5)
near(g.Offset.X, 0.125)
near(g.Offset.Y, 0)
local function point(t, r, a)
    return { position = t, color = { r = r, g = 0, b = 0, a = a } }
end
fill.gradientStops = { point(0.2, 0, 0), point(0.6, 0, 1), point(0.6, 1, 1), point(0.8, 1, 1) }
commit(plan(data))
local keys = g.Color.Keypoints
assert(#keys == 6 and keys[1].Time == 0 and keys[6].Time == 1)
near(keys[3].Time, 0.6)
near(keys[4].Time, 0.6)
assert(keys[3].Value.R == 0 and keys[4].Value.R == 1)
fill.gradientStops = {}
for i = 1, 41 do
    table.insert(fill.gradientStops, point(i / 42, if i == 12 then 1 else 0, if i == 33 then 0 else 1))
end
commit(plan(data))
keys = g.Color.Keypoints
assert(#keys <= 20 and #keys == #g.Transparency.Keypoints and keys[1].Time == 0 and keys[#keys].Time == 1)
local red, transparent = false, false
for i, k in keys do
    if k.Value.R == 1 then
        red = true
    end
    if g.Transparency.Keypoints[i].Value == 1 then
        transparent = true
    end
end
assert(red and transparent)
readOnly(data)

-- Invalid input must fail during detached staging.
for _, bad in
    { {}, { point(0.8, 0, 0), point(0.2, 1, 0) }, { point(0, 2, 0) }, { point(0.5, 0, -0.1) }, { point(2, 0, 1) } }
do
    fill.gradientStops = bad
    reject(data, "Invalid gradient stops")
end
fill.gradientStops = { point(0.5, 1, 1) }
fill.gradientTransform = { { 0, 0, 0 } }
reject(data, "Invalid gradient direction")
fill.gradientTransform = { { "a", 0, 0 } }
reject(data, "Invalid gradient transform")
fill.gradientTransform = nil
root.cornerRadii = { 1, 2, 3, 4 }
reject(data, "Invalid corners")
root.cornerRadius = nil
root.cornerRadii = { 1, -1, 0, 0 }
reject(data, "Invalid corner radius")
root.cornerRadii = nil
root.strokeAlign = "outer"
reject(data, "Invalid stroke alignment")
assert(target.UIGradient == g and #g.Color.Keypoints == #keys)
root.strokeAlign = "CENTER"
commit(plan(data))
assert(target.UIStroke.BorderStrokePosition.Name == "Center")
assert(#g.Color.Keypoints == 3 and g.Color.Keypoints[1].Value.R == 1)
readOnly(data)

-- A local, unlinked gradient can be added under a managed border after
-- review. Detect the change before applying a previously selected update.
local solid = { { type = "SOLID", color = { r = 0, g = 1, b = 0 } } }
root.fills, root.strokes, text.textColor = solid, solid, solid
commit(plan(data))
assert(not g.Enabled and not target.UIStroke.UIGradient.Enabled and not target.Label.UIGradient.Enabled)
target.UIStroke.UIGradient:Destroy()
root.strokes = nil
local removal = plan(data)
assert(removal.edited == 1 and #removal.conflicts == 0)
local custom = roblox.Instance.new("UIGradient")
custom.Name = "Local"
custom.Parent = target.UIStroke
local guarded = plan(data)
assert(not sameReview(removal, guarded) and guarded.edited == 0 and guarded.deferred == 1)
assert(guarded.conflicts[1].hint:find("gradient"))
custom.Rotation = 40
assert(not sameReview(guarded, plan(data)))
target.UIStroke:SetAttribute("FigRoLocked", true)
assert(#readOnly(data).notes == 1 and target.UIStroke.Enabled)
target.UIStroke:SetAttribute("FigRoLocked", nil)
custom:Destroy()
target.UIStroke.Thickness = 0.3
assert(plan(data).conflicts[1].hint:find("effect"))
local standalone = roblox.Instance.new("UIStroke")
standalone.Parent = target.Label
commit(plan(data))
assert(standalone.Enabled and target.UIStroke.Enabled)
print(
    "Style updates passed gradient geometry, alpha, mixed corners, reactivation, locks, revision choices and saved history"
)
