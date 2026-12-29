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
local elapsed, tick = 0, nil
env.task = {
    wait = function(seconds)
        elapsed += seconds
        if tick then
            tick()
        end
    end,
}
local read, collect, fill, bind, plan, commit, label, normalize, prepare, fit, crop, track, snapshot = luau.load(
    "local positionMode\n"
        .. source:sub(first, stop - 1)
        .. "\nreturn readPackage,collectArtwork,fillArtwork,artworkBindings,planImport,commitChanges,confirmationLabel,imageId,preparePreview,previewSize,previewRect,trackPreviewImages,previewSnapshot",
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
assert(normalize(" 99000000000000000001?version=3 ") == "rbxassetid://99000000000000000001&version=3")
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
        "rbxassetid://1&version=0",
        "123&version=01",
        "1&version=5&version=4",
        "23&version=123456789012345678901",
        "12&version=-1",
        "1?version=1#",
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
do
    local view = prepare(data, preview)
    assert(not view.root.Parent and #view.rows == 6 and view.linked == 0)
    assert(view.rows[1].preview == view.rows[6].preview and view.rows[1].preview == preview.rows[1].preview)
    for _, item in view.root:GetDescendants() do
        if item:IsA("GuiObject") then
            assert(not item.Active and not item.Selectable and not item.Interactable)
        end
    end
    local vec = roblox.Vector2.new
    local zoom, size = fit({ width = 760, height = 456 }, vec(396, 509), false)
    assert(zoom == 0.5 and size == vec(380, 228))
    zoom, size = fit({ width = 760, height = 456 }, vec(176, 509), true)
    assert(zoom == 1 and size == vec(760, 456))
    assert(fit({ width = 760, height = 456 }, vec(1080, 800), false) == 1)
    local off, rect = crop(400, 100)
    assert(off == vec(0, 15) and rect == vec(40, 10))
    off, rect = crop(1, 800)
    assert(off == vec(19, 0) and rect == vec(1, 40))
    preview.rows[1].text = "1234&version=5"
    local linked = prepare(data, preview)
    assert(linked.linked == 2 and linked.rows[6].asset == "rbxassetid://1234&version=5")
    assert(linked.rows[6].object.Image == "" and linked.rows[1].object.Image == "")
    assert(linked.rows[1].path:find("Quest 1 / Badge", 1, true))
    assert(linked.rows[1].path ~= linked.rows[6].path)
    linked.rows[6].object = { IsLoaded = false }
    linked.rows[1].object = { IsLoaded = true }
    local partial = snapshot(linked, preview, false)
    assert(partial.rows[1].id == "1234&version=5" and partial.rows[6].id == partial.rows[1].id)
    assert(partial.missing == 4 and partial.linked == 2 and partial.loaded == 1 and partial.unresolved == 1)
    assert(partial.rows[1].index == 6 and partial.rows[6].index == 1)
    assert(partial.rows[1].field == 1 and partial.rows[6].field == 1)
    assert(not partial.timedOut and not partial.rows[1].ready and partial.rows[6].ready)
    assert(not partial.rows[1].object and not partial.rows[1].preview and not partial.rows[1].key)
    linked.rows[6].object.IsLoaded = true
    assert(not partial.rows[1].ready and snapshot(linked, preview, false).loaded == 2)
    local direct = open("first")
    direct.root.children[1].children[1].assetId = "rbxassetid://987"
    local manual = prepare(direct, collect(direct))
    assert(manual.linked == 1 and manual.rows[1].asset == "rbxassetid://987")
    assert(manual.rows[1].object.Image == "")
    assert(data.root.children[1].children[1].assetId == art.rows[1].key)
    view.root:Destroy()
    manual.root:Destroy()
    linked.root:Destroy()
    local surface = { Parent = true }
    local late = { IsLoaded = false }
    local loaded, expired = 0, false
    local function report(n, timeout)
        loaded, expired = n, timeout
    end
    tick = function()
        late.IsLoaded = elapsed > 0.3
    end
    track(surface, { late, { IsLoaded = true } }, report)
    assert(loaded == 2 and not expired and elapsed < 1)
    track(surface, { { IsLoaded = false }, late }, report)
    assert(loaded == 1 and expired and elapsed < 14)
    tick = function()
        surface.Parent = nil
    end
    track(surface, { late }, function()
        error("Preview already closed")
    end)
end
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
do
    local raw, bundle = read(fs.readFile("samples/layouts/Quest badges.figro.zip"))
    local sample = serde.decode("json", raw)
    local matches = collect(sample, bundle)
    local scene = prepare(sample, matches)
    assert(scene.width == 760 and scene.height == 456 and scene.linked == 0 and #scene.rows == 3)
    assert(scene.root.Name == "Quest badges" and #scene.root:GetDescendants() == 44)
    for i, rgb in { 0xFFDD70, 0xFF9972, 0xCCACFF } do
        local row = scene.rows[i]
        local r, g, b, a = row.preview:byte(3281, 3284)
        assert((r * 256 + g) * 256 + b == rgb and a == 255 and row.preview:byte(4) == 0)
        assert(row.object.Parent.Name == "Quest " .. i and row.object.Image == "")
    end
    scene.root:Destroy()
end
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
do
    local row = fresh.rows[1]
    local layer = row.layers[2].id
    row.overrides[layer] = "101&version=7"
    local view = prepare(data, fresh)
    assert(view.rows[1].asset == "rbxassetid://101" and view.rows[6].asset == "rbxassetid://101&version=7")
    view.root:Destroy()
    local split = plan(data, nil, nil, bind(fresh))
    assert(split.edited == 1 and #split.updates == 1)
    commit(split)
    root = reload()
    second = root["Quest 2"].Badge
    local _, reopened = open("first")
    local new, done = bind(reopened)
    assert(done == 5 and #plan(data, nil, nil, new).changes == 0)
    assert(reopened.rows[1].overrides[layer] == "101&version=7")
    assert(
        root["Quest 6"].Badge.Image == "rbxassetid://101&version=7"
            and root["Quest 1"].Badge.Image == "rbxassetid://101"
    )
    table.clear(row.overrides)
    commit(plan(data, nil, nil, bind(fresh)))
    assert(root["Quest 6"].Badge.Image == "rbxassetid://101")
    print("Individual versions of a shared PNG survive preview, update, reopen, repeat and recombine")
end
local nextData, revised = open("revised")
fresh.rows[2].text = "102&version=3"
local pinned = plan(data, nil, nil, bind(fresh))
assert(pinned.edited == 1 and pinned.updates[1].field == "Image")
commit(pinned)
root = reload()
second = root["Quest 2"].Badge
local _, restored = open("first")
assert(restored.rows[2].text == "102&version=3" and second.Image == "rbxassetid://102&version=3")
restored.rows[2].text = "102&version=4"
local repin = plan(data, nil, nil, bind(restored))
assert(repin.edited == 1 and repin.updates[1].field == "Image")
commit(repin)
assert(second.Image == "rbxassetid://102&version=4" and #plan(data, nil, nil, bind(restored)).changes == 0)
print("Versioned artwork survives preview, import, saved match, repin and repeat")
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
node.assetId = "rbxassetid://444&version=2"
local conflict = plan(nextData, nil, nil, bindings)
assert(#conflict.conflicts == 1)
commit(plan(nextData, nil, { [conflict.conflicts[1].key] = "figma" }, bindings))
assert(second.Image == "rbxassetid://444&version=2" and not base().imageKey)
node.assetId = newKey
assert(collect(nextData).rows[2].text == "", "A new direct ID must invalidate the old artwork match")
print("Offline ZIPs, optional thumbnails, malformed archives, scoped matches, saved IDs and art revisions passed")
