local fs = require("@lune/fs")
local luau = require("@lune/luau")
local roblox = require("@lune/roblox")
local source = fs.readFile("roblox-plugin/FigRoImporter.lua")
local first = assert(source:find("local allowedClasses =", 1, true))
local stop = assert(source:find("local function palette", first, true))
local env = table.clone(roblox)
env.StarterGui = roblox.Instance.new("StarterGui")
local running, inUse, failFinish = false, false, false
local commits, cancels = 0, 0
env.RunService = {
    IsRunning = function()
        return running
    end,
}
env.ChangeHistoryService = {
    TryBeginRecording = function()
        if not inUse then
            return "one"
        end
    end,
    FinishRecording = function(_, ticket, operation)
        assert(ticket == "one")
        if operation == roblox.Enum.FinishRecordingOperation.Commit then
            if failFinish then
                error("recording not available")
            end
            commits += 1
        else
            assert(operation == roblox.Enum.FinishRecordingOperation.Cancel)
            cancels += 1
        end
    end,
}
local edit = luau.load(
    "local positionMode\n" .. source:sub(first, stop - 1) .. "\nreturn StudioEdit",
    { environment = env, injectGlobals = true }
)()
local function add(class, parent)
    local obj = roblox.Instance.new(class)
    obj.Parent = parent
    return obj
end
local screen = add("ScreenGui", env.StarterGui)
local frame = add("Frame", screen)
local function rect(x, y, w, h)
    local item = add("TextButton", frame)
    item.Position = roblox.UDim2.fromOffset(x, y)
    item.Size = roblox.UDim2.fromOffset(w, h)
    return item
end
local function span(u, n)
    return u.Scale * n + u.Offset
end
local function metrics(item)
    local w, h = span(item.Size.X, 400), span(item.Size.Y, 200)
    local x, y =
        span(item.Position.X, 400) - item.AnchorPoint.X * w, span(item.Position.Y, 200) - item.AnchorPoint.Y * h
    return { parentW = 400, parentH = 200, w = w, h = h, x = x, y = y, factor = 1, unit = 1 }
end
local function near(x, y)
    assert(math.abs(x - y) < 0.005, tostring(x) .. " not near " .. tostring(y))
end
local function apply(list, cmd)
    return edit.apply(edit.capture(list), cmd, list, metrics)
end
local function blocked(list, cmd)
    local n = commits
    assert(not pcall(apply, list, cmd or { action = "nudge", x = 1, y = 0 }))
    assert(n == commits)
end
local a, b, c = rect(10, 15, 80, 40), rect(130, 50, 50, 60), rect(320, 100, 40, 60)
a:SetAttribute("FigRoBase", "untouched")
local function anchor()
    return { action = "anchor", x = 0.5, y = 1 }
end
apply({ a }, anchor())
assert(a.Position.X.Offset == 50 and a.Position.Y.Offset == 55 and commits == 1)
near(metrics(a).x, 10)
near(metrics(a).y, 15)
apply({ a }, anchor())
assert(commits == 1)
apply({ a, b, c }, { action = "nudge", x = -8, y = 4 })
assert(metrics(a).x == 2 and metrics(b).y == 54 and metrics(c).x == 312 and commits == 2)
apply({ a, b, c }, { action = "position", x = 25, y = 30 })
assert(metrics(a).x == 25 and metrics(a).y == 30 and metrics(b).x == 145 and metrics(c).x == 335)
apply({ c, b, a }, { action = "distribute", axis = "x" })
near(metrics(b).x, 195)
local gap1 = metrics(b).x - metrics(a).x - metrics(a).w
local gap2 = metrics(c).x - metrics(b).x - metrics(b).w
near(gap1, gap2)
apply({ a, b, c }, { action = "align", group = true, axis = "y", value = 1 })
near(metrics(a).y + 40, metrics(c).y + 60)
near(metrics(b).y, metrics(c).y)
apply({ a, b, c }, { action = "align", axis = "x", value = 0.5 })
for _, o in ipairs({ a, b, c }) do
    near(metrics(o).x + metrics(o).w / 2, 200)
end
blocked({ a, b, c }, { action = "distribute", axis = "x" })
local old = metrics(a)
apply({ a }, { action = "units", mode = "scale", target = "both" })
assert(a.Position.X.Offset == 0 and a.Size.Y.Offset == 0)
near(metrics(a).x, old.x)
near(metrics(a).h, old.h)
apply({ a }, { action = "resize", w = 120, proportional = true })
near(metrics(a).w, 120)
near(metrics(a).h, 60)
apply({ a }, { action = "units", mode = "pixels", target = "size" })
assert(a.Size.X.Offset == 120 and a.Size.Y.Offset == 60 and a.Position.X.Scale ~= 0)
assert(a:GetAttribute("FigRoBase") == "untouched")
blocked({ a }, { action = "resize", w = -1 })
blocked({ a }, { action = "resize", w = 120, h = 140, proportional = true })
blocked({ b }, { action = "anchor", x = 0 / 0, y = 2 })
blocked({ a, b }, { action = "distribute", axis = "x" })
blocked({ a, frame })
blocked({ screen })
blocked({ a, a })
blocked({})
local oldView = edit.capture({ a })
assert(not pcall(edit.verify, oldView, { b }))
a.Name = "New"
assert(not pcall(edit.verify, oldView, { a }))
oldView = edit.capture({ a })
a.Size = roblox.UDim2.fromOffset(200, 100)
assert(not pcall(edit.verify, oldView, { a }))
local start = a.Position
b:SetAttribute("FigRoLocked", true)
blocked({ a, b })
assert(a.Position == start)
b:SetAttribute("FigRoLocked", nil)
local list = add("UIListLayout", frame)
blocked({ b })
list:Destroy()
local constraint = add("UIAspectRatioConstraint", a)
blocked({ a }, { action = "resize", w = 120 })
constraint:Destroy()
inUse = true
blocked({ a })
inUse = false
running = true
blocked({ a })
running = false
failFinish = true
local previous = b.Position
blocked({ a, b })
assert(cancels == 1 and start == a.Position and previous == b.Position)
print(
    "Editing passed anchors, parent and group alignment, distribution, unit conversion, sizing, stale inputs, locks and rollback"
)
