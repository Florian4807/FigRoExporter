local fs = require("@lune/fs")
local luau = require("@lune/luau")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")
local source = fs.readFile("roblox-plugin/FigRoImporter.lua")
local first = assert(source:find("local allowedClasses =", 1, true))
local stop = assert(source:find("local function palette", first, true))
local env = table.clone(roblox)
env.VERSION = "test"
env.StarterGui = roblox.Instance.new("StarterGui")
env.pool = {}
env.MAX_NODES = 5000
env.HttpService = {
    JSONDecode = function(_, s)
        return serde.decode("json", s)
    end,
    JSONEncode = function(_, t)
        return serde.encode("json", t)
    end,
}
local history, plan, commit, collect, bindings = luau.load(
    "local positionMode\n"
        .. source:sub(first, stop - 1)
        .. "\nreturn ImportHistory,planImport,commitChanges,collectArtwork,artworkBindings",
    { environment = env, injectGlobals = true }
)()
local disk = nil
local writes = 0
local store = {
    write = function(v)
        disk = v
        writes += 1
    end,
    read = function()
        return disk
    end,
    encode = function(v)
        return "!" .. v
    end,
    decode = function(v)
        return v:sub(2)
    end,
}
local h = history.open(store)
assert(not h.remember and #h.items == 0)
local view = { title = "Screen created", receipt = "Updated 2 objects", summary = "2 new objects" }
local original = serde.decode("json", fs.readFile("samples/layouts/Level up.figro.json"))
original.secret = "hidden metadata"
original.root.notes = "hidden notes"
original.root.children[1].nested = { apiKey = "hidden field" }
original.root.children[1].imageFileName = "hidden paths"
commit(plan(original))
local function add(source, art)
    return history.add(h, { from = "ZIP", data = source, art = art }, view)
end
assert(add(original))
assert(disk == nil and writes == 0)
assert(h.items[1].payload and not h.items[1].payload:find("hidden", 1, true))
local same = history.input(h.items[1])
assert(#plan(same).changes == 0)
assert(history.remember(h, true) and writes == 1)
local reopened = history.open(store)
assert(reopened.remember and #reopened.items == 1 and not reopened.paused)
local data = history.input(reopened.items[1])
assert(#plan(data).changes == 0)
local key = "fr123456789abcdef123456789"
local function image(id)
    return {
        id = id,
        name = id,
        width = 30,
        height = 30,
        children = {},
        type = "VECTOR",
        robloxClass = "ImageLabel",
        isImage = true,
        assetId = key,
    }
end
local sample = {
    root = {
        name = "Icons",
        type = "FRAME",
        id = "icons",
        width = 300,
        height = 125,
        children = {
            image("first"),
            image("second"),
        },
    },
    documentId = "native",
}
local art = collect(sample)
art.rows[1].text = "123&version=3"
art.rows[1].overrides.second = "456&version=4"
assert(add(sample, art))
local saved = history.open(store)
local replay, images = history.input(saved.items[1])
local previous = collect(replay)
previous.rows[1].text = "100&version=5"
history.applyImages(previous, images)
local using, count = bindings(previous)
assert(
    count == 1
        and using.byLayer.first == "rbxassetid://123&version=3"
        and using.byLayer.second == "rbxassetid://456&version=4"
)
images["layer:first"] = "invalid"
assert(not pcall(history.applyImages, collect(replay), images))
assert(not env.StarterGui:FindFirstChild("Icons"))
local firstPlan = plan(replay, nil, nil, using)
assert(firstPlan.staged.Icons.first.Image == "rbxassetid://123&version=3")
commit(firstPlan)
assert(#plan(replay, nil, nil, using).changes == 0)
local entry = saved.items[1]
entry.payload = "bad copy"
assert(not pcall(history.input, entry))
local prior = disk
assert(not history.remove(reopened, 1) and reopened.paused and disk == prior)
assert(not history.remember(reopened, true))
h = history.open(store)
assert(history.remove(h, 1) and #history.open(store).items == 1)
assert(history.remember(h, false) and disk == "" and #h.items == 1)
assert(#history.open(store).items == 0)
for i = 1, 15 do
    sample.root.name = "Panel " .. i
    assert(add(sample, art))
end
assert(#h.items == 12 and h.items[1].name == "Panel 15" and h.items[12].name == "Panel 4")
local bad = table.clone(h.items[1])
bad.source = "different"
assert(not pcall(history.input, bad))
local giant = {
    documentId = "large",
    root = {
        name = "Large",
        id = "l",
        type = "TEXT",
        width = 30,
        height = 20,
        children = {},
        characters = string.rep("A", 270000),
    },
}
assert(add(giant) and not h.items[1].payload and h.items[1].summary)
assert(not pcall(history.input, h.items[1]))
giant.root.characters = string.rep("B", 240000)
for i = 1, 5 do
    assert(add(giant))
end
assert(h.items[4].payload and not h.items[5].payload)
history.remove(h)
assert(#h.items == 0)
disk = "invalid"
local broken = history.open(store)
assert(broken.paused and #broken.items == 0)
assert(not history.add(broken, { data = sample, art = art, from = "Clipboard" }, view))
assert(disk == "invalid" and #broken.items == 1)
assert(history.remember(broken, false) and disk == "")
local ignored = history.open({
    read = function()
        return nil
    end,
    write = function() end,
    encode = store.encode,
})
assert(not history.remember(ignored, true) and ignored.paused)
local denied = history.open({
    read = function()
        error("denied")
    end,
})
assert(denied.paused)
assert(not history.storage({}, {
    GetUserId = function()
        return 0
    end,
}))
print(
    "Recent imports passed opt-in storage, replay, per-layer pins, limits, malformed data and overlapping Studio sessions"
)
