-- UI layouts are data. Only the builder below creates instances and assigns fields.
local allowedClasses = {
    Frame = true,
    TextLabel = true,
    TextButton = true,
    TextBox = true,
    ImageLabel = true,
    ImageButton = true,
    CanvasGroup = true,
    ViewportFrame = true,
    ScrollingFrame = true,
}
-- Store references losslessly. Only marketplace lookups use the numeric ID.
local function imageId(text)
    if type(text) ~= "string" or #text > 96 then
        return nil
    end
    local body = text:match("^%s*(.-)%s*$"):gsub("^rbxassetid://", "")
    local id, version = body:match("^([1-9]%d*)[?&]version=([1-9]%d*)$")
    id = id or body:match("^[1-9]%d*$")
    if not id or #id > 20 or (version and #version > 20) then
        return nil
    end
    return "rbxassetid://" .. id .. (version and "&version=" .. version or "")
end

local function validateLayout(data)
    assert(type(data) == "table" and type(data.root) == "table", "Choose a complete FigRo layout.")
    assert(data.figmaVersion == nil or data.figmaVersion == "2.0", "Re-export with FigRo 2.")
    assert(
        data.positionMode == nil or data.positionMode == "scale" or data.positionMode == "offset",
        "Unknown size setting."
    )
    local function number(n)
        return type(n) == "number" and math.abs(n) <= 10000000
    end
    local count, ids, imageKeys = 0, {}, {}
    local function visit(node, depth)
        count += 1
        assert(count <= MAX_NODES and depth <= 100, "Choose a smaller screen in Figma.")
        assert(
            type(node) == "table"
                and type(node.name) == "string"
                and #node.name <= 1024
                and type(node.id) == "string"
                and #node.id > 0
                and #node.id <= 512
                and not node.id:find("[/%c]"),
            "Missing or invalid Figma layer ID or name."
        )
        assert(not ids[node.id], "Duplicate FigRo layer ID. Re-export this screen.")
        ids[node.id] = true
        local class = node.robloxClass
        assert(class == nil or allowedClasses[class], "Unsupported Studio class on " .. node.name)
        if class then
            assert(
                (class == "ImageLabel" or class == "ImageButton") == (node.isImage == true),
                "Image type mismatch on " .. node.name
            )
        end
        if node.isImage then
            local id = node.assetId
            assert(
                type(id) == "string"
                    and #id <= 64
                    and (imageId(id) == id or id:match("^fr%x+$") or id:match("^%d+$")),
                "Missing image for " .. node.name .. ". Choose a Roblox image ID in Figma or match a ZIP decal."
            )
            if #id == 26 and id:match("^fr%x+$") then
                imageKeys["layer:" .. node.id] = id
            end
        end
        assert(
            number(node.width) and node.width >= 0 and number(node.height) and node.height >= 0,
            "Invalid dimensions on " .. node.name
        )
        for _, field in ipairs({
            "x",
            "y",
            "scaleW",
            "scaleH",
            "scaleX",
            "scaleY",
            "opacity",
            "rotation",
            "cornerRadius",
            "strokeWeight",
            "fontSize",
            "contentWidth",
            "contentHeight",
        }) do
            assert(node[field] == nil or number(node[field]), "Invalid " .. field .. " on " .. node.name)
        end
        if node.cornerRadii ~= nil then
            local corners = node.cornerRadii
            assert(
                type(corners) == "table" and #corners == 4 and not node.cornerRadius,
                "Invalid corners on " .. node.name
            )
            for i = 1, 4 do
                assert(number(corners[i]) and corners[i] >= 0, "Invalid corner radius on " .. node.name)
            end
        end
        assert(
            node.strokeAlign == nil
                or node.strokeAlign == "INSIDE"
                or node.strokeAlign == "CENTER"
                or node.strokeAlign == "OUTSIDE",
            "Invalid stroke alignment on " .. node.name
        )
        assert(type(node.children) == "table", "Incomplete child list on " .. node.name)
        for key, child in pairs(node.children) do
            assert(
                type(key) == "number" and key % 1 == 0 and key >= 1 and key <= #node.children,
                "Invalid child list."
            )
            visit(child, depth + 1)
        end
    end
    visit(data.root, 0)
    assert(
        type(data.documentId) == "string" and #data.documentId <= 160 and data.documentId:match("^[%w%-%_]+$"),
        "Missing document ID. Re-export with the updated Figma plugin."
    )
    return count, imageKeys
end
