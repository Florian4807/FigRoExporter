-- Keep proposals separate from the session's preselected decals.
-- Several layers can share one rendered PNG. Group only by its export key.
-- A local edit to Image must never be mistaken for a new design asset.
-- Reuse only the previous design's accepted ID for this exact screen.
local function savedMatch(item)
    if not (item:IsA("ImageLabel") or item:IsA("ImageButton")) or not item:GetAttribute("FigRoId") then
        return
    end
    local history = item:GetAttribute("FigRoBase")
    if type(history) ~= "string" then
        return
    end
    local ok, base = pcall(HttpService.JSONDecode, HttpService, history)
    if not ok or type(base) ~= "table" then
        return
    end
    local key = base.imageKey
    if
        type(key) == "string"
        and #key == 26
        and key:match("^fr%x+$")
        and type(base.Image) == "string"
        and imageId(base.Image) == base.Image
    then
        return key, base.Image
    end
end

local function savedArtwork(data)
    local source = data.documentId .. "/" .. data.root.id
    local saved, perLayer = {}, {}
    for _, screen in ipairs(StarterGui:GetChildren()) do
        if screen:IsA("ScreenGui") and screen:GetAttribute("FigRoSource") == source then
            for _, item in ipairs(screen:GetDescendants()) do
                local key, id = savedMatch(item)
                if key then
                    local layer = item:GetAttribute("FigRoId")
                    perLayer[layer] = { key = key, id = id }
                    -- Conflicting saved matches require a new decision.
                    saved[key] = if saved[key] == nil or saved[key] == id then id else false
                end
            end
        end
    end
    return saved, perLayer
end

local function collectArtwork(data, archive)
    validateLayout(data)
    local rows, keys, saved, perLayer = {}, {}, nil, nil
    local function visit(node, parent)
        if node.isImage and not node.assetId:match("^rbxassetid://") then
            local key = node.assetId
            local original = archive and archive[key]
            if archive then
                assert(
                    original and node.imageFileName == original.file,
                    "A PNG is missing or mislabeled. Export a new ZIP."
                )
            end
            local row = keys[key]
            if not row then
                if not saved then
                    saved, perLayer = savedArtwork(data)
                end
                local name = node.imageFileName
                if type(name) ~= "string" or #name > 512 or name:find("[/\\%c]") or decalKey(name) ~= key then
                    name = key
                end
                local previous = if saved[key] ~= nil then saved[key] else pool[key]
                row = {
                    key = key,
                    path = if parent and parent ~= data.root then parent.name .. " / " .. node.name else node.name,
                    file = name,
                    preview = original and original.preview,
                    uses = 0,
                    layers = {},
                    overrides = {},
                    origin = if saved[key]
                        then "Saved match"
                        elseif saved[key] == false then "Per layer"
                        elseif previous then "Selected"
                        else nil,
                    text = (previous or ""):gsub("^rbxassetid://", ""),
                }
                keys[key] = row
                table.insert(rows, row)
            end
            row.uses += 1
            local path = if parent and parent ~= data.root then parent.name .. " / " .. node.name else node.name
            table.insert(row.layers, { id = node.id, path = path })
            local accepted = perLayer["layer:" .. node.id]
            if saved[key] == false and accepted and accepted.key == key then
                row.overrides[node.id] = accepted.id:sub(#"rbxassetid://" + 1)
            end
        end
        for _, child in ipairs(node.children) do
            visit(child, node)
        end
    end
    visit(data.root)
    for key in pairs(archive or {}) do
        assert(keys[key], "This ZIP includes artwork outside its layout. Export a new package.")
    end
    if #rows > 0 then
        for _, row in ipairs(rows) do
            if row.uses == 1 and next(row.overrides) then
                row.text = row.overrides[row.layers[1].id]
                row.origin = "Saved match"
                table.clear(row.overrides)
            end
        end
        return { rows = rows, keys = keys, page = 1, suggestions = {} }
    end
end

local function resolveArtworkRow(row, bindings)
    local shared = imageId(row.text)
    if not shared and row.text:match("%S") then
        return false
    end
    if bindings then
        bindings[row.key] = shared
    end
    for _, layer in ipairs(row.layers) do
        local custom = row.overrides[layer.id]
        if custom then
            local value = imageId(custom)
            if not value then
                return false
            end
            if bindings then
                bindings.byLayer = bindings.byLayer or {}
                bindings.byLayer[layer.id] = value
            end
        elseif not shared then
            return false
        end
    end
    return true
end

local function artworkBindings(art)
    local bindings, ready, first = {}, 0, nil
    for i, row in ipairs(art.rows) do
        if resolveArtworkRow(row, bindings) then
            ready += 1
        else
            first = first or i
        end
    end
    return bindings, ready, first
end

local function fillArtwork(art)
    local _, matches = matchSelected(art.keys)
    local filled, different = 0, 0
    for key, asset in pairs(matches) do
        local row = art.keys[key]
        if not row.text:match("%S") then
            row.text = asset:sub(#"rbxassetid://" + 1)
            row.origin = "Selected"
            filled += 1
        elseif imageId(row.text) ~= asset then
            different += 1
        end
    end
    if different > 0 then
        return if different == 1
            then "Kept one existing ID. Clear its field to use the selected image."
            else "Kept " .. different .. " existing IDs. Clear those fields to use the selected images.",
            "amber"
    end
    if filled == 0 then
        return "These images already match.", "mint"
    end
    return "Matched " .. filled .. (if filled == 1 then " image." else " images."), "mint"
end

-- Listen only while the matching page is open. Suggestions are inert until
-- accepted. Never look up an inserted asset or change the selected instance.
local function suggestArtwork(art, item)
    local asset = readArtworkItem(item)
    if not asset then
        return false
    end
    local key = artworkKey(item)
    local row = art.keys[key]
    if not row or not key:match("^fr%x+$") or row.touched or row.text ~= "" or next(row.overrides) then
        return false
    end
    local previous = art.suggestions[key]
    if previous == asset or previous == false then
        return false
    end
    art.suggestions[key] = if previous == nil then asset else false
    return true
end

local function proposedArtwork(art, accept)
    local count, ambiguous = 0, 0
    for key, value in pairs(art.suggestions) do
        local row = art.keys[key]
        if row and not row.touched and row.text == "" and not next(row.overrides) then
            if value then
                count += 1
                if accept then
                    row.text = value:sub(#"rbxassetid://" + 1)
                    row.origin = "Inserted"
                end
            else
                ambiguous += 1
            end
        end
    end
    return count, ambiguous
end

local function watchArtwork(roots, art, active, refresh)
    local alive = true
    local connections = {}
    local queue = {}
    local function noticed(item)
        if
            not alive
            or not active()
            or not (item:IsA("Decal") or item:IsA("Texture") or item:IsA("ImageLabel") or item:IsA("ImageButton"))
        then
            return
        end
        if #queue >= 500 then
            return
        end
        table.insert(queue, item)
        if #queue > 1 then
            return
        end
        task.delay(0.25, function()
            local batch = queue
            queue = {}
            if not alive or not active() then
                return
            end
            local changed = false
            for _, candidate in ipairs(batch) do
                if candidate.Parent and suggestArtwork(art, candidate) then
                    changed = true
                end
            end
            if changed then
                refresh()
            end
        end)
    end
    for _, root in ipairs(roots) do
        table.insert(connections, root.DescendantAdded:Connect(noticed))
    end
    return function()
        alive = false
        table.clear(queue)
        for _, connection in ipairs(connections) do
            connection:Disconnect()
        end
    end
end
