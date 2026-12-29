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
    local scope
    if data.figmaVersion == "2.1-selection" then
        local ids = data.selection
        assert(type(ids) == "table" and #ids > 0 and #ids <= MAX_NODES, "Select layers to update.")
        scope = { roots = {}, included = {}, count = 0, key = "" }
        for i, id in pairs(ids) do
            assert(
                type(i) == "number"
                    and i % 1 == 0
                    and i >= 1
                    and i <= #ids
                    and type(id) == "string"
                    and #id <= 512
                    and not scope.roots["layer:" .. id],
                "Invalid selection."
            )
            scope.roots["layer:" .. id] = true
            scope.count += 1
        end
        assert(scope.count == #ids, "Incomplete selection.")
        scope.key = HttpService:JSONEncode(ids)
    else
        assert(
            (data.figmaVersion == nil or data.figmaVersion == "2.0") and data.selection == nil,
            "Re-export with the matching version of FigRo."
        )
    end
    assert(
        data.positionMode == nil or data.positionMode == "scale" or data.positionMode == "offset",
        "Unknown size setting."
    )
    local function number(n)
        return type(n) == "number" and math.abs(n) <= 10000000
    end
    local count, ids, imageKeys = 0, {}, {}
    local function visit(node, depth, inside)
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
        if scope then
            local key = "layer:" .. node.id
            if scope.roots[key] then
                assert(depth > 0 and not inside, "Select separate layers within the screen.")
                inside = true
            end
            if inside then
                scope.included[key] = true
            end
        end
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
        local fit = node.textFit
        assert(
            fit == nil or fit == "scale" or fit == "wrap" or fit == "single" or fit == "ellipsis",
            "Invalid text fit on " .. node.name
        )
        assert(
            node.lineHeight == nil or (number(node.lineHeight) and node.lineHeight >= 0.1 and node.lineHeight <= 3),
            "Invalid line height on " .. node.name
        )
        if node.autoLayout ~= nil then
            local flow = node.autoLayout
            local message = "Invalid auto layout on " .. node.name
            assert(
                type(flow) == "table" and (flow.direction == "HORIZONTAL" or flow.direction == "VERTICAL"),
                message
            )
            for _, key in ipairs({
                "paddingTop",
                "paddingBottom",
                "paddingLeft",
                "paddingRight",
                "spacing",
                "crossSpacing",
            }) do
                assert(flow[key] == nil or number(flow[key]), message)
            end
            local columns = flow.columns
            assert(
                columns == nil or (number(columns) and columns > 0 and columns <= MAX_NODES and columns % 1 == 0),
                message
            )
        end
        if node.tags ~= nil then
            assert(type(node.tags) == "table" and #node.tags <= 256, "Invalid layout tags.")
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
        if scope and not inside then
            assert(not node.isImage and #node.children > 0, "Unexpected layer outside the selection.")
        end
        local childCount = 0
        for key, child in pairs(node.children) do
            assert(
                type(key) == "number" and key % 1 == 0 and key >= 1 and key <= #node.children,
                "Invalid child list."
            )
            childCount += 1
            visit(child, depth + 1, inside)
        end
        assert(childCount == #node.children, "Incomplete child list.")
        local last = 0
        for _, child in ipairs(node.children) do
            if scope and not inside then
                local order = child.sourceOrder
                assert(
                    number(order) and order % 1 == 0 and order > last and order <= MAX_NODES,
                    "Invalid selection order."
                )
                last = order
            else
                assert(child.sourceOrder == nil, "Unexpected selection order.")
            end
        end
    end
    visit(data.root, 0)
    if scope then
        for id in pairs(scope.roots) do
            assert(scope.included[id], "Selected layer missing. Select it again in Figma.")
        end
    end
    assert(
        type(data.documentId) == "string" and #data.documentId <= 160 and data.documentId:match("^[%w%-%_]+$"),
        "Missing document ID. Re-export with the updated Figma plugin."
    )
    return count, imageKeys, scope
end
