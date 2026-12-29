local function toUDim2Size(node, parentW, parentH)
    if positionMode == "scale" then
        -- Use scale values from schema
        if node.scaleW and node.scaleH then
            return UDim2.new(node.scaleW, 0, node.scaleH, 0)
        end
        -- Fallback: calculate scale
        if parentW == 0 or parentH == 0 then
            return UDim2.new(0, node.width or 0, 0, node.height or 0)
        end
        return UDim2.new((node.width or 0) / parentW, 0, (node.height or 0) / parentH, 0)
    else
        -- Offset mode: use exact pixel values
        return UDim2.new(0, node.width or 0, 0, node.height or 0)
    end
end

local function toUDim2Position(node, parentW, parentH)
    if positionMode == "scale" then
        -- Use scale values from schema
        if node.scaleX and node.scaleY then
            return UDim2.new(node.scaleX, 0, node.scaleY, 0)
        end
        -- Fallback: calculate scale
        if parentW == 0 or parentH == 0 then
            return UDim2.new(0, node.x or 0, 0, node.y or 0)
        end
        return UDim2.new((node.x or 0) / parentW, 0, (node.y or 0) / parentH, 0)
    else
        -- Offset mode: use exact pixel values
        return UDim2.new(0, node.x or 0, 0, node.y or 0)
    end
end

local function figmaColorToColor3(fill)
    if fill and fill.type == "SOLID" and fill.color then
        return Color3.new(fill.color.r, fill.color.g, fill.color.b)
    end
    return Color3.new(1, 1, 1)
end

local function mapTextAlign(alignVertical, alignHorizontal)
    local xAlign = Enum.TextXAlignment.Center
    local yAlign = Enum.TextYAlignment.Center

    if alignHorizontal == "LEFT" then
        xAlign = Enum.TextXAlignment.Left
    elseif alignHorizontal == "RIGHT" then
        xAlign = Enum.TextXAlignment.Right
    end

    if alignVertical == "TOP" then
        yAlign = Enum.TextYAlignment.Top
    elseif alignVertical == "BOTTOM" then
        yAlign = Enum.TextYAlignment.Bottom
    end

    return xAlign, yAlign
end

-- Font ID table (sourced from Bloxporter / Roblox marketplace IDs)
local FONT_IDS = {
    Akronim = 12187368317,
    AreYouSerious = 12187363616,
    Audiowide = 12187360881,
    Barlow = 12187372847,
    Barrio = 12187371991,
    Blaka = 12187365104,
    BungeeInline = 12187370000,
    BungeeShade = 12187367666,
    Cairo = 12187377099,
    Caveat = 12187369802,
    DancingScript = 8764312106,
    FiraSans = 12187374954,
    FuzzyBubbles = 11322590111,
    Hind = 12187361116,
    HindSiliguri = 12187361378,
    Inter = 12187365364,
    Kanit = 12187373592,
    Lato = 11598289817,
    LibreBaskerville = 12187365769,
    Lobster = 8836875837,
    Lora = 12187366657,
    Montserrat = 11702779517,
    Mukta = 12187365559,
    Mulish = 12187372629,
    NanumGothic = 12187361718,
    NotoSans = 12187370747,
    NunitoSans = 12187363368,
    OpenSans = 11598121416,
    Pacifico = 12187367362,
    PlayfairDisplay = 12187374765,
    Poppins = 11702779409,
    Quicksand = 12187371324,
    Raleway = 11702779240,
    RobotoSlab = 12187368625,
    Rubik = 12187365977,
    RubikMarkerHatch = 12187367066,
    Silkscreen = 12187371840,
    Sono = 12187374537,
    SonoMonospace = 12187362578,
    Teko = 12187376174,
    WorkSans = 12187373327,

    -- Additional fonts from reference project
    Damion = 12187607722,
    NotoSerifSC = 12187376739,
    Tangerine = 12187376545,
    Prompt = 12187607287,
    Tajawal = 12187377588,
    Rajdhani = 12187375422,
    Kings = 12187371622,
    RubikBurned = 12187363148,
    NotoSerifHK = 12187366846,
    RubikMaze = 12187366475,
    IBMPlexSansJP = 12187364147,
    Monofett = 12187606783,
    UnicaOne = 12187364842,
    NotoSerifJP = 12187369639,
    Parisienne = 12187361943,
    SedgwickAveDisplay = 12187376357,
    FingerPaint = 12187375716,
    Eater = 12187372382,
    CaesarDressing = 12187368843,
    RubikIso = 12187362120,
    PT_Serif = 12187606624,
    Italianno = 12187374273,
    ShadowsIntoLight = 12187607493,
    Codystar = 12187363887,
    NotoSerifTC = 12187368093,
    Yellowtail = 12187373881,
    Nosifer = 12187377325,
    LaBelleAurore = 12187607116,
    Marhey = 12187364648,
    Frijole = 12187375194,
    GreatVibes = 12187375958,
    MPLUSRounded1c = 12188570269,
    BuilderExtended = 16658237174,
    Monoton = 12187374098,
    BuilderMono = 16658246179,
    Rye = 12187372175,
    IrishGrover = 12187376910,
    NothingYouCouldDo = 12187367901,
    FasterOne = 12187370928,
    RubikWetPaint = 12187369046,
    NotoSansHK = 12187362892,
    PTSans = 12187606934,
    BuilderSans = 16658221428,
    Arimo = 16658254058,
    FredokaOne = 12187366162,
    Fredoka = 12187375553,
}

-- Weight name → Roblox FontWeight
local WEIGHT_MAP = {
    Thin = Enum.FontWeight.Thin,
    ExtraLight = Enum.FontWeight.ExtraLight,
    Light = Enum.FontWeight.Light,
    Regular = Enum.FontWeight.Regular,
    Medium = Enum.FontWeight.Medium,
    SemiBold = Enum.FontWeight.SemiBold,
    Bold = Enum.FontWeight.Bold,
    ExtraBold = Enum.FontWeight.ExtraBold,
    Black = Enum.FontWeight.Heavy,
}

local function getWeight(styleStr)
    if not styleStr then
        return Enum.FontWeight.Regular
    end
    local style = styleStr:lower():gsub("[^a-z]", "")
    -- Match compound weights before the shorter words they contain.
    for _, key in ipairs({
        "ExtraLight",
        "ExtraBold",
        "SemiBold",
        "Thin",
        "Light",
        "Medium",
        "Black",
        "Bold",
        "Regular",
    }) do
        if style:find(key:lower(), 1, true) then
            return WEIGHT_MAP[key]
        end
    end
    return Enum.FontWeight.Regular
end

local function getStyle(styleStr)
    if styleStr and styleStr:lower():find("italic") then
        return Enum.FontStyle.Italic
    end
    return Enum.FontStyle.Normal
end

-- Normalize font family name to match table keys (remove spaces)
local function normalizeFontName(name)
    return (name or ""):gsub("%s+", "")
end

local function mapFont(fontName)
    if not fontName or not fontName.family then
        return Font.fromEnum(Enum.Font.BuilderSans)
    end

    local family = fontName.family
    local style = fontName.style or ""
    local weight = getWeight(style)
    local fontStyle = getStyle(style)

    -- Built-in Roblox fonts that should use Enum (not asset IDs)
    local builtInFonts = {
        ["Fredoka One"] = Enum.Font.FredokaOne,
        ["Fredoka"] = Enum.Font.FredokaOne,
        ["Gotham"] = Enum.Font.Gotham,
        ["GothamMedium"] = Enum.Font.GothamMedium,
        ["GothamBold"] = Enum.Font.GothamBold,
        ["GothamBlack"] = Enum.Font.GothamBlack,
        ["SourceSans"] = Enum.Font.SourceSans,
        ["SourceSansBold"] = Enum.Font.SourceSansBold,
        ["SourceSansItalic"] = Enum.Font.SourceSansItalic,
        ["SourceSansLight"] = Enum.Font.SourceSansLight,
        ["SourceSansSemibold"] = Enum.Font.SourceSansSemibold,
        ["BuilderSans"] = Enum.Font.BuilderSans,
        ["BuilderSansBold"] = Enum.Font.BuilderSansBold,
        ["BuilderSansMedium"] = Enum.Font.BuilderSansMedium,
        ["BuilderSansExtraBold"] = Enum.Font.BuilderSansExtraBold,
        ["Roboto"] = Enum.Font.Roboto,
        ["RobotoCondensed"] = Enum.Font.RobotoCondensed,
        ["RobotoMono"] = Enum.Font.RobotoMono,
    }

    if builtInFonts[family] then
        return Font.fromEnum(builtInFonts[family])
    end

    -- Try marketplace font ID
    local key = normalizeFontName(family)
    local fontId = FONT_IDS[key]

    if fontId then
        local success, result = pcall(function()
            return Font.fromId(fontId, weight, fontStyle)
        end)
        if success then
            return result
        end
    end

    -- Fallback: Try loading by Name
    local ok, result = pcall(function()
        return Font.fromName(family, weight, fontStyle)
    end)
    if ok then
        return result
    end

    -- Final fallback
    return Font.fromEnum(Enum.Font.BuilderSans)
end

--------------------------------------------------------------------------------
-- Builder
--------------------------------------------------------------------------------

local function getGradientRotation(gradientTransform)
    -- Calculate rotation from Figma's gradient transform matrix
    -- Figma gradientTransform is a 2x3 matrix [[a, b, tx], [c, d, ty]]
    if not gradientTransform or not gradientTransform[1] then
        return 0
    end

    local a = gradientTransform[1][1] or 0
    local b = gradientTransform[1][2] or 0

    local angle = math.atan2(a, b) * 180 / math.pi
    local rotation = -(angle - 90)

    -- Normalize to 0-360
    while rotation < 0 do
        rotation = rotation + 360
    end
    while rotation >= 360 do
        rotation = rotation - 360
    end

    return rotation
end

local function applyGradient(fill, parent)
    if not fill or not fill.gradientStops then
        return
    end

    local gradient = Instance.new("UIGradient")
    local colorSeq = {}
    local transSeq = {}

    for _, stop in ipairs(fill.gradientStops) do
        local time = math.clamp(stop.position, 0, 1)
        table.insert(
            colorSeq,
            ColorSequenceKeypoint.new(time, Color3.new(stop.color.r, stop.color.g, stop.color.b))
        )
        table.insert(transSeq, NumberSequenceKeypoint.new(time, 1 - (stop.color.a or 1)))
    end

    -- Ensure 0 and 1 keys
    if #colorSeq > 0 then
        if colorSeq[1].Time > 0 then
            table.insert(colorSeq, 1, ColorSequenceKeypoint.new(0, colorSeq[1].Value))
        end
        if colorSeq[#colorSeq].Time < 1 then
            table.insert(colorSeq, ColorSequenceKeypoint.new(1, colorSeq[#colorSeq].Value))
        end
        pcall(function()
            gradient.Color = ColorSequence.new(colorSeq)
        end)
    end
    if #transSeq > 0 then
        if transSeq[1].Time > 0 then
            table.insert(transSeq, 1, NumberSequenceKeypoint.new(0, transSeq[1].Value))
        end
        if transSeq[#transSeq].Time < 1 then
            table.insert(transSeq, NumberSequenceKeypoint.new(1, transSeq[#transSeq].Value))
        end
        pcall(function()
            gradient.Transparency = NumberSequence.new(transSeq)
        end)
    end

    -- Apply rotation from gradient transform
    if fill.gradientTransform then
        gradient.Rotation = getGradientRotation(fill.gradientTransform)
    end

    gradient.Parent = parent
    return gradient
end

local function hasTag(node, tagName)
    if not node.tags then
        return false
    end
    for _, t in ipairs(node.tags) do
        if t == tagName:lower() then
            return true
        end
    end
    return false
end

local function buildUI(node, parentInstance, parentW, parentH, childIndex, bindings, previewRows)
    local obj
    local baseOpacity = node.opacity or 1

    -- The previous exporter encoded classes as tags. A v2 choice always wins.
    local class = node.robloxClass
    local isButton = if class
        then class == "TextButton" or class == "ImageButton"
        else hasTag(node, "button") or hasTag(node, "btn") or hasTag(node, "textbutton") or hasTag(
            node,
            "imagebutton"
        )
    local isScroll = if class
        then class == "ScrollingFrame"
        else hasTag(node, "scroll")
            or hasTag(node, "scrollingframe")
            or (node.clipsContent and node.overflowDirection and node.overflowDirection ~= "NONE")
    local isInput = if class then class == "TextBox" else hasTag(node, "textbox") or hasTag(node, "input")
    if class == "CanvasGroup" or (not class and hasTag(node, "canvas")) then
        obj = Instance.new("CanvasGroup")
    elseif class == "ViewportFrame" or (not class and hasTag(node, "vpf")) then
        obj = Instance.new("ViewportFrame")
    elseif
        isInput
        or class == "TextLabel"
        or class == "TextButton"
        or (not class and node.type == "TEXT" and not node.isImage)
    then
        obj = Instance.new(isInput and "TextBox" or (isButton and "TextButton" or "TextLabel"))

        -- Handle rich text with segments
        if node.richText then
            obj.RichText = true
            obj.Text = node.richText
        else
            obj.Text = node.characters or ""
        end

        -- Studio stores integer text sizes, while the offline place builder
        -- retains fractions. Use the same value for both import histories.
        obj.TextSize = math.clamp(math.floor(node.fontSize or 14), 1, 100)
        obj.TextScaled = node.textScaled == true

        -- Set text color from fills
        local textColorFill = node.textColor and node.textColor[1]
        if textColorFill then
            if textColorFill.type == "SOLID" and textColorFill.color then
                obj.TextColor3 = Color3.new(textColorFill.color.r, textColorFill.color.g, textColorFill.color.b)
                obj.TextTransparency = 1 - ((textColorFill.opacity or 1) * baseOpacity)
            elseif textColorFill.type == "GRADIENT_LINEAR" and textColorFill.gradientStops then
                -- Use first gradient stop color for text
                local firstStop = textColorFill.gradientStops[1]
                if firstStop and firstStop.color then
                    obj.TextColor3 = Color3.new(firstStop.color.r, firstStop.color.g, firstStop.color.b)
                    obj.TextTransparency = 1 - ((firstStop.color.a or 1) * baseOpacity)
                end
                -- Apply gradient to text
                applyGradient(textColorFill, obj)
            end
        else
            obj.TextColor3 = Color3.new(0, 0, 0)
        end

        -- Apply text case
        if node.textCase and not node.richText then
            if node.textCase == "UPPER" then
                obj.Text = string.upper(obj.Text)
            elseif node.textCase == "LOWER" then
                obj.Text = string.lower(obj.Text)
            elseif node.textCase == "TITLE" then
                -- Title case: capitalize first letter of each word
                obj.Text = string.gsub(obj.Text, "(%w)(%w*)", function(first, rest)
                    return string.upper(first) .. string.lower(rest)
                end)
            end
        end

        obj.BackgroundTransparency = 1
        local xAlign, yAlign = mapTextAlign(node.textAlignVertical, node.textAlignHorizontal)
        obj.TextXAlignment = xAlign
        obj.TextYAlignment = yAlign
        obj.FontFace = mapFont(node.fontName)

        -- TextWrapped should be true for proper text display
        obj.TextWrapped = true
    elseif node.isImage then
        obj = Instance.new(isButton and "ImageButton" or "ImageLabel")

        local assetId = node.assetId
        assert(type(assetId) == "string" and assetId ~= "", "Missing image for " .. node.name)
        if previewRows then
            table.insert(previewRows, { object = obj, key = assetId, width = node.width, height = node.height })
        elseif assetId:match("^rbxassetid://[1-9]%d*$") then
            obj.Image = assetId
        else
            local texture = (bindings or pool)[assetId]
            assert(
                texture and texture:match("^rbxassetid://[1-9]%d*$"),
                "Match the image for " .. node.name .. " first."
            )
            obj.Image = texture
        end
        -- Force images to have clear background, prioritize image content
        obj.BackgroundTransparency = 1
        obj.ImageTransparency = 1 - (baseOpacity or 1)
        obj.ScaleType = Enum.ScaleType.Fit
    elseif isScroll then
        obj = Instance.new("ScrollingFrame")
        obj.ScrollBarThickness = 6
        obj.BackgroundTransparency = 1
        obj.CanvasSize = UDim2.new(0, node.contentWidth or 0, 0, node.contentHeight or 0)
        obj.ScrollingDirection = (node.overflowDirection == "BOTH") and Enum.ScrollingDirection.XY
            or (node.overflowDirection == "HORIZONTAL") and Enum.ScrollingDirection.X
            or Enum.ScrollingDirection.Y
        obj.AutomaticCanvasSize = (node.overflowDirection == "BOTH") and Enum.AutomaticSize.XY
            or (node.overflowDirection == "HORIZONTAL") and Enum.AutomaticSize.X
            or Enum.AutomaticSize.Y
    else
        obj = Instance.new(isButton and "TextButton" or "Frame")
        if isButton then
            obj.Text = ""
        end
        if node.type == "GROUP" or node.type == "VECTOR" then
            obj.BackgroundTransparency = 1
        end
    end

    assert(
        type(node.id) == "string" and node.id ~= "" and not node.id:find("/", 1, true),
        "Missing or invalid Figma layer ID. Re-export this design."
    )
    obj:SetAttribute("FigRoId", "layer:" .. node.id)
    obj.Name = node.name
    obj.BorderSizePixel = 0
    obj.ClipsDescendants = node.clipsContent == true
    obj.Rotation = -(node.rotation or 0)
    obj.Size = toUDim2Size(node, parentW, parentH)
    obj.Position = toUDim2Position(node, parentW, parentH)
    obj.ZIndex = childIndex or 1
    obj.LayoutOrder = childIndex or 1

    if node.visible ~= nil then
        obj.Visible = node.visible
    end

    -- Background fills
    if node.type ~= "TEXT" or node.isImage or class == "Frame" then
        local fill = node.fills and node.fills[1]

        -- Images always have transparent background to prioritize image content
        if node.isImage then
            obj.BackgroundTransparency = 1
        elseif fill then
            if fill.type == "SOLID" then
                obj.BackgroundColor3 = figmaColorToColor3(fill)
                obj.BackgroundTransparency = 1 - ((fill.opacity or 1) * baseOpacity)
            elseif fill.type == "GRADIENT_LINEAR" then
                obj.BackgroundColor3 = Color3.new(1, 1, 1)
                obj.BackgroundTransparency = 1 - baseOpacity
                applyGradient(fill, obj)
            end
        else
            if node.type ~= "GROUP" and node.type ~= "VECTOR" then
                obj.BackgroundTransparency = 1
            end
        end
    end

    -- Strokes (Borders)
    -- Image nodes are flattened PNGs, so any Figma stroke is already baked into
    -- the image itself. Re-applying a UIStroke would double it, so skip it.
    local stroke = node.strokes and node.strokes[1]
    if not node.isImage and stroke and (node.strokeWeight or 0) > 0 then
        local uiStroke = Instance.new("UIStroke")
        uiStroke.Transparency = 1 - ((stroke.opacity or 1) * baseOpacity)

        -- Use ScaledSize so strokes scale with the element
        uiStroke.StrokeSizingMode = Enum.StrokeSizingMode.ScaledSize

        -- Convert pixel thickness to scaled fraction (0-1 range)
        -- Use node's smaller dimension as reference, or font size for text
        local refSize = math.min(node.width or 100, node.height or 100)
        if node.type == "TEXT" and node.fontSize then
            refSize = node.fontSize
        end
        if refSize > 0 then
            uiStroke.Thickness = node.strokeWeight / refSize
        else
            uiStroke.Thickness = node.strokeWeight / 100
        end

        -- Apply stroke mode: Contextual for TextLabels, Border for others
        if obj:IsA("TextLabel") or obj:IsA("TextButton") or obj:IsA("TextBox") then
            uiStroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Contextual
        else
            uiStroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
        end

        -- Apply line join mode: Miter by default, Round if has corner radius
        if node.cornerRadius and node.cornerRadius > 0 then
            uiStroke.LineJoinMode = Enum.LineJoinMode.Round
        else
            uiStroke.LineJoinMode = Enum.LineJoinMode.Miter
        end

        if stroke.type == "SOLID" then
            uiStroke.Color = figmaColorToColor3(stroke)
        elseif stroke.type == "GRADIENT_LINEAR" then
            uiStroke.Color = Color3.new(1, 1, 1)
            applyGradient(stroke, uiStroke)
        end
        uiStroke.Parent = obj
    else
        if obj:IsA("GuiObject") then
            obj.BorderSizePixel = 0
        end
    end

    -- Corner radius (use Scale so it scales with the element)
    if not node.isImage and node.type == "ELLIPSE" then
        local circle = Instance.new("UICorner")
        circle.CornerRadius = UDim.new(1, 0)
        circle.Parent = obj
    elseif not node.isImage and node.cornerRadius and node.cornerRadius > 0 then
        local corner = Instance.new("UICorner")
        -- Convert pixel radius to scale fraction: radius / min(width, height)
        local minDim = math.min(node.width or 100, node.height or 100)
        if minDim > 0 then
            corner.CornerRadius = UDim.new(node.cornerRadius / minDim, 0)
        else
            corner.CornerRadius = UDim.new(0, node.cornerRadius)
        end
        corner.Parent = obj
    end

    -- Layout tags
    if hasTag(node, "grid") then
        local grid = Instance.new("UIGridLayout")
        grid.CellPadding = UDim2.new(
            0,
            node.autoLayout and node.autoLayout.spacing or 0,
            0,
            node.autoLayout and node.autoLayout.spacing or 0
        )
        grid.SortOrder = Enum.SortOrder.LayoutOrder
        grid.Parent = obj
    elseif hasTag(node, "uilist") or hasTag(node, "list") then
        local list = Instance.new("UIListLayout")
        list.Padding = UDim.new(0, node.autoLayout and node.autoLayout.spacing or 0)
        list.SortOrder = Enum.SortOrder.LayoutOrder
        list.Parent = obj
    elseif node.autoLayout then
        local al = node.autoLayout
        if node.primaryAxisSizingMode == "AUTO" then
            obj.AutomaticSize = al.direction == "VERTICAL" and Enum.AutomaticSize.Y or Enum.AutomaticSize.X
        end
        if al.paddingTop > 0 or al.paddingBottom > 0 or al.paddingLeft > 0 or al.paddingRight > 0 then
            local padding = Instance.new("UIPadding")
            padding.PaddingTop, padding.PaddingBottom = UDim.new(0, al.paddingTop), UDim.new(0, al.paddingBottom)
            padding.PaddingLeft, padding.PaddingRight = UDim.new(0, al.paddingLeft), UDim.new(0, al.paddingRight)
            padding.Parent = obj
        end
        if al.wrap == "WRAP" then
            local grid = Instance.new("UIGridLayout")
            grid.CellPadding = UDim2.new(0, al.spacing, 0, al.spacing)
            grid.SortOrder = Enum.SortOrder.LayoutOrder
            grid.Parent = obj
        else
            local list = Instance.new("UIListLayout")
            list.Padding = UDim.new(0, al.spacing)
            list.FillDirection = al.direction == "HORIZONTAL" and Enum.FillDirection.Horizontal
                or Enum.FillDirection.Vertical
            list.SortOrder = Enum.SortOrder.LayoutOrder
            local horizontal = al.direction == "HORIZONTAL"
            local x = if horizontal then al.primaryAxisAlign else al.counterAxisAlign
            local y = if horizontal then al.counterAxisAlign else al.primaryAxisAlign
            list.HorizontalAlignment = if x == "CENTER"
                then Enum.HorizontalAlignment.Center
                elseif x == "MAX" then Enum.HorizontalAlignment.Right
                else Enum.HorizontalAlignment.Left
            list.VerticalAlignment = if y == "CENTER"
                then Enum.VerticalAlignment.Center
                elseif y == "MAX" then Enum.VerticalAlignment.Bottom
                else Enum.VerticalAlignment.Top
            if x == "SPACE_BETWEEN" then
                list.HorizontalFlex = Enum.UIFlexAlignment.SpaceBetween
            end
            if y == "SPACE_BETWEEN" then
                list.VerticalFlex = Enum.UIFlexAlignment.SpaceBetween
            end
            list.Parent = obj
        end
    end

    -- Optional per-layer proportions
    -- Skip for ScrollingFrame and if explicitly disabled
    if childIndex and node.applyAspectRatio and not obj:IsA("ScrollingFrame") then
        local nodeW = node.width or 0
        local nodeH = node.height or 0
        if nodeW > 0 and nodeH > 0 then
            local aspectRatio = nodeW / nodeH
            local arc = Instance.new("UIAspectRatioConstraint")
            arc.AspectRatio = aspectRatio
            arc.AspectType = Enum.AspectType.FitWithinMaxSize
            -- DominantAxis: Width if wider, Height if taller
            arc.DominantAxis = nodeW > nodeH and Enum.DominantAxis.Width or Enum.DominantAxis.Height
            arc.Parent = obj
        end
    end

    obj.Parent = parentInstance

    -- Recurse children
    if node.children then
        for i, child in ipairs(node.children) do
            buildUI(child, obj, node.width, node.height, i, bindings, previewRows)
        end
    end

    return obj
end

--------------------------------------------------------------------------------
-- Build the incoming screen off-tree. Only properties written by this importer
-- participate in a merge. Arbitrary JSON never chooses a class or property.
local common = {
    "Name",
    "Position",
    "Size",
    "ZIndex",
    "LayoutOrder",
    "Visible",
    "AutomaticSize",
    "BackgroundTransparency",
    "BackgroundColor3",
    "BorderSizePixel",
    "ClipsDescendants",
    "Rotation",
    "AnchorPoint",
}
local textProps = {
    "Text",
    "RichText",
    "TextSize",
    "TextScaled",
    "TextColor3",
    "TextTransparency",
    "TextXAlignment",
    "TextYAlignment",
    "FontFace",
    "TextWrapped",
}
local imageProps = { "Image", "ImageTransparency", "ScaleType" }
local properties = {
    ScreenGui = { "Name" },
    TextLabel = textProps,
    TextButton = textProps,
    TextBox = textProps,
    ImageLabel = imageProps,
    ImageButton = imageProps,
    ScrollingFrame = { "CanvasSize", "ScrollBarThickness", "ScrollingDirection", "AutomaticCanvasSize" },
    UIAspectRatioConstraint = { "AspectRatio", "AspectType", "DominantAxis" },
    UICorner = { "CornerRadius" },
    UIGradient = { "Color", "Transparency", "Rotation" },
    UIStroke = { "Transparency", "StrokeSizingMode", "Thickness", "ApplyStrokeMode", "LineJoinMode", "Color" },
    UIPadding = { "PaddingLeft", "PaddingTop", "PaddingRight", "PaddingBottom" },
    UIGridLayout = { "CellPadding", "SortOrder" },
    UIListLayout = {
        "Padding",
        "FillDirection",
        "SortOrder",
        "HorizontalAlignment",
        "VerticalAlignment",
        "HorizontalFlex",
        "VerticalFlex",
    },
}

-- Roblox and standalone place builders do not agree on the spelling of
-- engine data types. Serialize components, with RGB at saved-place precision.
local function fixed(value)
    local n = math.round(value * 1000000)
    return if n == 0 then "0" else tostring(n)
end

local function canonical(value)
    local kind = typeof(value)
    if kind == "number" then
        return fixed(value)
    end
    if kind == "Color3" then
        return string.format(
            "%02x%02x%02x",
            math.round(value.R * 255),
            math.round(value.G * 255),
            math.round(value.B * 255)
        )
    elseif kind == "UDim" then
        return fixed(value.Scale) .. "/" .. tostring(value.Offset)
    elseif kind == "UDim2" then
        return canonical(value.X) .. "," .. canonical(value.Y)
    elseif kind == "Vector2" then
        return fixed(value.X) .. "," .. fixed(value.Y)
    elseif kind == "Font" then
        return value.Family .. "/" .. value.Weight.Name .. "/" .. value.Style.Name
    elseif kind == "EnumItem" then
        return value.Name
    end
    return tostring(value)
end

local function snapshot(obj, legacy)
    local values = {}
    local encode = if legacy then tostring else canonical
    local function read(fields)
        for _, field in ipairs(fields) do
            local value = obj[field]
            if (field == "Transparency" or field == "Color") and obj.ClassName == "UIGradient" then
                local stops = {}
                for _, point in ipairs(value.Keypoints) do
                    table.insert(stops, encode(point.Time) .. "=" .. encode(point.Value))
                end
                values[field] = table.concat(stops, "|")
            else
                values[field] = encode(value)
            end
        end
    end
    if obj:IsA("GuiObject") then
        read(common)
    end
    read(properties[obj.ClassName] or {})
    return values
end

local function upgradeBaseline(base, live, design, current, incoming)
    if base.format == 2 then
        return false
    end
    local oldCurrent, oldIncoming = snapshot(live, true), snapshot(design, true)
    for field in pairs(incoming) do
        if base[field] ~= nil then
            if base[field] == oldCurrent[field] then
                base[field] = current[field]
            elseif base[field] == oldIncoming[field] then
                base[field] = incoming[field]
            else
                -- Unknown historical value and a local edit. Preserve the edit.
                base[field] = "legacy:" .. tostring(base[field])
            end
        end
    end
    base.format = 2
    return true
end

local function stage(data, bindings, previewRows)
    local _, imageKeys = validateLayout(data)
    local root = data.root
    assert(type(root) == "table" and type(root.id) == "string", "Re-export the frame with FigRo.")
    local w, h = data.rootWidth or root.width, data.rootHeight or root.height
    assert(w > 0 and h > 0 and w < math.huge and h < math.huge, "Invalid screen size.")
    positionMode = data.positionMode or "scale"
    local screen = Instance.new("ScreenGui")
    screen.Name = root.name
    screen.ResetOnSpawn = false
    screen.IgnoreGuiInset = true
    screen.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
    screen:SetAttribute("FigRoSource", data.documentId .. "/" .. root.id)
    screen:SetAttribute("FigRoId", "screen")
    local frame = buildUI(root, screen, w, h, nil, bindings, previewRows)
    frame.Size = if positionMode == "offset" then UDim2.fromOffset(w, h) else UDim2.fromScale(1, 1)
    frame.AnchorPoint = Vector2.new(0.5, 0.5)
    frame.Position = UDim2.fromScale(0.5, 0.5)
    local arc = Instance.new("UIAspectRatioConstraint")
    arc.AspectRatio = w / h
    arc.AspectType = Enum.AspectType.FitWithinMaxSize
    arc.DominantAxis = Enum.DominantAxis.Width
    arc.Parent = frame
    return screen, imageKeys
end

local function objectPath(obj)
    local path = obj.Name
    local cursor = obj.Parent
    while cursor and not cursor:IsA("ScreenGui") and cursor ~= StarterGui do
        path = cursor.Name .. " / " .. path
        cursor = cursor.Parent
    end
    return path
end

-- Only the dock requests recovery details. Keep references to Studio objects
-- locally. Neither a staged instance nor a name from the file is selectable.
local function blockImport(issue, message, title, live, design, remedy, duplicate, label)
    if issue then
        issue.title = title
        issue.remedy = remedy
        issue.label = label
        issue.studio = objectPath(live)
        issue.class = live.ClassName
        issue.incoming = design and objectPath(design)
        issue.requested = design and design.ClassName
        issue.targets = { live, duplicate }
        if duplicate then
            issue.other = objectPath(duplicate)
        end
    end
    error(message)
end

-- A generated modifier is identified by its owning layer and role. Studio-only
-- children have no ID, so they never become part of an update by accident.
local function indexTree(screen, incoming, imageKeys, issue)
    local byId, ordered, observed = {}, {}, {}
    local function visit(obj, parentId)
        local id = obj:GetAttribute("FigRoId")
        if incoming and not id then
            id = parentId .. "/" .. obj.ClassName
            obj:SetAttribute("FigRoId", id)
        end
        if id then
            if byId[id] then
                local message = "Duplicate FigRo layer ID at " .. obj.Name .. ". Resolve the duplicate first."
                if incoming then
                    error(message)
                end
                blockImport(
                    issue,
                    message,
                    "Duplicate layer link",
                    byId[id],
                    nil,
                    "Two Studio objects share one link. Keep the original in this screen and move the copy outside it. Try the import again.",
                    obj
                )
            end
            byId[id] = obj
            table.insert(ordered, obj)
            -- Retain the values seen at review time. Reading a live Instance
            -- again at confirmation would also see changes made in the meantime.
            observed[id] = {
                object = if incoming then nil else obj,
                parent = if incoming then parentId else obj.Parent,
                class = obj.ClassName,
                index = if incoming then #ordered else nil,
                history = obj:GetAttribute("FigRoBase"),
                locked = obj:GetAttribute("FigRoLocked"),
                imageKey = imageKeys and imageKeys[id],
                fields = snapshot(obj),
            }
        end
        for _, child in ipairs(obj:GetChildren()) do
            visit(child, id)
        end
        if incoming then
            local base = table.clone(observed[id].fields)
            base.imageKey = observed[id].imageKey
            base.format = 2
            -- Remember children separately from the live tree so a locally
            -- deleted control is not resurrected by the next design export.
            base.children = {}
            for _, child in ipairs(obj:GetChildren()) do
                base.children[child:GetAttribute("FigRoId")] = true
            end
            obj:SetAttribute("FigRoBase", HttpService:JSONEncode(base))
        end
    end
    visit(screen)
    return byId, ordered, observed
end

local function findScreen(incoming, issue)
    local source = incoming:GetAttribute("FigRoSource")
    local match, collision
    for _, child in ipairs(StarterGui:GetChildren()) do
        if child:IsA("ScreenGui") then
            if child:GetAttribute("FigRoSource") == source then
                if match then
                    blockImport(
                        issue,
                        "Multiple screens are linked to this frame. Move extra copies outside StarterGui.",
                        "Duplicate screen link",
                        match,
                        nil,
                        "Keep one linked screen in StarterGui and move extra copies outside it. Try the import again.",
                        child
                    )
                end
                match = child
            elseif child.Name == incoming.Name then
                collision = child
            end
        end
    end
    if not match and collision then
        blockImport(
            issue,
            "A different or older screen already has this name. Rename or archive it first. FigRo will not overwrite it.",
            "Screen name in use",
            collision,
            incoming,
            "This screen has a different or missing link. To add a separate screen, give the root a different Studio name in FigRo and export again."
        )
    end
    return match
end

-- Read the last imported hierarchy before adding any incoming child IDs.
-- A removed layer can reappear under a different (even brand new) parent.
local function readHistory(previous, existing)
    local history, removedFrom = {}, {}
    for _, live in ipairs(previous) do
        local saved = assert(live:GetAttribute("FigRoBase"), "Missing history on " .. live.Name)
        local base = HttpService:JSONDecode(saved)
        base.children = base.children or {}
        history[live] = base
        for childId in pairs(base.children) do
            if not existing[childId] then
                removedFrom[childId] = live
            end
        end
    end
    return history, removedFrom
end

-- Only reserve names that Studio is keeping independently of the design.
-- Multiple layers still named alike in Figma are allowed.
local function reservedNames(parent, incoming)
    local names = {}
    for _, sibling in ipairs(parent:GetChildren()) do
        local id = sibling:GetAttribute("FigRoId")
        local design = incoming[id]
        if not id then
            names[sibling.Name] = { object = sibling, reason = "Local child already named " }
        elseif not design or design.Name ~= sibling.Name then
            names[sibling.Name] = { object = sibling, reason = "Kept Studio object already named " }
        end
    end
    return names
end

-- Text and its markup mode must travel together. Keep the two rows visible
-- so switching RichText can never be hidden inside a text-only approval.
local function reviewKey(id, field)
    return id .. "/" .. (if field == "RichText" then "Text" else field)
end

-- Decisions are supplied only by the Studio review, never by the layout.
-- Leaving a conflict undecided keeps both the local value and its old baseline.
local function planImport(data, skipped, decisions, bindings, issue)
    local staged, imageKeys = stage(data, bindings)
    local incoming, ordered, source = indexTree(staged, true, imageKeys)
    local target = findScreen(staged, issue)
    local plan = {
        staged = staged,
        target = target,
        source = source,
        studio = {},
        changes = {},
        notes = {},
        additions = {},
        updates = {},
        conflicts = {},
        remembered = 0,
        deferred = 0,
        replaced = 0,
        added = 0,
        edited = 0,
        skipped = 0,
        historyOnly = 0,
    }
    local function change(obj, field, value, attribute)
        table.insert(plan.changes, { obj = obj, field = field, value = value, attribute = attribute })
    end
    local function addition(obj)
        table.insert(plan.additions, objectPath(obj) .. "  (" .. obj.ClassName .. ")")
        plan.added += 1
    end
    if not target then
        change(staged, "Parent", StarterGui)
        for _, obj in ipairs(ordered) do
            addition(obj)
        end
        return plan
    end

    local existing, previous, studio = indexTree(target, false, nil, issue)
    plan.studio = studio
    assert(existing.screen == target, "Damaged screen metadata. Restore the original FigRo screen.")
    local history, removedFrom = readHistory(previous, existing)
    local omitted, reserved, conflicts = {}, {}, {}
    for _, design in ipairs(ordered) do
        local id = design:GetAttribute("FigRoId")
        local live = existing[id]
        local parent = design ~= staged and existing[design.Parent:GetAttribute("FigRoId")] or nil
        if removedFrom[id] and removedFrom[id] ~= parent then
            blockImport(
                issue,
                design.Name
                    .. " was removed in Studio and moved in Figma. Return it to its original parent in Figma to keep the deletion.",
                "Deleted layer moved",
                removedFrom[id],
                design,
                "This layer was deleted in Studio. Return it to its original parent in Figma and export again to keep the deletion.",
                nil,
                "Original parent"
            )
        end
        if not live and (omitted[design.Parent] or removedFrom[id]) then
            omitted[design] = true
            table.insert(plan.notes, { reason = "Removed in Studio", path = objectPath(design), key = id })
            continue
        end
        if live then
            if live.ClassName ~= design.ClassName then
                local remedy = "In Figma, select the original layer, set Class to "
                    .. live.ClassName
                    .. " in FigRo and export again."
                blockImport(
                    issue,
                    live.Name
                        .. " changed type from "
                        .. live.ClassName
                        .. " to "
                        .. design.ClassName
                        .. ". "
                        .. remedy,
                    "Class mismatch",
                    live,
                    design,
                    remedy
                )
            end
            if live ~= target and live.Parent ~= parent then
                blockImport(
                    issue,
                    live.Name .. " moved. Restore its parent or review the hierarchy first.",
                    "Layer moved",
                    live,
                    design,
                    "The linked parents differ. Undo the move in Studio or Figma so both layers share the same parent, then try again."
                )
            end
            local base = history[live]
            local current, nextValues = studio[id].fields, source[id].fields
            local dirty = upgradeBaseline(base, live, design, current, nextValues)
            local oldImage = base.Image
            local changed = false
            local function localEdit(field)
                return current[field] ~= base[field] and current[field] ~= nextValues[field]
            end
            local function designEdit(field)
                return base[field] ~= nil
                    and nextValues[field] ~= base[field]
                    and current[field] ~= nextValues[field]
            end
            local keepText = localEdit("Text") or localEdit("RichText")
            local incomingText = designEdit("Text") or designEdit("RichText")
            local function detail(field, reason)
                return {
                    key = reviewKey(id, field),
                    path = objectPath(live),
                    field = field,
                    before = live[field],
                    after = design[field],
                    reason = reason,
                }
            end
            local function update(field, requested)
                change(live, field, design[field])
                base[field] = requested
                changed = true
                plan.edited += 1
            end
            local function conflict(field, requested)
                local row = detail(field, "Both edited")
                local choice = decisions and decisions[row.key]
                local item = conflicts[row.key]
                if not item then
                    item = {
                        key = row.key,
                        path = row.path,
                        field = if field == "RichText" then "Text" else field,
                        values = {},
                    }
                    conflicts[row.key] = item
                    table.insert(plan.conflicts, item)
                    if choice == "figma" then
                        plan.replaced += 1
                    elseif choice == "studio" then
                        plan.remembered += 1
                    else
                        plan.deferred += 1
                    end
                end
                -- Text and RichText use one decision even across page breaks.
                table.insert(item.values, if field == "Text" then 1 else #item.values + 1, row)
                if choice == "figma" then
                    update(field, requested)
                elseif choice == "studio" then
                    -- Acknowledge only this incoming revision. The local value
                    -- stays protected, and a later design edit can be reviewed.
                    if base[field] ~= requested then
                        base[field] = requested
                        dirty = true
                    end
                end
            end
            for field, requested in pairs(nextValues) do
                local isText = field == "Text" or field == "RichText"
                if current[field] == requested then
                    if requested ~= base[field] then
                        base[field] = requested
                        dirty = true
                    end
                elseif field == "Name" or studio[id].locked then
                    table.insert(plan.notes, detail(field, if field == "Name" then "Studio name" else "Protected"))
                elseif localEdit(field) or (isText and keepText) then
                    if (isText and incomingText) or (not isText and designEdit(field)) then
                        conflict(field, requested)
                    else
                        table.insert(plan.notes, detail(field, "Local edit"))
                    end
                else
                    local row = detail(field)
                    table.insert(plan.updates, row)
                    if skipped and skipped[row.key] then
                        -- Do not advance the baseline for a deferred change.
                        -- The next export should offer this property again.
                        plan.skipped += 1
                    else
                        update(field, requested)
                    end
                end
            end
            -- Save a PNG key only with the accepted design image. Deferred
            -- or protected changes must keep their original association.
            if nextValues.Image and base.Image == nextValues.Image then
                local key = source[id].imageKey
                if base.imageKey ~= key and (key or oldImage ~= base.Image) then
                    base.imageKey = key
                    -- Updating Image already writes its baseline. Only a
                    -- metadata-only change should show a separate sync.
                    dirty = dirty or oldImage == base.Image
                end
            end
            for _, child in ipairs(design:GetChildren()) do
                local childId = child:GetAttribute("FigRoId")
                if not base.children[childId] then
                    base.children[childId] = true
                    dirty = true
                end
            end
            if dirty then
                plan.historyOnly += 1
            end
            if dirty or changed then
                change(live, "FigRoBase", HttpService:JSONEncode(base), true)
            end
        else
            addition(design)
            if parent then
                -- Descendants of a new subtree travel with their new parent.
                reserved[parent] = reserved[parent] or reservedNames(parent, incoming)
                local reservedName = reserved[parent][design.Name]
                if reservedName then
                    blockImport(
                        issue,
                        reservedName.reason
                            .. design.Name
                            .. " under "
                            .. objectPath(parent)
                            .. ". Give the new layer a different Studio name in Figma or rename the existing object.",
                        "Layer name in use",
                        reservedName.object,
                        design,
                        "This incoming layer has a new link. Restore the original Figma layer to update it, or give the new layer a different Studio name and export again."
                    )
                end
                change(design, "Parent", parent)
            end
        end
    end
    -- Never delete an object in response to a missing layer. It may carry a
    -- local script, another developer's work or an external reference.
    for _, live in ipairs(previous) do
        if not incoming[live:GetAttribute("FigRoId")] then
            table.insert(plan.notes, {
                reason = "Absent in Figma",
                path = objectPath(live),
                key = live:GetAttribute("FigRoId"),
            })
        end
    end
    local function compareRows(a, b)
        if a.path ~= b.path then
            return a.path < b.path
        elseif a.field ~= b.field then
            return (a.field or "") < (b.field or "")
        end
        return a.key < b.key
    end
    table.sort(plan.notes, compareRows)
    table.sort(plan.updates, compareRows)
    table.sort(plan.conflicts, compareRows)
    return plan
end

local function sameFields(a, b)
    for key, value in pairs(a) do
        if b[key] ~= value then
            return false
        end
    end
    for key in pairs(b) do
        if a[key] == nil then
            return false
        end
    end
    return true
end

local function sameTree(a, b)
    for id, old in pairs(a) do
        local new = b[id]
        if
            not new
            or new.object ~= old.object
            or new.parent ~= old.parent
            or new.class ~= old.class
            or new.index ~= old.index
            or new.history ~= old.history
            or new.locked ~= old.locked
            or new.imageKey ~= old.imageKey
            or not sameFields(old.fields, new.fields)
        then
            return false
        end
    end
    for id in pairs(b) do
        if not a[id] then
            return false
        end
    end
    return true
end

-- Selections can change the write count. Compare the inputs, including the
-- actual linked objects, before allowing any subset of the reviewed writes.
local function sameReview(a, b)
    return a.target == b.target and sameTree(a.source, b.source) and sameTree(a.studio, b.studio)
end

local function commitChanges(plan)
    for _, op in ipairs(plan.changes) do
        if op.attribute then
            op.obj:SetAttribute(op.field, op.value)
        else
            op.obj[op.field] = op.value
        end
    end
end

local function applyImport(plan)
    if #plan.changes == 0 then
        return
    end
    local recording = ChangeHistoryService:TryBeginRecording("FigRoImport", "FigRo UI import")
    assert(recording, "Cannot start an undo recording. Stop Play mode or finish the current edit.")
    local ok, message = pcall(commitChanges, plan)
    ChangeHistoryService:FinishRecording(
        recording,
        if ok then Enum.FinishRecordingOperation.Commit else Enum.FinishRecordingOperation.Cancel
    )
    if not ok then
        error(message)
    end
end
