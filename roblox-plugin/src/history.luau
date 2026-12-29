-- Studio keeps a small local list of import inputs. A replay goes back to
-- the ordinary validated review. It never restores objects or old decisions.
local ImportHistory = {}
do
    local MAX_RECENT, MAX_ITEM, MAX_TOTAL = 12, 256 * 1024, 1024 * 1024
    local function fields(names)
        local out = {}
        for key in names:gmatch("%S+") do
            out[key] = true
        end
        return out
    end
    -- Explicitly reconstruct only fields consumed by the importer. A design
    -- can contain arbitrary metadata, so don't persist its raw JSON, ZIP,
    -- developer notes, paths, thumbnails, transport state or unknown fields.
    local color = fields("r g b a")
    local paint = {
        type = true,
        opacity = true,
        color = color,
        gradientStops = { { color = color, position = true } },
        gradientTransform = { { true } },
    }
    local flowShape = fields(
        "direction spacing crossSpacing columns paddingTop paddingBottom paddingLeft paddingRight primaryAxisAlign counterAxisAlign wrap"
    )
    local nodeShape = fields(
        "name id type robloxClass sourceOrder width height x y scaleW scaleH scaleX scaleY visible opacity rotation applyAspectRatio cornerRadius strokeWeight strokeAlign characters fontSize textAlignHorizontal textAlignVertical textCase richText textScaled textFit lineHeight isImage assetId clipsContent overflowDirection contentWidth contentHeight primaryAxisSizingMode"
    )
    nodeShape.autoLayout = flowShape
    nodeShape.fontName = fields("family style")
    nodeShape.children = { nodeShape }
    nodeShape.tags = { true }
    nodeShape.cornerRadii = { true }
    nodeShape.fills = { paint }
    nodeShape.strokes = { paint }
    nodeShape.textColor = { paint }
    local layoutShape = fields("documentId figmaVersion rootWidth rootHeight positionMode")
    layoutShape.selection = { true }
    layoutShape.root = nodeShape

    local function snapshot(layout, art)
        local budget = MAX_ITEM
        local function copy(value, shape)
            if value == nil then
                return nil
            end
            budget -= if type(value) == "string" then #value else 1
            assert(budget >= 0)
            if shape == true then
                local kind = type(value)
                assert(kind == "number" or kind == "string" or kind == "boolean")
                return value
            end
            assert(type(value) == "table")
            local out = {}
            if shape[1] then
                for i, item in ipairs(value) do
                    out[i] = copy(item, shape[1])
                end
            else
                for key, sub in pairs(shape) do
                    out[key] = copy(value[key], sub)
                end
            end
            return out
        end
        local saved = { layout = copy(layout, layoutShape), images = {} }
        if art then
            for _, row in ipairs(art.rows) do
                for _, layer in ipairs(row.layers) do
                    local ref = imageId(row.overrides[layer.id] or row.text)
                    assert(ref)
                    saved.images["layer:" .. layer.id] = ref
                end
            end
        end
        local encoded = HttpService:JSONEncode(saved)
        if #encoded <= MAX_ITEM then
            return encoded
        end
    end
    local function bounded(entries)
        local n = 0
        while #entries > MAX_RECENT do
            table.remove(entries)
        end
        for _, entry in ipairs(entries) do
            if entry.payload then
                if n + #entry.payload > MAX_TOTAL then
                    entry.payload = nil
                else
                    n += #entry.payload
                end
            end
        end
    end
    local function sources(row)
        return row.via == "Sample"
            or row.via == "Figma"
            or row.via == "ZIP"
            or row.via == "File"
            or row.via == "Clipboard"
            or row.via == "History"
    end
    local function check(row)
        assert(
            type(row) == "table"
                and sources(row)
                and type(row.time) == "number"
                and row.time >= 0
                and row.time <= 4102444800
        )
        assert(type(row.scope) == "number" and row.scope >= 0 and row.scope <= MAX_NODES)
        for key, limit in pairs({
            name = 1024,
            summary = 2048,
            receipt = 8192,
            title = 128,
            source = 680,
            version = 48,
        }) do
            assert(type(row[key]) == "string" and #row[key] <= limit)
        end
        assert(row.payload == nil or (type(row.payload) == "string" and #row.payload <= MAX_ITEM))
        return row
    end

    function ImportHistory.input(row)
        check(row)
        assert(row.payload, "This item has a summary only. Reopen the original export.")
        local saved = HttpService:JSONDecode(row.payload)
        assert(type(saved) == "table" and type(saved.images) == "table", "Open the original layout to review it.")
        local data = saved.layout
        validateLayout(data)
        assert(
            data.documentId .. "/" .. data.root.id == row.source
                and (if data.selection then #data.selection else 0) == row.scope,
            "This entry no longer matches its screen."
        )
        return data, saved.images
    end

    function ImportHistory.applyImages(art, images)
        if not art then
            return
        end
        for _, row in ipairs(art.rows) do
            local common
            table.clear(row.overrides)
            for _, layer in ipairs(row.layers) do
                local value = imageId(images["layer:" .. layer.id])
                assert(value, "An image ID is missing. Open the original package.")
                row.overrides[layer.id] = value:sub(#"rbxassetid://" + 1)
                if common == nil then
                    common = value
                elseif common ~= value then
                    common = false
                end
            end
            row.text = if common then common:sub(#"rbxassetid://" + 1) else ""
            row.origin = "History"
            if common then
                table.clear(row.overrides)
            end
        end
    end

    -- A single encoded string avoids Studio settings' array conversion and
    -- the quoting restrictions on JSON strings. This is not encryption.
    function ImportHistory.storage(pluginInstance, studio)
        local ok, user = pcall(function()
            return studio:GetUserId()
        end)
        if not ok or not user or user <= 0 then
            return
        end
        local key = "FigRoHistoryV1_" .. tostring(user)
        local function account()
            assert(studio:GetUserId() == user, "Studio account changed.")
        end
        return {
            read = function()
                account()
                return pluginInstance:GetSetting(key)
            end,
            write = function(value)
                account()
                pluginInstance:SetSetting(key, value)
            end,
            encode = function(raw)
                return buffer.tostring(game:GetService("EncodingService"):Base64Encode(buffer.fromstring(raw)))
            end,
            decode = function(encoded)
                return buffer.tostring(game:GetService("EncodingService"):Base64Decode(buffer.fromstring(encoded)))
            end,
        }
    end

    local function pause(h)
        h.paused = true
        h.remember = false
        h.warning =
            "Saved history could not be verified. New imports stay in this session. Check other Studio windows and reload history."
        return false
    end
    function ImportHistory.open(store)
        local h = { items = {}, remember = false, store = store, page = 1 }
        if not store then
            return h
        end
        local ok = pcall(function()
            local encoded = store.read()
            h.seen = encoded
            if encoded == nil or encoded == "" then
                return
            end
            assert(type(encoded) == "string" and #encoded <= 3 * MAX_TOTAL)
            local raw = HttpService:JSONDecode(store.decode(encoded))
            assert(type(raw) == "table" and raw.v == 1 and type(raw.items) == "table" and #raw.items <= MAX_RECENT)
            local count = 0
            for key, entry in pairs(raw.items) do
                assert(type(key) == "number" and key >= 1 and key <= #raw.items and key % 1 == 0)
                check(entry)
                count += 1
            end
            assert(count == #raw.items)
            bounded(raw.items)
            h.items = raw.items
            h.remember = true
        end)
        if not ok then
            pause(h)
        end
        return h
    end

    local function save(h, enabled)
        local ok = pcall(function()
            assert(h.store and h.store.read() == h.seen)
            local encoded = ""
            if enabled then
                encoded = h.store.encode(HttpService:JSONEncode({ v = 1, items = h.items }))
                assert(type(encoded) == "string" and #encoded <= 3 * MAX_TOTAL)
            end
            h.store.write(encoded)
            assert(h.store.read() == encoded)
            h.seen = encoded
        end)
        if not ok then
            return pause(h)
        end
        h.paused, h.warning = nil, nil
        h.remember = enabled
        return true
    end

    function ImportHistory.remember(h, enabled)
        if enabled and h.paused then
            return false
        end
        return save(h, enabled)
    end
    function ImportHistory.remove(h, index)
        if index then
            assert(h.items[index], "Choose a recent import.")
            table.remove(h.items, index)
        else
            table.clear(h.items)
        end
        h.page = 1
        if h.remember then
            return save(h, true)
        end
        return not h.paused
    end
    function ImportHistory.add(h, pending, applied)
        local data = pending.data
        local ok, raw = pcall(snapshot, data, pending.art)
        local row = check({
            time = os.time(),
            via = pending.from,
            version = VERSION,
            title = applied.title,
            summary = applied.summary,
            receipt = applied.receipt,
            source = data.documentId .. "/" .. data.root.id,
            name = data.root.name,
            scope = if data.selection then #data.selection else 0,
            payload = if ok then raw else nil,
        })
        table.insert(h.items, 1, row)
        bounded(h.items)
        h.page = 1
        if h.remember then
            return save(h, true)
        end
        return not h.paused
    end
end
