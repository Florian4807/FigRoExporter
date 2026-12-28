-- Preview always uses a separate, non-interactive instance tree. In particular,
-- never parent the reviewed screen or any existing Studio object into the dock.
local function preparePreview(data, art)
    local rows = {}
    local screen = stage(data, nil, rows)
    local root = screen:GetChildren()[1]
    local design = {
        root = root,
        rows = rows,
        width = data.rootWidth or data.root.width,
        height = data.rootHeight or data.root.height,
        linked = 0,
    }
    for _, item in ipairs(screen:GetDescendants()) do
        if item:IsA("GuiObject") then
            item.Active = false
            item.Selectable = false
            item.Interactable = false
            if item:IsA("GuiButton") then
                item.AutoButtonColor = false
            elseif item:IsA("TextBox") then
                item.TextEditable = false
            elseif item:IsA("ScrollingFrame") then
                item.ScrollingEnabled = false
            end
        end
    end
    for _, row in ipairs(rows) do
        local entry = art and art.keys[row.key]
        row.preview = entry and entry.preview
        row.asset = if entry
            then imageId(entry.text)
            elseif row.key:match("^rbxassetid://") then imageId(row.key)
            else nil
        if row.asset then
            design.linked += 1
        end
    end
    root.Parent = nil
    screen:Destroy()
    return design
end

-- Package thumbnails are centered inside a square. Remove its padding before
-- Studio fits a wide or tall icon to its original layer.
local function previewRect(width, height)
    local side = PREVIEW_SIDE
    local ratio = side / math.max(width, height, 1)
    local w = math.max(1, math.round(width * ratio))
    local h = math.max(1, math.round(height * ratio))
    return Vector2.new(math.floor((side - w) / 2), math.floor((side - h) / 2)), Vector2.new(w, h)
end

local function previewSize(design, bounds, original)
    local w, h = design.width, design.height
    local zoom = if original
        then 1
        else math.min(1, math.max(1, bounds.X - 16) / w, math.max(1, bounds.Y - 16) / h)
    return zoom, Vector2.new(math.ceil(w * zoom), math.ceil(h * zoom))
end

-- A Studio dock can display an image without sending an IsLoaded change
-- signal. Check only pending layers, in one bounded task per visible preview.
local function trackPreviewImages(surface, waiting, report)
    local total = #waiting
    for attempt = 1, 32 do
        task.wait(if attempt <= 8 then 0.125 else 0.5)
        if not surface.Parent then
            return
        end
        local before = #waiting
        for i = before, 1, -1 do
            if waiting[i].IsLoaded then
                waiting[i] = waiting[#waiting]
                waiting[#waiting] = nil
            end
        end
        if #waiting ~= before or attempt == 32 then
            report(total - #waiting, attempt == 32 and #waiting > 0)
        end
        if #waiting == 0 then
            return
        end
    end
end
