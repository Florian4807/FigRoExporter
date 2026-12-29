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

local function toUDim2Position(node, parentW, parentH, insetX, insetY)
    local x, y = (node.x or 0) - (insetX or 0), (node.y or 0) - (insetY or 0)
    if positionMode == "scale" then
        -- Use scale values from schema
        if node.scaleX and node.scaleY then
            return UDim2.new(node.scaleX, 0, node.scaleY, 0)
        end
        -- Fallback: calculate scale
        if parentW == 0 or parentH == 0 then
            return UDim2.new(0, x, 0, y)
        end
        return UDim2.new(x / parentW, 0, y / parentH, 0)
    else
        -- Offset mode: use exact pixel values
        return UDim2.new(0, x, 0, y)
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

-- Figma's first transform row maps normalized layer coordinates to the
-- linear gradient parameter. Studio spans the line through the rectangle's
-- center, cut off by whichever edge is reached first. Use the design size
-- here, not the preview's zoom or the current Studio viewport.
local function gradientGeometry(gradient, matrix, node)
    if matrix == nil then
        return
    end
    local row = type(matrix) == "table" and matrix[1]
    local function finite(n)
        return type(n) == "number" and math.abs(n) < math.huge
    end
    assert(
        type(row) == "table" and finite(row[1]) and finite(row[2]) and finite(row[3]),
        "Invalid gradient transform on " .. node.name
    )
    local a, b, tx = row[1], row[2], row[3]
    local w, h = math.max(node.width, 0.001), math.max(node.height, 0.001)
    local x, y = a / w, b / h
    local magnitude = x * x + y * y
    assert(magnitude > 0 and finite(magnitude), "Invalid gradient direction on " .. node.name)
    local rotation = math.deg(math.atan2(y, x)) % 360
    local scale = math.max(math.abs(x) / w, math.abs(y) / h) / magnitude
    local shift = (0.5 - tx - (a + b) / 2) / (a * a + b * b)
    local offset = Vector2.new(a * shift, b * shift)
    assert(
        scale > 0 and finite(scale) and finite(offset.X) and finite(offset.Y),
        "Invalid gradient size on " .. node.name
    )
    gradient.Rotation = if rotation > 359.9999 then 0 else rotation
    gradient.Scale = scale
    gradient.Offset = offset
end

-- The Studio engine accepts at most 20 keypoints, including endpoints.
-- Keep the strongest color or opacity transitions instead of silently
-- falling back to the default white sequence when there are too many.
local function reduceStops(points)
    if #points <= 20 then
        return points
    end
    local selected = { 1, #points }
    while #selected < 20 do
        local largest, index, position = 0, nil, nil
        for p = 2, #selected do
            local start, stop = selected[p - 1], selected[p]
            local left, right = points[start], points[stop]
            local span = right.position - left.position
            for i = start + 1, stop - 1 do
                local point = points[i]
                local t = if span > 0 then (point.position - left.position) / span else 0
                local function errorAt(a, b, c)
                    return math.abs(c - (a + (b - a) * t))
                end
                local a, b, c = left.color, right.color, point.color
                local delta = math.max(
                    errorAt(a.r, b.r, c.r),
                    errorAt(a.g, b.g, c.g),
                    errorAt(a.b, b.b, c.b),
                    errorAt(a.a or 1, b.a or 1, c.a or 1)
                )
                if delta > largest then
                    largest, index, position = delta, i, p
                end
            end
        end
        if not index then
            break
        end
        table.insert(selected, position, index)
    end
    local result = {}
    for _, index in ipairs(selected) do
        table.insert(result, points[index])
    end
    return result
end

local function applyGradient(fill, parent, node)
    local function unit(value)
        return type(value) == "number" and value >= 0 and value <= 1
    end
    local stops = fill.gradientStops
    local message = "Invalid gradient stops on " .. node.name .. ". Re-export the layer."
    assert(type(stops) == "table" and #stops >= 1, message)
    local points = {}
    local previous = 0
    for i = 1, #stops do
        local stop = stops[i]
        local color = type(stop) == "table" and stop.color
        assert(
            type(color) == "table"
                and unit(stop.position)
                and stop.position >= previous
                and unit(color.r)
                and unit(color.g)
                and unit(color.b)
                and (color.a == nil or unit(color.a)),
            message
        )
        if i == 1 and stop.position > 0 then
            table.insert(points, { position = 0, color = color })
        end
        table.insert(points, stop)
        previous = stop.position
    end
    if previous < 1 then
        table.insert(points, { position = 1, color = points[#points].color })
    end
    local colorSeq, transSeq = {}, {}
    for _, stop in ipairs(reduceStops(points)) do
        local c = stop.color
        table.insert(colorSeq, ColorSequenceKeypoint.new(stop.position, Color3.new(c.r, c.g, c.b)))
        table.insert(transSeq, NumberSequenceKeypoint.new(stop.position, 1 - (c.a or 1)))
    end
    local gradient = Instance.new("UIGradient")
    gradient.Color = ColorSequence.new(colorSeq)
    gradient.Transparency = NumberSequence.new(transSeq)
    gradientGeometry(gradient, fill.gradientTransform, node)
    gradient.Parent = parent
end

local cornerFields = { "TopLeftRadius", "TopRightRadius", "BottomRightRadius", "BottomLeftRadius" }

-- CornerRadius reads only one of the four edges on a mixed shape. A single
-- review decision covers all four so it never silently resets a local side.
local function cornerValue(obj)
    local tl, tr, br, bl = obj.TopLeftRadius, obj.TopRightRadius, obj.BottomRightRadius, obj.BottomLeftRadius
    if tl == tr and tl == br and tl == bl then
        return tl
    end
    return { corners = { tl, tr, br, bl } }
end

-- Setting TextWrapped to false can implicitly turn TextScaled off in
-- Studio. Present the interdependent properties as one reversible choice.
local function textFit(scaled, wrapped, truncate)
    local mode = if scaled then "Scale to fit" elseif wrapped then "Wrap lines" else "Single line"
    if truncate and truncate ~= Enum.TextTruncate.None then
        return mode .. " · " .. truncate.Name
    end
    return mode
end

local function propertyValue(obj, field)
    if field == "TextFit" then
        return textFit(obj.TextScaled, obj.TextWrapped, obj.TextTruncate)
    end
    return if field == "CornerRadius" then cornerValue(obj) else obj[field]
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

-- UIPadding shrinks the coordinate space for both child sizes and layout
-- gaps. A ScrollingFrame uses its canvas as that space. Compute the two
-- reference lengths once and pass them down to every child, including the
-- children of route-only ancestors in a selection update.
local function flowDimension(pixels, reference)
    if positionMode == "scale" and reference > 0 then
        return UDim.new(pixels / reference, 0)
    end
    return UDim.new(0, pixels)
end

local function buildFlow(node, obj, parentW, parentH, route)
    local width, height = node.width, node.height
    local scroll = obj:IsA("ScrollingFrame")
    if scroll then
        local both = node.overflowDirection == "BOTH"
        local x = both or node.overflowDirection == "HORIZONTAL"
        local y = both or not x
        local canvasW = x and math.max(node.contentWidth or 0, width) or width
        local canvasH = y and math.max(node.contentHeight or 0, height) or height
        -- CanvasSize scale is relative to the frame's parent. Its zero
        -- minimum already fills the viewport, even on the non-scrolling axis.
        obj.CanvasSize = UDim2.new(
            flowDimension(if canvasW > width then canvasW else 0, parentW),
            flowDimension(if canvasH > height then canvasH else 0, parentH)
        )
        obj.ScrollingDirection = if both
            then Enum.ScrollingDirection.XY
            elseif x then Enum.ScrollingDirection.X
            else Enum.ScrollingDirection.Y
        if positionMode == "scale" then
            obj.AutomaticCanvasSize = Enum.AutomaticSize.None
            width, height = canvasW, canvasH
        else
            obj.AutomaticCanvasSize = if both
                then Enum.AutomaticSize.XY
                elseif x then Enum.AutomaticSize.X
                else Enum.AutomaticSize.Y
        end
    end
    local al = node.autoLayout
    local grid = hasTag(node, "grid")
        or (al and al.wrap == "WRAP" and not hasTag(node, "list") and not hasTag(node, "uilist"))
    if not al and not grid and not hasTag(node, "list") and not hasTag(node, "uilist") then
        return width, height, 0, 0
    end
    local horizontal = if al then al.direction == "HORIZONTAL" else grid == true
    al = al or {}
    local left, right = al.paddingLeft or 0, al.paddingRight or 0
    local top, bottom = al.paddingTop or 0, al.paddingBottom or 0
    if left ~= 0 or right ~= 0 or top ~= 0 or bottom ~= 0 then
        local padding = Instance.new("UIPadding")
        padding.PaddingTop = flowDimension(top, height)
        padding.PaddingBottom = flowDimension(bottom, height)
        padding.PaddingLeft = flowDimension(left, width)
        padding.PaddingRight = flowDimension(right, width)
        padding.Parent = obj
    end
    local innerW = math.max(0, width - left - right)
    local innerH = math.max(0, height - top - bottom)
    if route then
        return innerW, innerH, left, top
    end
    -- An AUTO parent with proportionally sized descendants can feed its own
    -- content size back into the layout. Scale starts from the measured frame.
    if node.primaryAxisSizingMode == "AUTO" and positionMode == "offset" and not scroll then
        obj.AutomaticSize = if horizontal then Enum.AutomaticSize.X else Enum.AutomaticSize.Y
    end
    local x = if horizontal then al.primaryAxisAlign else al.counterAxisAlign
    local y = if horizontal then al.counterAxisAlign else al.primaryAxisAlign
    local gap = al.spacing or 0
    local layout
    if grid then
        layout = Instance.new("UIGridLayout")
        local cross = al.crossSpacing or gap
        layout.CellPadding = UDim2.new(
            flowDimension(if horizontal then gap else cross, innerW),
            flowDimension(if horizontal then cross else gap, innerH)
        )
        if al.columns then
            layout.FillDirectionMaxCells = al.columns
        end
        for _, child in ipairs(node.children) do
            if child.visible ~= false and child.width > 0 and child.height > 0 then
                layout.CellSize =
                    UDim2.new(flowDimension(child.width, innerW), flowDimension(child.height, innerH))
                break
            end
        end
    else
        layout = Instance.new("UIListLayout")
        layout.Padding = flowDimension(gap, if horizontal then innerW else innerH)
        if x == "SPACE_BETWEEN" then
            layout.HorizontalFlex = Enum.UIFlexAlignment.SpaceBetween
        end
        if y == "SPACE_BETWEEN" then
            layout.VerticalFlex = Enum.UIFlexAlignment.SpaceBetween
        end
    end
    layout.FillDirection = if horizontal then Enum.FillDirection.Horizontal else Enum.FillDirection.Vertical
    layout.SortOrder = Enum.SortOrder.LayoutOrder
    layout.HorizontalAlignment = if x == "CENTER"
        then Enum.HorizontalAlignment.Center
        elseif x == "MAX" then Enum.HorizontalAlignment.Right
        else Enum.HorizontalAlignment.Left
    layout.VerticalAlignment = if y == "CENTER"
        then Enum.VerticalAlignment.Center
        elseif y == "MAX" then Enum.VerticalAlignment.Bottom
        else Enum.VerticalAlignment.Top
    layout.Parent = obj
    return innerW, innerH, left, top
end

local function buildUI(
    node,
    parentInstance,
    parentW,
    parentH,
    childIndex,
    bindings,
    previewRows,
    scope,
    insetX,
    insetY
)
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
        obj.TextScaled = if node.textFit then node.textFit == "scale" else node.textScaled == true
        obj.LineHeight = node.lineHeight or 1

        -- Set text color from fills
        local textColorFill = node.textColor and node.textColor[1]
        if textColorFill then
            if textColorFill.type == "SOLID" and textColorFill.color then
                obj.TextColor3 = Color3.new(textColorFill.color.r, textColorFill.color.g, textColorFill.color.b)
                obj.TextTransparency = 1 - ((textColorFill.opacity or 1) * baseOpacity)
            elseif textColorFill.type == "GRADIENT_LINEAR" then
                -- UIGradient multiplies the parent's RGB and opacity. The
                -- first stop is already in the sequence, including its alpha.
                obj.TextColor3 = Color3.new(1, 1, 1)
                obj.TextTransparency = 1 - ((textColorFill.opacity or 1) * baseOpacity)
                applyGradient(textColorFill, obj, node)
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

        obj.TextWrapped = node.textFit ~= "single" and node.textFit ~= "ellipsis"
        obj.TextTruncate = if node.textFit == "ellipsis" then Enum.TextTruncate.AtEnd else Enum.TextTruncate.None
    elseif node.isImage then
        obj = Instance.new(isButton and "ImageButton" or "ImageLabel")

        local assetId = node.assetId
        assert(type(assetId) == "string" and assetId ~= "", "Missing image for " .. node.name)
        if previewRows then
            table.insert(
                previewRows,
                { object = obj, key = assetId, layerId = node.id, width = node.width, height = node.height }
            )
        elseif imageId(assetId) == assetId then
            obj.Image = assetId
        else
            local texture = bindings and bindings.byLayer and bindings.byLayer[node.id]
                or (bindings or pool)[assetId]
            assert(texture and imageId(texture) == texture, "Match the image for " .. node.name .. " first.")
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
    obj.Position = toUDim2Position(node, parentW, parentH, insetX, insetY)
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
                obj.BackgroundTransparency = 1 - ((fill.opacity or 1) * baseOpacity)
                applyGradient(fill, obj, node)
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

        -- A Figma frame tagged as a button still has a border, even when
        -- its label is a separate TextLabel nested inside the button.
        if node.type == "TEXT" and (obj:IsA("TextLabel") or obj:IsA("TextButton") or obj:IsA("TextBox")) then
            uiStroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Contextual
        else
            uiStroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
            if node.strokeAlign == "INSIDE" then
                uiStroke.BorderStrokePosition = Enum.BorderStrokePosition.Inner
            elseif node.strokeAlign == "CENTER" then
                uiStroke.BorderStrokePosition = Enum.BorderStrokePosition.Center
            end
        end

        -- Apply line join mode: Miter by default, Round if has corner radius
        if node.type == "ELLIPSE" or node.cornerRadii or (node.cornerRadius and node.cornerRadius > 0) then
            uiStroke.LineJoinMode = Enum.LineJoinMode.Round
        else
            uiStroke.LineJoinMode = Enum.LineJoinMode.Miter
        end

        if stroke.type == "SOLID" then
            uiStroke.Color = figmaColorToColor3(stroke)
        elseif stroke.type == "GRADIENT_LINEAR" then
            uiStroke.Color = Color3.new(1, 1, 1)
            applyGradient(stroke, uiStroke, node)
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
    elseif not node.isImage and (node.cornerRadii or (node.cornerRadius and node.cornerRadius > 0)) then
        local corner = Instance.new("UICorner")
        -- Convert pixel radius to scale fraction: radius / min(width, height)
        local minDim = math.min(node.width or 100, node.height or 100)
        local function radius(px)
            return if minDim > 0 then UDim.new(px / minDim, 0) else UDim.new(0, math.round(px))
        end
        if node.cornerRadii then
            for i, field in ipairs(cornerFields) do
                corner[field] = radius(node.cornerRadii[i])
            end
        else
            corner.CornerRadius = radius(node.cornerRadius)
        end
        corner.Parent = obj
    end

    local route = scope and not scope.included["layer:" .. node.id]
    local innerW, innerH, left, top = buildFlow(node, obj, parentW, parentH, route)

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
            buildUI(child, obj, innerW, innerH, child.sourceOrder or i, bindings, previewRows, scope, left, top)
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
    "TextFit",
    "TextColor3",
    "TextTransparency",
    "TextXAlignment",
    "TextYAlignment",
    "FontFace",
    "LineHeight",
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
    UIGradient = { "Color", "Transparency", "Rotation", "Enabled", "Offset", "Scale" },
    UIStroke = {
        "Transparency",
        "StrokeSizingMode",
        "Thickness",
        "ApplyStrokeMode",
        "LineJoinMode",
        "Color",
        "Enabled",
        "BorderStrokePosition",
    },
    UIPadding = { "PaddingLeft", "PaddingTop", "PaddingRight", "PaddingBottom" },
    UIGridLayout = {
        "CellPadding",
        "CellSize",
        "SortOrder",
        "FillDirection",
        "FillDirectionMaxCells",
        "HorizontalAlignment",
        "VerticalAlignment",
    },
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
            local value = propertyValue(obj, field)
            if field == "CornerRadius" and type(value) == "table" then
                local corners = {}
                for _, radius in ipairs(value.corners) do
                    table.insert(corners, encode(radius))
                end
                values[field] = table.concat(corners, "|")
            elseif (field == "Transparency" or field == "Color") and obj.ClassName == "UIGradient" then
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

-- A scrolling canvas measures its Scale against its *parent*. A plain
-- ScreenGui may be letterboxed, so give new scrolling roots a fitted
-- viewport. Existing linked screens keep their original absolute paths.
local function needsViewport(screen, root)
    if root.robloxClass ~= "ScrollingFrame" then
        return false
    end
    for _, current in ipairs(StarterGui:GetChildren()) do
        if
            current:IsA("ScreenGui")
            and current:GetAttribute("FigRoSource") == screen:GetAttribute("FigRoSource")
        then
            for _, child in ipairs(current:GetChildren()) do
                if child:GetAttribute("FigRoId") == "layer:" .. root.id then
                    return false
                end
            end
        end
    end
    return true
end

local function stage(data, bindings, previewRows)
    local _, imageKeys, scope = validateLayout(data)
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
    local frame
    if needsViewport(screen, root) then
        frame = Instance.new("Frame")
        frame:SetAttribute("FigRoId", "screen/Viewport")
        frame.Name = "FigRoViewport"
        frame.BackgroundTransparency = 1
        frame.BorderSizePixel = 0
        frame.Parent = screen
        buildUI(root, frame, w, h, nil, bindings, previewRows, scope)
    else
        frame = buildUI(root, screen, w, h, nil, bindings, previewRows, scope)
    end
    frame.Size = if positionMode == "offset" then UDim2.fromOffset(w, h) else UDim2.fromScale(1, 1)
    frame.AnchorPoint = Vector2.new(0.5, 0.5)
    frame.Position = UDim2.fromScale(0.5, 0.5)
    local arc = Instance.new("UIAspectRatioConstraint")
    arc.AspectRatio = w / h
    arc.AspectType = Enum.AspectType.FitWithinMaxSize
    arc.DominantAxis = Enum.DominantAxis.Width
    arc.Parent = frame
    return screen, imageKeys, scope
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
        elseif not incoming and parentId and obj:IsA("UIGradient") and obj.Parent:IsA("UIStroke") then
            -- A Studio-only gradient can change the consequences of disabling
            -- its border. Invalidate any prior approval if that gradient changes.
            -- An Instance key can never match an incoming Figma ID.
            observed[obj] = { object = obj, parent = obj.Parent, fields = snapshot(obj) }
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

-- Earlier builds left these properties at Studio defaults and did not
-- record them. Treat edits to them as local, without forcing a history sync.
local function styleDefaults(obj, base)
    if obj:IsA("TextLabel") or obj:IsA("TextButton") or obj:IsA("TextBox") then
        base.LineHeight = base.LineHeight or canonical(1)
        if not base.TextFit and base.TextScaled ~= nil then
            base.TextFit = textFit(base.TextScaled == "true", base.TextWrapped == "true")
            base.TextScaled, base.TextWrapped = nil, nil
        end
    elseif obj:IsA("UIGradient") then
        base.Enabled = base.Enabled or "true"
        base.Offset = base.Offset or "0,0"
        base.Scale = base.Scale or canonical(1)
    elseif obj:IsA("UIStroke") then
        base.Enabled = base.Enabled or "true"
        base.BorderStrokePosition = base.BorderStrokePosition or "Outer"
    elseif obj:IsA("UIGridLayout") then
        base.CellSize = base.CellSize or canonical(UDim2.fromOffset(100, 100))
        base.FillDirection = base.FillDirection or "Horizontal"
        base.FillDirectionMaxCells = base.FillDirectionMaxCells or canonical(0)
        base.HorizontalAlignment = base.HorizontalAlignment or "Left"
        base.VerticalAlignment = base.VerticalAlignment or "Top"
    end
end

-- When a design loses an effect, review a reversible property edit on its
-- existing modifier. Only an importer-created child of a still-present
-- layer qualifies. A missing layer, including its entire subtree, is kept.
local function reviewRemovedStyles(previous, history, incoming, ordered, source)
    for _, live in ipairs(previous) do
        local class = live.ClassName
        if class ~= "UIGradient" and class ~= "UIStroke" and class ~= "UICorner" and class ~= "UIPadding" then
            continue
        end
        local id = live:GetAttribute("FigRoId")
        local parent = live.Parent
        local owner = parent and parent:GetAttribute("FigRoId")
        if
            incoming[id]
            or not owner
            or not incoming[owner]
            or source[owner].retired
            or id ~= owner .. "/" .. class
            or not history[parent]
            or not history[parent].children[id]
        then
            continue
        end
        local neutral = Instance.new(class)
        neutral.Name = live.Name
        neutral:SetAttribute("FigRoId", id)
        local field = if class == "UICorner" then "CornerRadius" else "Enabled"
        if class == "UIPadding" then
            neutral.PaddingTop, neutral.PaddingBottom = UDim.new(), UDim.new()
            neutral.PaddingLeft, neutral.PaddingRight = UDim.new(), UDim.new()
        elseif class == "UICorner" then
            neutral.CornerRadius = UDim.new()
        else
            neutral.Enabled = false
        end
        neutral.Parent = incoming[owner]
        incoming[id] = neutral
        table.insert(ordered, neutral)
        source[id] = {
            index = #ordered,
            class = class,
            parent = owner,
            retired = true,
            fields = if class == "UIPadding" then snapshot(neutral) else { [field] = canonical(neutral[field]) },
        }
    end
end

-- Disabling a modified stroke can hide a locally edited gradient inside it.
-- Acknowledge the whole visible effect before turning it off.
local function editedStyle(live, history, studio)
    if not history[live] then
        return "local"
    end
    local current = studio[live:GetAttribute("FigRoId")]
    if current.locked then
        return "local"
    end
    if live:IsA("UIStroke") then
        for _, child in ipairs(live:GetChildren()) do
            if child:IsA("UIGradient") and editedStyle(child, history, studio) then
                return "gradient"
            end
        end
    end
    local base = history[live]
    for field, value in pairs(current.fields) do
        if base[field] ~= value then
            return "local"
        end
    end
    return false
end

-- Decisions are supplied only by the Studio review, never by the layout.
-- Leaving a conflict undecided keeps both the local value and its old baseline.
local function planImport(data, skipped, decisions, bindings, issue)
    local staged, imageKeys, scope = stage(data, bindings)
    local incoming, ordered, source = indexTree(staged, true, imageKeys)
    local target = findScreen(staged, issue)
    assert(
        not scope or target,
        "Selection update needs the linked screen. Import the whole screen in this place first."
    )
    local plan = {
        staged = staged,
        scope = scope,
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
    for _, live in ipairs(previous) do
        if history[live].format == 2 then
            styleDefaults(live, history[live])
        end
    end
    local scopedPrevious = previous
    local function included(id)
        return not scope or scope.included[id:match("^[^/]+")]
    end
    if scope then
        -- The path is only for routing. Never migrate, restyle or write any
        -- ancestor, and never treat an omitted sibling as a deleted layer.
        local names = {}
        for _, id in ipairs(data.selection) do
            local key = "layer:" .. id
            assert(
                existing[key],
                "Selected layer " .. incoming[key].Name .. " is missing in Studio. Review the whole screen first."
            )
            table.insert(names, existing[key].Name)
        end
        scope.label = if #names == 1 then names[1] else tostring(#names) .. " selected layers"
        scopedPrevious = {}
        local function collectBranch(obj)
            if history[obj] then
                table.insert(scopedPrevious, obj)
            end
            for _, child in ipairs(obj:GetChildren()) do
                collectBranch(child)
            end
        end
        for _, id in ipairs(data.selection) do
            collectBranch(existing["layer:" .. id])
        end
        local rootId = "layer:" .. data.root.id
        local baseline = history[existing[rootId]]
        assert(
            baseline and baseline.format == 2 and baseline.Size == source[rootId].fields.Size,
            "Screen sizing differs. Use the original sizing mode or review the whole screen first."
        )
    end
    -- A second layout would have no predictable effect. Removing one can
    -- affect scripts and local children. Let the user decide in Explorer.
    for _, live in ipairs(scopedPrevious) do
        if live:IsA("UIGridStyleLayout") then
            local owner = live.Parent:GetAttribute("FigRoId")
            if incoming[owner] and not incoming[live:GetAttribute("FigRoId")] then
                blockImport(
                    issue,
                    "The layout under " .. live.Parent.Name .. " changed. Review its Studio layout first.",
                    "Layout changed",
                    live,
                    incoming[owner],
                    "The old layout still controls its children. Restore the original layout in Figma, or move the old Studio layout outside the screen and review the export again."
                )
            end
        end
    end
    reviewRemovedStyles(scopedPrevious, history, incoming, ordered, source)
    local omitted, reserved, conflicts = {}, {}, {}
    for _, design in ipairs(ordered) do
        local id = design:GetAttribute("FigRoId")
        local live = existing[id]
        local parent = design ~= staged and existing[design.Parent:GetAttribute("FigRoId")] or nil
        if not included(id) then
            if design:IsA("GuiObject") then
                assert(
                    live and live.Parent == parent and live.ClassName == design.ClassName,
                    "The path to " .. design.Name .. " changed. Review the whole screen first."
                )
                local base, fields = history[live], source[id].fields
                local message = "Sizing or padding changed on "
                    .. design.Name
                    .. ". Review the whole screen first."
                assert(base.Size == fields.Size and base.CanvasSize == fields.CanvasSize, message)
                local padKey = id .. "/UIPadding"
                local before = history[existing[padKey]]
                local after = source[padKey] and source[padKey].fields
                if before or after then
                    for _, field in ipairs(properties.UIPadding) do
                        assert((before and before[field] or "0/0") == (after and after[field] or "0/0"), message)
                    end
                end
            end
            continue
        end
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
            styleDefaults(live, base)
            local styleConflict = source[id].retired
                and not live:IsA("UIPadding")
                and editedStyle(live, history, studio)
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
                    before = propertyValue(live, field),
                    after = propertyValue(design, field),
                    reason = reason,
                }
            end
            local function update(field, requested)
                local value = propertyValue(design, field)
                if field == "TextFit" then
                    change(live, "TextScaled", design.TextScaled)
                    change(live, "TextWrapped", design.TextWrapped)
                    change(live, "TextTruncate", design.TextTruncate)
                elseif field == "CornerRadius" and type(value) == "table" then
                    for i, property in ipairs(cornerFields) do
                        change(live, property, value.corners[i])
                    end
                else
                    change(live, field, value)
                end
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
                    if styleConflict and field == "Enabled" then
                        item.hint = if styleConflict == "gradient"
                            then "Turning off this border hides its edited gradient. The gradient stays attached."
                            else "Turning off this effect hides your Studio edits. You can turn it back on later."
                    end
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
                elseif styleConflict or localEdit(field) or (isText and keepText) then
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
                if design:IsA("UIGridStyleLayout") then
                    local already = parent:FindFirstChildWhichIsA("UIGridStyleLayout")
                    if already then
                        blockImport(
                            issue,
                            "A layout already controls " .. parent.Name .. ".",
                            "Existing layout",
                            already,
                            design,
                            "Keep a single layout. Move the existing layout outside the screen or remove the new layout in Figma, then review again."
                        )
                    end
                end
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
    for _, live in ipairs(scopedPrevious) do
        local parent = live.Parent and source[live.Parent:GetAttribute("FigRoId")]
        if
            not incoming[live:GetAttribute("FigRoId")]
            and not (parent and parent.retired and live:IsA("UIGradient"))
        then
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
    return (a.scope and a.scope.key) == (b.scope and b.scope.key)
        and a.target == b.target
        and sameTree(a.source, b.source)
        and sameTree(a.studio, b.studio)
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
