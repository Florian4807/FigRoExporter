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
    local obj = { ClassName = class, children = {}, events = {}, MouseButton1Click = signal() }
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
    defer = function(fn)
        fn()
    end,
}
env.MAX_NODES = 5000
env.VERSION = "test"
env.IS_LOCAL = true
env.SAMPLE_LAYOUTS = assert(source:match("local SAMPLE_LAYOUTS = %[%=%=%[(.-)%]%=%=%]"))
env.StarterGui = roblox.Instance.new("StarterGui")
env.RunService = {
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
        .. source:sub(panel, last - 1)
        .. "\nreturn makePanel",
    { environment = env, injectGlobals = true }
)()
local host = widget("Host")
host.AbsoluteSize = roblox.Vector2.new(388, 626)
local controller = create(host, false, function()
    return true
end)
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
click("ReviewPaste")
assert(get("Notice").Text:find("incomplete"))
click("ClearPaste")
assert(pasteField().Text == "")
-- Emulate the Text signal raised by the engine after assigning an empty string.
pasteField().events.Text.fire()
assert(get("Notice").Visible == false and get("ClearPaste").Visible == false)
click("Shop")
assert(recordings == 0 and get("Apply").Text == "Create Item shop")
click("Apply")
local root = env.StarterGui["Item shop"]["Item shop"]
local price = root["Speed tonic"].Buy.Price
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
controller.destroy()
assert(#host.children == 0)
print("Dock callbacks passed conflict choices, stale edits, paste recovery, resizing, themes and repeat imports")
