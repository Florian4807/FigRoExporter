-- Layout inspection never changes the selection, the imported screen or
-- the reviewed tree. Detached GuiObjects have no rendered TextBounds.
local Diagnostics = {}
do
    local function isText(item)
        return item:IsA("TextLabel") or item:IsA("TextButton") or item:IsA("TextBox")
    end

    local function isInput(item)
        return item:IsA("GuiButton") or item:IsA("TextBox")
    end

    local function measure(item, text, size, width, rich)
        local params = Instance.new("GetTextBoundsParams")
        local ok, value = pcall(function()
            params.Text = text
            params.Font = item.FontFace
            params.Width = width
            params.Size = size
            params.RichText = rich
            return game:GetService("TextService"):GetTextBoundsAsync(params)
        end)
        params:Destroy()
        if ok then
            return value
        end
    end

    local function dimension(value)
        return tostring(math.max(0, math.round(value)))
    end

    local function pair(w, h)
        return dimension(w) .. " × " .. dimension(h)
    end

    local function inset(pad, span, scale)
        return pad.Scale * span + pad.Offset * scale
    end

    -- For TextScaled, check the smallest readable size first. Measuring at
    -- the authored TextSize would incorrectly flag every fitted headline.
    local function inspectText(item, box, options, result)
        local content = item.Text
        local placeholder = false
        if item:IsA("TextBox") and content == "" then
            content = item.PlaceholderText
            placeholder = true
        end
        if not content:match("%S") then
            return
        end
        local w, h, scale = box.w, box.h, box.scale
        local padding = item:FindFirstChildWhichIsA("UIPadding")
        if padding then
            w -= inset(padding.PaddingLeft, w, scale) + inset(padding.PaddingRight, w, scale)
            h -= inset(padding.PaddingTop, h, scale) + inset(padding.PaddingBottom, h, scale)
        end
        w, h = math.max(0, w), math.max(0, h)
        if w < 1 or h < 1 or scale <= 0 then
            return 1, "No room for text", "Increase the layer size or reduce its padding."
        end
        local scaled = item.TextScaled
        local limit = scaled and item:FindFirstChildWhichIsA("UITextSizeConstraint")
        local minimum = if limit then limit.MinTextSize else 1
        local maximum = if limit then math.max(minimum, limit.MaxTextSize) else 100
        local size = if scaled then math.clamp(12 / scale, minimum, maximum) else item.TextSize
        local rendered, fits
        if not options.preview and not placeholder then
            local ok, bounds, fit = pcall(function()
                return item.TextBounds, item.TextFits
            end)
            if ok and bounds and bounds.Y > 0 then
                rendered, fits = bounds, fit
            end
        end
        local required
        local width = if item.TextWrapped or scaled then w / scale else 0
        if result.measures < (options.measureLimit or 500) and #content <= 32768 then
            result.measures += 1
            local ok, bounds =
                pcall(options.measure or measure, item, content, size, width, item.RichText and not placeholder)
            if ok and bounds and bounds.Y > 0 then
                local extra = math.max(0, bounds.Y - size) * (item.LineHeight - 1)
                required = Vector2.new(bounds.X * scale, (bounds.Y + extra) * scale)
            end
        end
        local detail = (if placeholder then "Placeholder" elseif scaled then "Scale test" else "Text")
            .. " · "
            .. pair(w, h)
            .. " px available."
        if required then
            detail ..= " Needs " .. pair(required.X, required.Y) .. " at " .. dimension(size * scale) .. " px."
        end
        if rendered then
            detail ..= " Drawn at " .. pair(rendered.X, rendered.Y) .. "."
        end
        local over = required and (required.X > w + 1 or required.Y > h + 1)
        -- TextFits also accounts for line breaks, truncation and the
        -- currently loaded font. Use it first on live, visible text.
        if fits == false or (over and fits == nil and (not scaled or size <= minimum)) then
            local truncated = item.TextTruncate ~= Enum.TextTruncate.None
            return 1,
                if truncated then "Text truncated" else "Text overflow",
                detail .. (if width == 0
                    then " Widen the layer or enable wrapping."
                    else " Add height or shorten the text.")
        end
        if not required and (not rendered or scaled) then
            result.unmeasured += 1
            return 2, "Measurement unavailable", detail .. " Check a smaller selection or retry after fonts load."
        end
        if size * scale < 11.99 or (scaled and over) then
            return 2, "May read below 12 px", detail .. " Give the text more room or set a minimum size."
        end
        return 3, if rendered then "Text fits" else "Estimated fit", detail
    end

    local function defaultBox(obj)
        local point, size = obj.AbsolutePosition, obj.AbsoluteSize
        local rotated = obj:IsA("GuiObject") and math.abs(obj.AbsoluteRotation) % 360 > 0.001
        return { x = point.X, y = point.Y, w = size.X, h = size.Y, rotated = rotated }
    end

    local function outside(a, b)
        return a.x < b.x - 1 or a.y < b.y - 1 or a.x + a.w > b.x + b.w + 1 or a.y + a.h > b.y + b.h + 1
    end

    local function overlap(a, b)
        local w = math.min(a.x + a.w, b.x + b.w) - math.max(a.x, b.x)
        local h = math.min(a.y + a.h, b.y + b.h) - math.max(a.y, b.y)
        return w > 1 and h > 1 and w * h > 0.2 * math.min(a.w * a.h, b.w * b.h)
    end

    function Diagnostics.accept(item)
        return item
            and (
                item:IsA("GuiObject")
                or item:IsA("ScreenGui")
                or item:IsA("SurfaceGui")
                or item:IsA("BillboardGui")
            )
    end

    function Diagnostics.selection(items)
        local unique, roots = {}, {}
        for _, item in ipairs(items) do
            if Diagnostics.accept(item) and item.Parent then
                unique[item] = true
            end
        end
        for _, item in ipairs(items) do
            if not unique[item] then
                continue
            end
            local parent = item.Parent
            while parent and not unique[parent] do
                parent = parent.Parent
            end
            if not parent then
                table.insert(roots, item)
            end
        end
        assert(#roots > 0, "Select a GUI, frame or control in Explorer first.")
        return roots
    end

    function Diagnostics.scan(roots, options)
        options = options or {}
        local result = {
            issues = {},
            labels = {},
            layout = {},
            objects = 0,
            hidden = 0,
            unmeasured = 0,
            measures = 0,
            skipped = 0,
            partial = false,
        }
        local visited, boxes, inputs = {}, {}, {}
        local steps, tests = 0, 0
        -- Inspect a selected child against clipping ancestors even when the
        -- user only selected the child. Never walk into an unrelated GUI.
        local function geometry(obj)
            if not obj or not Diagnostics.accept(obj) then
                return nil
            end
            if boxes[obj] then
                return boxes[obj]
            end
            local parent = geometry(obj.Parent)
            local box = (options.box or defaultBox)(obj)
            box.scale = if parent then parent.scale else 1
            local factor = obj:FindFirstChildWhichIsA("UIScale")
            if factor then
                box.scale *= factor.Scale
            end
            box.world = (parent and parent.world) or obj:IsA("SurfaceGui") or obj:IsA("BillboardGui")
            box.hidden = (parent and parent.hidden)
                or (if obj:IsA("GuiObject") then not obj.Visible else not obj.Enabled)
            box.clip = parent and parent.cover
            box.cover = box.clip
            if obj:IsA("ScrollingFrame") then
                -- Scrolling away from the current window is expected. The
                -- relevant limit for descendants is the scrollable canvas.
                local size = box.canvasSize or obj.AbsoluteCanvasSize
                local offset = box.origin or obj.CanvasPosition
                local direction = obj.ScrollingDirection
                box.cover = {
                    x = box.x - offset.X,
                    y = box.y - offset.Y,
                    w = if direction == Enum.ScrollingDirection.Y then box.w else math.max(box.w, size.X),
                    h = if direction == Enum.ScrollingDirection.X then box.h else math.max(box.h, size.Y),
                    canvas = true,
                    rotated = box.rotated,
                }
            elseif not obj:IsA("GuiObject") or obj.ClipsDescendants then
                box.cover = box
            end
            boxes[obj] = box
            return box
        end
        local function add(item, text, severity, title, description)
            if not severity then
                return
            end
            local row = {
                item = item,
                name = item.Name,
                parent = item.Parent,
                path = objectPath(item),
                text = text,
                severity = severity,
                title = title,
                description = description,
            }
            table.insert(if text then result.labels else result.layout, row)
            if severity < 3 then
                table.insert(result.issues, row)
            end
        end
        local function visit(item, depth)
            if visited[item] then
                return
            end
            if steps >= MAX_NODES * 4 or depth > 128 or result.objects >= MAX_NODES then
                result.partial = true
                return
            end
            visited[item] = true
            steps += 1
            if steps % 75 == 0 then
                if options.pause then
                    options.pause(result.objects)
                end
                if options.cancelled and options.cancelled() then
                    error("Layout check cancelled.")
                end
            end
            if Diagnostics.accept(item) then
                local box = geometry(item)
                if box.hidden then
                    result.hidden += 1
                    return
                end
                if item:IsA("GuiObject") and not (options.skip and options.skip(item)) then
                    result.objects += 1
                    if box.w < 1 or box.h < 1 then
                        add(item, false, 1, "No visible area", "Check the layer size and its parent constraints.")
                    else
                        if box.rotated then
                            result.skipped += 1
                        elseif box.clip and not box.clip.rotated and outside(box, box.clip) then
                            add(
                                item,
                                false,
                                2,
                                if box.clip.canvas then "Outside scroll area" else "Clipped by parent",
                                if box.clip.canvas
                                    then "Increase CanvasSize or move this layer inside the scrolling area."
                                    else "Check the parent bounds, clipping and anchor. Cropping may be intentional."
                            )
                        end
                        if isInput(item) and item.Interactable then
                            if not box.world and math.min(box.w, box.h) < 44 then
                                add(
                                    item,
                                    false,
                                    2,
                                    "Small control",
                                    pair(box.w, box.h) .. " px. Aim for at least 44 × 44 px on touch screens."
                                )
                            end
                            if not box.rotated and item.Parent then
                                local siblings = inputs[item.Parent] or {}
                                inputs[item.Parent] = siblings
                                for _, other in ipairs(siblings) do
                                    if tests >= 30000 then
                                        result.partial = true
                                        break
                                    end
                                    tests += 1
                                    if overlap(box, boxes[other]) then
                                        add(
                                            item,
                                            false,
                                            2,
                                            "Overlapping controls",
                                            "Overlaps "
                                                .. other.Name:gsub("%c", " ")
                                                .. ". Check both click areas."
                                        )
                                        break
                                    end
                                end
                                table.insert(siblings, item)
                            end
                        end
                        if isText(item) and not options.quick then
                            add(item, true, inspectText(item, box, options, result))
                        end
                    end
                end
            elseif not item:IsA("Folder") then
                return
            end
            for _, child in ipairs(item:GetChildren()) do
                if steps >= MAX_NODES * 4 or result.objects >= MAX_NODES then
                    result.partial = true
                    break
                end
                visit(child, depth + 1)
            end
        end
        for _, root in ipairs(roots) do
            visit(root, 0)
        end
        local function compare(a, b)
            if a.severity ~= b.severity then
                return a.severity < b.severity
            end
            if a.path ~= b.path then
                return a.path < b.path
            end
            return a.title < b.title
        end
        for _, rows in ipairs({ result.issues, result.labels, result.layout }) do
            table.sort(rows, compare)
        end
        return result
    end
    -- Give the incoming copy the design dimensions. An orphaned ScreenGui
    -- otherwise reports a default viewport unrelated to the design.
    function Diagnostics.incoming(plan, data, options)
        local design = plan.staged:GetChildren()[1]:Clone()
        local screen = Instance.new("ScreenGui")
        local viewport = Instance.new("Frame")
        viewport.Name = "Design"
        viewport.Size = UDim2.fromOffset(data.rootWidth or data.root.width, data.rootHeight or data.root.height)
        viewport.ClipsDescendants = true
        viewport.Parent = screen
        design.Parent = viewport
        options = options or {}
        options.preview = true
        options.skip = function(obj)
            local id = obj:GetAttribute("FigRoId")
            return not id or id == "screen/Viewport" or (plan.scope and not plan.scope.included[id])
        end
        local ok, result = pcall(Diagnostics.scan, { design }, options)
        screen:Destroy()
        if not ok then
            error(result)
        end
        for _, rows in ipairs({ result.labels, result.layout }) do
            for _, row in ipairs(rows) do
                row.item, row.parent = nil, nil
                row.path = row.path:gsub("^Design / ", "")
            end
        end
        return result
    end
end
