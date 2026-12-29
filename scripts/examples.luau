-- Produce small, editable projects from the same engine as the Studio plugin.
local fs = require("@lune/fs")
local luau = require("@lune/luau")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")
local source = fs.readFile("roblox-plugin/FigRoImporter.lua")
local first = assert(source:find("local allowedClasses =", 1, true))
local stop = assert(source:find("-- End import engine", first, true))
local env = table.clone(roblox)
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
if not fs.isDir("dist/generated") then
    fs.writeDir("dist/generated")
end
local revisions = { ["Item shop"] = 4, ["Level up"] = 6 }
for _, name in ipairs({ "Item shop", "Daily quests", "Level up" }) do
    local place = roblox.Instance.new("DataModel")
    env.StarterGui = place:GetService("StarterGui")
    -- A place with no Lighting service inherits Compatibility on its first
    -- Studio save and triggers a migration dialog when reopened. Only set
    -- these serialized defaults on new example files.
    local lighting = place:GetService("Lighting")
    lighting.Technology = roblox.Enum.Technology.Voxel
    lighting.LightingStyle = roblox.Enum.LightingStyle.Soft
    lighting.PrioritizeLightingQuality = false
    lighting.GlobalShadows = false
    lighting.Brightness = 1
    local compile = luau.load(
        "local positionMode\n" .. source:sub(first, stop - 1) .. "\nreturn planImport,commitChanges",
        { environment = env, injectGlobals = true }
    )
    local plan, commit = compile()
    local data = serde.decode("json", fs.readFile("samples/layouts/" .. name .. ".figro.json"))
    commit(plan(data))
    local bytes = roblox.serializePlace(place)
    local restored = roblox.deserializePlace(bytes)
    local savedLight = assert(restored:FindFirstChildOfClass("Lighting"))
    assert(savedLight.Technology == roblox.Enum.Technology.Voxel)
    assert(savedLight.LightingStyle == roblox.Enum.LightingStyle.Soft and not savedLight.PrioritizeLightingQuality)
    assert(savedLight.Brightness == 1 and not savedLight.GlobalShadows)
    local screen = restored:GetService("StarterGui"):FindFirstChild(name)
    assert(screen and screen:IsA("ScreenGui") and screen:GetAttribute("FigRoSource"))
    assert(#screen:GetDescendants() > 20)
    for _, item in ipairs(restored:GetDescendants()) do
        assert(not item:IsA("LuaSourceContainer"))
    end
    env.StarterGui = restored:GetService("StarterGui")
    local restoredPlan = luau.load(
        "local positionMode\n" .. source:sub(first, stop - 1) .. "\nreturn planImport",
        { environment = env, injectGlobals = true }
    )()
    local unchanged = restoredPlan(data)
    assert(#unchanged.changes == 0 and #unchanged.notes == 0, "A saved sample changed after reload")
    if revisions[name] then
        local revised =
            restoredPlan(serde.decode("json", fs.readFile("samples/layouts/" .. name .. " v2.figro.json")))
        assert(revised.edited == revisions[name] and #revised.notes == 0 and #revised.conflicts == 0)
    end
    fs.writeFile("dist/generated/" .. name .. ".rbxl", bytes)
end
print("Created and reopened three script-free sample places")
