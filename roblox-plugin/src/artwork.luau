-- Keep proposals separate from the session's preselected decals.
-- Several layers can share one rendered PNG. Group only by its export key.
local function imageId(text)
    if #text > 96 then
        return
    end
    local id = text:match("^%s*(.-)%s*$"):gsub("^rbxassetid://", "")
    if #id <= 20 and id:match("^[1-9]%d*$") then
        return "rbxassetid://" .. id
    end
end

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
    local saved = {}
    for _, screen in ipairs(StarterGui:GetChildren()) do
        if screen:IsA("ScreenGui") and screen:GetAttribute("FigRoSource") == source then
            for _, item in ipairs(screen:GetDescendants()) do
                local key, id = savedMatch(item)
                if key then
                    -- Conflicting saved matches require a new decision.
                    saved[key] = if saved[key] == nil or saved[key] == id then id else false
                end
            end
        end
    end
    return saved
end

local function collectArtwork(data, archive)
    validateLayout(data)
    local rows, keys, saved = {}, {}, nil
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
                saved = saved or savedArtwork(data)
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
                    text = (previous or ""):gsub("^rbxassetid://", ""),
                }
                keys[key] = row
                table.insert(rows, row)
            end
            row.uses += 1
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
        return { rows = rows, keys = keys, page = 1 }
    end
end

local function artworkBindings(art)
    local bindings, ready, first = {}, 0, nil
    for i, row in ipairs(art.rows) do
        local id = imageId(row.text)
        if id then
            bindings[row.key] = id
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
            filled += 1
        elseif imageId(row.text) ~= asset then
            different += 1
        end
    end
    if different > 0 then
        return if different == 1
            then "Kept one existing ID. Clear its field to use the selected decal."
            else "Kept " .. different .. " existing IDs. Clear those fields to use the selected decals.",
            "amber"
    end
    if filled == 0 then
        return "These decals already match.", "mint"
    end
    return "Matched " .. filled .. (if filled == 1 then " image." else " images."), "mint"
end
