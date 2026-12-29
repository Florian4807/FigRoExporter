local function palette(light)
    local function color(dark, bright)
        return Color3.fromHex(if light then bright else dark)
    end
    return {
        base = color("17181E", "F5F5F9"),
        surface = color("1E1F27", "FFFFFF"),
        field = color("282933", "ECECF3"),
        border = color("3A3B47", "D5D6E2"),
        text = color("F5F5FB", "212231"),
        dim = color("A8ABBD", "5D6073"),
        accent = color("B7A3FF", "6643CC"),
        ink = color("1B1234", "FFFFFF"),
        mint = color("75E8C7", "11745E"),
        amber = color("F7C376", "94641B"),
        danger = color("FFA8AC", "AF2938"),
        tint = color("342F4F", "E8E1FF"),
    }
end

local function create(class, parent, name, properties)
    local instance = Instance.new(class)
    instance.Name = name
    for key, value in pairs(properties or {}) do
        instance[key] = value
    end
    instance.Parent = parent
    return instance
end

local function corners(parent, px)
    create("UICorner", parent, "Corners", { CornerRadius = UDim.new(0, px) })
end

local function padding(parent, x, y)
    create("UIPadding", parent, "Inset", {
        PaddingLeft = UDim.new(0, x),
        PaddingRight = UDim.new(0, x),
        PaddingTop = UDim.new(0, y),
        PaddingBottom = UDim.new(0, y),
    })
end

local function flow(parent, space, horizontal)
    create("UIListLayout", parent, "Layout", {
        Padding = UDim.new(0, space),
        SortOrder = Enum.SortOrder.LayoutOrder,
        FillDirection = if horizontal then Enum.FillDirection.Horizontal else Enum.FillDirection.Vertical,
    })
end

local function short(text, length)
    local ok, cut = pcall(utf8.offset, text, length + 1)
    if ok and cut then
        return text:sub(1, cut - 1) .. "…"
    end
    return text
end

local function readablePath(path)
    -- Preserve the layer at the end of a deep hierarchy.
    local clean = path:gsub("%c", " ")
    local ok, start = pcall(utf8.offset, clean, -140)
    return if ok and start and start > 1 then "…" .. clean:sub(start) else clean
end

local function friendly(err)
    local message = tostring(err):gsub("^.-:%d+:%s*", "")
    if message:find("attempt to ") or message:find("expected, got") or message:find("Unable to assign") then
        return "A layout value is invalid. Re-export the screen with FigRo 2."
    end
    return short(message, 320)
end

local function protectSelection()
    local items = {}
    local protect = false
    for _, item in ipairs(Selection:Get()) do
        if item:IsDescendantOf(StarterGui) and item:GetAttribute("FigRoId") and item:GetAttribute("FigRoBase") then
            table.insert(items, item)
            if not item:GetAttribute("FigRoLocked") then
                protect = true
            end
        end
    end
    assert(#items > 0, "Select one or more imported objects in StarterGui first.")
    local recording = ChangeHistoryService:TryBeginRecording("FigRoLock", "FigRo property protection")
    assert(recording, "Finish the active edit before changing protection.")
    local ok, reason = pcall(function()
        for _, item in ipairs(items) do
            item:SetAttribute("FigRoLocked", protect or nil)
        end
    end)
    ChangeHistoryService:FinishRecording(
        recording,
        if ok then Enum.FinishRecordingOperation.Commit else Enum.FinishRecordingOperation.Cancel
    )
    if not ok then
        error(reason)
    end
    return (if protect then "Protected " else "Unlocked ") .. #items .. " selected objects."
end
