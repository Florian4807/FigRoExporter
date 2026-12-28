-- Uses ZIPs emitted by the Figma exporter in tests/artwork.mjs.
local luau = require("@lune/luau")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")
local fs = require("@lune/fs")
local source = fs.readFile("roblox-plugin/FigRoImporter.lua")
local first = assert(source:find("local allowedClasses =", 1, true))
local stop = assert(source:find("local function palette", first, true))
local env = table.clone(roblox)
local pool, selected = {}, {}
local starter = roblox.Instance.new("StarterGui")
env.pool, env.StarterGui, env.MAX_NODES = pool, starter, 5000
env.Selection = {
    Get = function()
        return selected
    end,
}
env.HttpService = {
    JSONDecode = function(_, text)
        return serde.decode("json", text)
    end,
    JSONEncode = function(_, data)
        return serde.encode("json", data)
    end,
}
env.game = {
    GetService = function(_, name)
        assert(name == "EncodingService")
        return {
            ComputeStringHash = function(_, bytes, algorithm)
                assert(algorithm == roblox.Enum.HashAlgorithm.Sha256)
                return (
                    serde.hash("sha256", bytes):gsub("%x%x", function(b)
                        return string.char(tonumber(b, 16))
                    end)
                )
            end,
        }
    end,
}
local read, collect, fill, bind, plan, commit, label, normalize = luau.load(
    "local positionMode\n"
        .. source:sub(first, stop - 1)
        .. "\nreturn readPackage,collectArtwork,fillArtwork,artworkBindings,planImport,commitChanges,confirmationLabel,imageId",
    { environment = env, injectGlobals = true }
)()
local function get(name)
    return fs.readFile("test-results/artwork/" .. name .. ".zip")
end
local function open(name)
    local json, archive = read(get(name))
    local data = serde.decode("json", json)
    return data, collect(data, archive)
end
assert(normalize("  rbxassetid://12345  ") == "rbxassetid://12345")
assert(normalize("99999999999999999999") == "rbxassetid://99999999999999999999")
for _, bad in
    {
        "",
        "0",
        "05",
        "123456789012345678901",
        "-1",
        "12.5",
        "14e4",
        "rbxtemp://22",
        "https://invalid.test/1",
        "12\n34",
    }
do
    assert(not normalize(bad))
end
local data, art = open("first")
assert(#art.rows == 5 and art.rows[1].uses == 2 and art.rows[1].path == "Quest 1 / Badge")
assert(art.rows[2].path == "Quest 2 / Badge" and not art.rows[1].preview)
assert(read(get("layout-only")) == '{"root":{}}')
local _, preview = open("preview")
assert(#preview.rows[1].preview == 6400 and preview.rows[1].preview:sub(1, 4) == string.char(1, 90, 100, 255))
assert(not preview.rows[2].preview)
for _, name in
    {
        "bad-layout",
        "bad-png",
        "compressed",
        "truncated",
        "directory",
        "oversized",
        "multiple",
        "path",
        "missing",
        "unrelated",
    }
do
    assert(not pcall(open, name), "Unexpectedly accepted " .. name)
end
assert(#starter:GetChildren() == 0 and not next(pool))
local function matches(n)
    local row = art.rows[n]
    local d = roblox.Instance.new("Decal")
    d.Name = row.file
    d.Texture = "rbxassetid://" .. (100 + n)
    return d
end
local function reload()
    local gui = starter["Quêtes"]
    local instance = roblox.deserializeModel(roblox.serializeModel({ gui }))[1]
    gui.Parent = nil
    instance.Parent = starter
    table.clear(pool)
    return instance["Quêtes"]
end
local wrong = matches(1)
wrong.Texture = "rbxassetid://999"
local foreign = matches(1)
foreign.Name = "fr" .. string.rep("0", 24) .. "__Badge.png"
selected = { foreign }
assert(not pcall(fill, art))
selected = { matches(5), matches(1), wrong, matches(3) }
assert(not pcall(fill, art))
assert(art.rows[5].text == "" and not next(pool))
selected = { matches(5), wrong, foreign, matches(3) }
art.rows[1].text = "101"
local _, tone = fill(art)
assert(tone == "amber" and art.rows[1].text == "101" and art.rows[5].text == "105")
local _, ready, missing = bind(art)
assert(ready == 3 and missing == 2)
art.rows[2].text = "rbxassetid://102"
art.rows[4].text = "104"
local ids, total, remaining = bind(art)
assert(total == 5 and not remaining and not next(pool))
local create = plan(data, nil, nil, ids)
assert(not create.target and #starter:GetChildren() == 0)
commit(create)
local root = reload()
local second = root["Quest 2"].Badge
local function base()
    return serde.decode("json", second:GetAttribute("FigRoBase"))
end
assert(base().imageKey == art.rows[2].key and second.Image == "rbxassetid://102")
assert(root["Quest 6"].Badge.Image == root["Quest 1"].Badge.Image)
local _, fresh = open("first")
local remembered, count = bind(fresh)
assert(count == 5 and #plan(data, nil, nil, remembered).changes == 0)
local nextData, revised = open("revised")
local _, reuse, need = bind(revised)
assert(reuse == 4 and need == 2)
revised.rows[2].text = "222"
local updated = bind(revised)
local one = plan(nextData, nil, nil, updated)
assert(one.edited == 1 and #one.updates == 1 and one.updates[1].field == "Image")
assert(label(one, 0, 0) == "Skip this update")
local skip = plan(nextData, { [one.updates[1].key] = true }, nil, updated)
assert(#skip.changes == 0 and skip.skipped == 1 and base().imageKey == art.rows[2].key)
commit(one)
assert(
    second == root["Quest 2"].Badge
        and second.Image == "rbxassetid://222"
        and base().imageKey == revised.rows[2].key
)
root = reload()
second = root["Quest 2"].Badge
second.Image = "rbxassetid://333"
local _, later = open("revised")
local bindings = bind(later)
assert(bindings[revised.rows[2].key] == "rbxassetid://222")
local kept = plan(nextData, nil, nil, bindings)
assert(#kept.changes == 0 and #kept.notes == 1 and second.Image == "rbxassetid://333")
local other = serde.decode("json", serde.encode("json", nextData))
other.documentId = "another"
local _, otherReady = bind(collect(other))
assert(otherReady == 0, "Saved matches must not leak across screens")
local node = nextData.root.children[2].children[1]
local newKey = node.assetId
node.assetId = "rbxassetid://444"
local conflict = plan(nextData, nil, nil, bindings)
assert(#conflict.conflicts == 1)
commit(plan(nextData, nil, { [conflict.conflicts[1].key] = "figma" }, bindings))
assert(second.Image == "rbxassetid://444" and not base().imageKey)
node.assetId = newKey
assert(collect(nextData).rows[2].text == "", "A new direct ID must invalidate the old artwork match")
print("Offline ZIPs, optional thumbnails, malformed archives, scoped matches, saved IDs and art revisions passed")
