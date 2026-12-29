-- Build detached visual copies property by property. Never clone an
-- uninspected subtree, a script, a binding or a reference to another UI.
local Visual = {}
do
    local function words(text)
        local list = {}
        for name in text:gmatch("%S+") do
            table.insert(list, name)
        end
        return list
    end
    local commonFields = words(
        "AnchorPoint SizeConstraint Size Position Rotation LayoutOrder ZIndex Visible BackgroundColor3 BackgroundTransparency BorderSizePixel BorderColor3 BorderMode ClipsDescendants AutomaticSize AutoLocalize Active Interactable Selectable SelectionOrder SelectionGroup SelectionBehaviorUp SelectionBehaviorDown SelectionBehaviorLeft SelectionBehaviorRight"
    )
    local texts = words(
        "FontFace TextSize TextColor3 TextTransparency TextStrokeColor3 TextStrokeTransparency TextXAlignment TextYAlignment TextDirection LineHeight RichText TextScaled TextWrapped TextTruncate MaxVisibleGraphemes OpenTypeFeatures Text"
    )
    local images = words(
        "ScaleType ImageColor3 ImageTransparency ImageRectOffset ImageRectSize ResampleMode SliceCenter SliceScale TileSize Image"
    )
    local buttonFields = words("AutoButtonColor Modal Selected Style")
    local scroll = words(
        "CanvasSize AutomaticCanvasSize CanvasPosition ScrollingDirection ScrollingEnabled ScrollBarThickness ScrollBarImageColor3 ScrollBarImageTransparency HorizontalScrollBarInset VerticalScrollBarInset VerticalScrollBarPosition ElasticBehavior TopImage MidImage BottomImage"
    )
    local family =
        { TextLabel = "text", TextButton = "text", TextBox = "text", ImageLabel = "image", ImageButton = "image" }
    local classes = {
        ScreenGui = words("ZIndexBehavior"),
        Frame = words("Style"),
        TextButton = {},
        TextLabel = {},
        ImageLabel = {},
        ImageButton = words("HoverImage PressedImage"),
        TextBox = words(
            "ClearTextOnFocus MultiLine PlaceholderColor3 PlaceholderText ShowNativeInput TextEditable"
        ),
        CanvasGroup = words("GroupColor3 GroupTransparency"),
        ScrollingFrame = scroll,
        ViewportFrame = words("Ambient LightColor LightDirection ImageColor3 ImageTransparency"),
        UIAspectRatioConstraint = words("AspectRatio AspectType DominantAxis"),
        UISizeConstraint = words("MinSize MaxSize"),
        UITextSizeConstraint = words("MinTextSize MaxTextSize"),
        UIPadding = words("PaddingLeft PaddingRight PaddingTop PaddingBottom"),
        UIGradient = words("Color Transparency Offset Rotation Enabled Scale"),
        UICorner = words("CornerRadius TopLeftRadius TopRightRadius BottomLeftRadius BottomRightRadius"),
        UIStroke = words(
            "ApplyStrokeMode Color Transparency Thickness LineJoinMode Enabled StrokeSizingMode BorderStrokePosition BorderOffset ZIndex"
        ),
        UIScale = words("Scale"),
        UIFlexItem = words("FlexMode GrowRatio ShrinkRatio ItemLineAlignment"),
        UIGridLayout = words(
            "FillDirection SortOrder HorizontalAlignment VerticalAlignment CellPadding CellSize FillDirectionMaxCells StartCorner"
        ),
        UIListLayout = words(
            "FillDirection SortOrder HorizontalAlignment VerticalAlignment Padding HorizontalFlex VerticalFlex ItemLineAlignment Wraps"
        ),
        UIPageLayout = words(
            "FillDirection SortOrder HorizontalAlignment VerticalAlignment Padding Circular Animated EasingDirection EasingStyle TweenTime GamepadInputEnabled ScrollWheelInputEnabled TouchInputEnabled"
        ),
        UITableLayout = words(
            "FillDirection SortOrder HorizontalAlignment VerticalAlignment Padding FillEmptySpaceColumns FillEmptySpaceRows MajorAxis"
        ),
        Folder = {},
    }
    local fields = {}
    for class, special in pairs(classes) do
        local list, valid = {}, {}
        local function append(group)
            for _, name in ipairs(group) do
                if not valid[name] then
                    table.insert(list, name)
                    valid[name] = true
                end
            end
        end
        if allowedClasses[class] then
            append(commonFields)
        end
        if family[class] == "text" then
            append(texts)
        end
        if family[class] == "image" then
            append(images)
        end
        if class == "ImageButton" or class == "TextButton" then
            append(buttonFields)
        end
        append(special)
        fields[class] = { list = list, valid = valid }
    end
    local links = words(
        "NextSelectionUp NextSelectionDown NextSelectionLeft NextSelectionRight SelectionImageObject RootLocalizationTable"
    )
    function Visual.capture(source)
        local record =
            { count = 0, controls = 0, input = 0, skipped = 0, locked = false, dynamic = false, visits = 0 }
        local function visit(obj, depth)
            record.visits += 1
            assert(depth <= 110 and record.visits <= MAX_NODES * 2, "Choose a smaller UI branch.")
            if obj:GetAttribute("FigRoLocked") then
                record.locked = true
            end
            local class = obj.ClassName
            local spec = fields[class]
            if not spec or (class == "ScreenGui" and depth > 0) then
                record.skipped += 1
                if not record.unsupported then
                    record.unsupported = class
                end
                return
            end
            record.count += 1
            if allowedClasses[class] then
                record.controls += 1
                if obj:IsA("GuiButton") or class == "TextBox" or class == "ScrollingFrame" then
                    record.input += 1
                end
            end
            local node =
                { obj = obj, parent = obj.Parent, class = class, name = obj.Name, values = {}, children = {} }
            for _, field in ipairs(spec.list) do
                -- Optional appearance properties differ across Studio releases.
                local ok, value = pcall(function()
                    return obj[field]
                end)
                if ok then
                    node.values[field] = value
                end
            end
            if family[class] == "image" then
                local ok, dynamic = pcall(function()
                    return obj.ImageContent.SourceType.Name == "Object"
                end)
                if ok and dynamic then
                    record.dynamic = true
                end
            end
            if class == "ViewportFrame" and obj.CurrentCamera then
                record.dynamic = true
            end
            for _, child in ipairs(obj:GetChildren()) do
                local nextNode = visit(child, depth + 1)
                if nextNode then
                    table.insert(node.children, nextNode)
                end
            end
            return node
        end
        record.root = visit(source, 0)
        assert(record.root, "Choose a supported UI control.")
        return record
    end

    local function equal(a, b)
        if a == b then
            return true
        end
        if typeof(a) ~= typeof(b) then
            return false
        end
        if typeof(a) == "ColorSequence" or typeof(a) == "NumberSequence" then
            local left, right = a.Keypoints, b.Keypoints
            if #left ~= #right then
                return false
            end
            for i, point in ipairs(left) do
                local other = right[i]
                if point.Time ~= other.Time or point.Value ~= other.Value then
                    return false
                end
                if typeof(a) == "NumberSequence" and point.Envelope ~= other.Envelope then
                    return false
                end
            end
            return true
        end
        return false
    end
    function Visual.equalMap(old, new)
        for k, v in pairs(old) do
            if not equal(v, new[k]) then
                return false
            end
        end
        for k in pairs(new) do
            if old[k] == nil then
                return false
            end
        end
        return true
    end

    function Visual.same(a, b)
        local function compare(x, y)
            if
                x.obj ~= y.obj
                or x.parent ~= y.parent
                or x.class ~= y.class
                or x.name ~= y.name
                or #x.children ~= #y.children
                or not Visual.equalMap(x.values, y.values)
            then
                return false
            end
            for i, child in ipairs(x.children) do
                if not compare(child, y.children[i]) then
                    return false
                end
            end
            return true
        end
        return a.skipped == b.skipped
            and a.locked == b.locked
            and a.dynamic == b.dynamic
            and compare(a.root, b.root)
    end

    function Visual.make(node, target, withChildren)
        local class = target or node.class
        assert(fields[class], "Unsupported UI class.")
        local obj = Instance.new(class)
        local ok, why = pcall(function()
            obj.Name = node.name
            local newButton = (class == "ImageButton" or class == "TextButton") and not node.obj:IsA("GuiButton")
            local oldButton = node.obj:IsA("GuiButton") and not obj:IsA("GuiButton")
            if family[class] == "text" then
                obj.Text = ""
            end
            for _, field in ipairs(fields[class].list) do
                local value = node.values[field]
                if value == nil then
                    continue
                end
                if
                    (newButton or oldButton) and (field == "Active" or field == "Selectable" or field == "Style")
                then
                    continue
                end
                if
                    field == "Style"
                    and node.class ~= class
                    and not (obj:IsA("GuiButton") and node.obj:IsA("GuiButton"))
                then
                    continue
                end
                if field == "CanvasPosition" and not withChildren then
                    continue
                end
                if obj[field] ~= value then
                    obj[field] = value
                end
            end
            if withChildren then
                for _, child in ipairs(node.children) do
                    local component = Visual.make(child, nil, true)
                    component.Parent = obj
                end
            end
        end)
        if not ok then
            obj:Destroy()
            error(why)
        end
        return obj
    end

    function Visual.unique(parent, base)
        local used = {}
        for _, obj in ipairs(parent:GetChildren()) do
            used[obj.Name] = true
        end
        local name = base
        local suffix = 2
        while used[name] do
            name = base .. " " .. suffix
            suffix += 1
        end
        return name
    end

    function Visual.hasPackage(item)
        while item do
            if item:FindFirstChildWhichIsA("PackageLink") then
                return true
            end
            if item == StarterGui or item:IsA("Workspace") then
                break
            end
            item = item.Parent
        end
        return false
    end
    Visual.family = family
    Visual.links = links
    Visual.fields = fields
end
