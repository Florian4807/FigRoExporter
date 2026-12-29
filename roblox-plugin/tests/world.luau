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
local World, plan, commit, Edit = luau.load(
    "local positionMode\n" .. source:sub(start, stop - 1) .. "\nreturn WorldUI,planImport,commitChanges,StudioEdit",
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
local data = {
    documentId = "test",
    root = {
        name = "Card",
        type = "FRAME",
        id = "frame",
        width = 420,
        height = 300,
        children = { title },
    },
}
commit(plan(data))

local screen = starter.Card
local layer = screen.Card
local original = layer.Title
local file = roblox.Instance.new("LocalScript")
file.Parent = original
original:SetAttribute("Test", "Never copied")
original:AddTag("GameAction")
local space = roblox.Instance.new("Workspace")
local camera = roblox.Instance.new("Camera")
camera.CFrame = roblox.CFrame.new(7, 8, 10)
camera.FieldOfView = 70
camera.ViewportSize = roblox.Vector2.new(1200, 600)
camera.Parent = space
space.CurrentCamera = camera
local wall = roblox.Instance.new("Part")
wall.Size = roblox.Vector3.new(12, 6, 3)
wall.Name = "Display"
wall.Anchored = true
wall.CFrame = roblox.CFrame.new(1, 2, 3)
wall.Parent = space
local view = Edit.capture({ wall, screen })
local function review(options)
    return World.plan(view, options, space)
end
local function apply(r)
    return World.apply(r, { screen, wall })
end
local settings = World.draft(view, 420, 300)
assert(settings.width == "420" and settings.offset == "4")
assert(not World.selection(Edit.capture({ screen, original })))
assert(not World.selection(Edit.capture({ wall })))
local faces = {
    Front = { 600, 300 },
    Back = { 600, 300 },
    Top = { 1200, 300 },
    Bottom = { 1200, 300 },
    Left = {
        420,
        840,
    },
    Right = {
        420,
        840,
    },
}
for _, face in ipairs(World.faces) do
    settings.face = face
    local p = review(settings)
    assert(p.capture.skipped == 1 and p.capture.unsupported == "LocalScript")
    assert(p.canvas == roblox.Vector2.new(unpack(faces[face])))
    local count = commits
    local result = apply(p)
    assert(commits == count + 1)
    assert(result.Face == roblox.Enum.NormalId[face] and result.CanvasSize == p.canvas)
    assert(result.Parent == starter and result.Adornee == wall)
    assert(result.SizingMode == roblox.Enum.SurfaceGuiSizingMode.FixedSize)
    local copy = result.Design.Card.Title
    assert(copy.Text == "Original" and copy.UICorner and not copy:FindFirstChildOfClass("LocalScript"))
    assert(
        next(copy:GetAttributes()) == nil
            and #copy:GetTags() == 0
            and layer.Title == original
            and file.Parent == original
    )
    assert(not pcall(review, settings))
    result:Destroy()
end
assert(#wall:GetChildren() == 0)
assert(not pcall(World.apply, review(settings), { screen }))
local stale = review(settings)
original.Text = "updated"
assert(not pcall(apply, stale))
original.Text = "Original"
wall.CFrame = roblox.CFrame.new(2, 3, 4)
assert(not pcall(apply, stale))
wall.Locked = true
assert(not pcall(review, settings))
wall.Locked = false
layer:SetAttribute("FigRoLocked", true)
assert(not pcall(review, settings))
layer:SetAttribute("FigRoLocked", nil)
for field, value in pairs({ width = "NaN", height = "0.1", mode = "side", face = "Middle", mount = "workspace" }) do
    local options = table.clone(settings)
    options[field] = value
    assert(not pcall(review, options))
end
settings.mode = "billboard"
settings.mount = "part"
settings.offset = "2.5"
settings.pixels = "210"
settings.onTop = true
settings.distance = "45"
local b = apply(review(settings))
assert(b.Parent == wall and b:IsA("BillboardGui") and b.AlwaysOnTop)
assert(b.Size == roblox.UDim2.fromOffset(210, 150) and b.Design.UIScale.Scale == 0.5)
assert(b.StudsOffsetWorldSpace.Y == 2.5 and b.MaxDistance == 45)
assert(not pcall(review, settings))
b:Destroy()
settings.mode = "surface"
local attached = apply(review(settings))
assert(attached.Parent == wall)
settings.mount = "player"
assert(not pcall(review, settings))
attached:Destroy()
assert(commits == 8 and cancels == 0)
local single = Edit.capture({ original })
local draft = World.draft(single, 300, 44)
local new = World.plan(single, draft, space)
local planned = new.transform
camera.CFrame = roblox.CFrame.new(0, 0, 0)
local sign = World.apply(new, { original })
local part = sign.Adornee
-- Studio and Lune normalize axis-aligned rotations as the part is written.
assert(
    (part.CFrame.Position - planned.Position).Magnitude < 1e-5
        and (part.CFrame.LookVector - planned.LookVector).Magnitude < 1e-5
        and (part.CFrame.UpVector - planned.UpVector).Magnitude < 1e-5
)
assert(part.Anchored and not part.CanTouch and not part.CanCollide and part.CanQuery)
assert(sign.Face == roblox.Enum.NormalId.Front and sign.Parent == starter and part.Parent == space)
assert(sign.Design.Title.Size == roblox.UDim2.fromScale(1, 1) and sign.Design.Title.Visible)
assert(part.Size.X == 8 and math.abs(part.Size.Y - 8 * 44 / 300) < 0.001 and part.CFrame.LookVector.Z > 0.99)
draft.mode = "billboard"
draft.mount = "part"
local marker = World.apply(World.plan(single, draft, space), single.items)
assert(marker.Parent.Transparency == 1 and marker.Parent.Anchored)
local saved = #space:GetChildren()
local uiCount = #starter:GetChildren()
fail = true
draft.mount = "player"
assert(not pcall(World.apply, World.plan(single, draft, space), single.items))
assert(#space:GetChildren() == saved and #starter:GetChildren() == uiCount and cancels == 1 and commits == 10)
assert(not pcall(apply, review(settings)))
assert(wall.Parent == space and #wall:GetChildren() == 0 and cancels == 2)
print(
    "World displays fit six faces, reject occupied or stale placements, preserve private branches and roll back new signs"
)
