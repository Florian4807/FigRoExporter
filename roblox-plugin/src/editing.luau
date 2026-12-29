-- Studio-native edits are local changes. They never update the design
-- baseline, so the existing conflict and protection rules still apply.
local StudioEdit = {}
do
    local function finite(n)
        return type(n) == "number" and math.abs(n) <= 10000000
    end

    function StudioEdit.locked(item)
        while item do
            if item:GetAttribute("FigRoLocked") then
                return true
            end
            item = item.Parent
        end
        return false
    end

    function StudioEdit.localTarget(item)
        local current = item
        while current do
            if
                current == StarterGui
                or current:IsA("Workspace")
                or current:IsA("ReplicatedStorage")
                or current:IsA("ServerStorage")
            then
                return true
            end
            current = current.Parent
        end
        return false
    end

    -- Run a fully planned change in one recording. Restore our own writes
    -- before cancelling too, including on hosts with limited undo support.
    function StudioEdit.record(label, write, restore)
        assert(not RunService:IsRunning(), "Stop Play before editing the design.")
        local ticket = ChangeHistoryService:TryBeginRecording("FigRoEdit", "FigRo · " .. label)
        assert(ticket, "Finish the active Studio edit before trying again.")
        local ok, why = pcall(write)
        if ok then
            ok, why = pcall(function()
                ChangeHistoryService:FinishRecording(ticket, Enum.FinishRecordingOperation.Commit)
            end)
            if ok then
                return
            end
        end
        local restored = pcall(restore)
        local cancelled = pcall(function()
            ChangeHistoryService:FinishRecording(ticket, Enum.FinishRecordingOperation.Cancel)
        end)
        assert(
            restored and cancelled,
            "Check the selection and Studio Undo. The edit could not be completely restored."
        )
        error(why)
    end

    function StudioEdit.capture(items)
        local view = { items = {}, seen = {} }
        for i, item in ipairs(items) do
            assert(not view.seen[item] and i <= 150, "Select up to 150 different layers at a time.")
            view.items[i] = item
            local state = { parent = item.Parent, name = item.Name }
            if item:IsA("GuiObject") then
                state.position, state.size, state.anchor = item.Position, item.Size, item.AnchorPoint
            end
            view.seen[item] = state
        end
        return view
    end

    function StudioEdit.verify(view, items)
        local changed = "Selection changed. Refresh and try again."
        assert(#items == #view.items, changed)
        local seen = {}
        for _, obj in ipairs(items) do
            local info = view.seen[obj]
            assert(
                info and not seen[obj] and info.parent and obj.Parent == info.parent and obj.Name == info.name,
                changed
            )
            seen[obj] = true
            if info.size then
                assert(
                    obj.Size == info.size and obj.Position == info.position and obj.AnchorPoint == info.anchor,
                    "The selected layout changed. Refresh before editing."
                )
            end
        end
    end

    -- All coordinate calculations use the inner parent in logical pixels.
    -- A UIScale on the child affects its size but not its position.
    function StudioEdit.geometry(obj)
        local parent = obj.Parent
        local unit = 1
        local p = parent
        while p and Diagnostics.accept(p) do
            local scale = p:FindFirstChildWhichIsA("UIScale")
            if scale then
                unit *= scale.Scale
            end
            p = p.Parent
        end
        local selfScale = obj:FindFirstChildWhichIsA("UIScale")
        local factor = if selfScale then selfScale.Scale else 1
        assert(unit > 0 and factor > 0, "Check for a zero UIScale.")
        local width, height = parent.AbsoluteSize.X / unit, parent.AbsoluteSize.Y / unit
        local origin = parent.AbsolutePosition
        if parent:IsA("ScrollingFrame") then
            assert(
                parent.AutomaticCanvasSize == Enum.AutomaticSize.None,
                "Use a fixed scrolling canvas before positioning its children."
            )
            width, height = parent.AbsoluteCanvasSize.X / unit, parent.AbsoluteCanvasSize.Y / unit
            origin -= parent.CanvasPosition
        end
        local pad = parent:FindFirstChildWhichIsA("UIPadding")
        if pad then
            local left = pad.PaddingLeft.Scale * width + pad.PaddingLeft.Offset
            local top = pad.PaddingTop.Scale * height + pad.PaddingTop.Offset
            origin += Vector2.new(left * unit, top * unit)
            width -= left + pad.PaddingRight.Scale * width + pad.PaddingRight.Offset
            height -= top + pad.PaddingBottom.Scale * height + pad.PaddingBottom.Offset
        end
        assert(
            width > 0 and height > 0 and finite(width) and finite(height),
            "The parent needs a visible area before editing."
        )
        local position = (obj.AbsolutePosition - origin) / unit
        local extent = obj.AbsoluteSize / unit
        return {
            x = position.X,
            y = position.Y,
            w = extent.X,
            h = extent.Y,
            parentW = width,
            parentH = height,
            factor = factor,
            unit = unit,
        }
    end

    local function validate(obj, request, view)
        assert(
            obj:IsA("GuiObject") and Diagnostics.accept(obj.Parent) and StudioEdit.localTarget(obj),
            "Select GUI controls inside a screen or frame in Explorer."
        )
        assert(not StudioEdit.locked(obj), obj.Name .. " or its parent is protected. Unlock it first.")
        assert(
            not obj.Parent:FindFirstChildWhichIsA("UIGridStyleLayout"),
            "A Studio layout controls " .. obj.Name .. ". Edit the layout or select its parent."
        )
        local parent = obj.Parent
        while parent and Diagnostics.accept(parent) do
            assert(not view.seen[parent], "Select separate layers, without their parents.")
            if parent:IsA("GuiObject") then
                assert(parent.Rotation % 360 == 0, "Choose a layer without a rotated parent.")
                assert(
                    parent.AutomaticSize == Enum.AutomaticSize.None,
                    "Fix the parent size before editing its children."
                )
            end
            parent = parent.Parent
        end
        if request.action ~= "nudge" then
            assert(obj.Rotation % 360 == 0, "Use the nudge controls for rotated layers.")
        end
        if request.action == "resize" or (request.action == "units" and request.target ~= "position") then
            assert(
                obj.AutomaticSize == Enum.AutomaticSize.None
                    and obj.SizeConstraint == Enum.SizeConstraint.RelativeXY
                    and not obj:FindFirstChildWhichIsA("UIAspectRatioConstraint")
                    and not obj:FindFirstChildWhichIsA("UISizeConstraint"),
                "A constraint or automatic size controls " .. obj.Name .. ". Its size is unchanged."
            )
        end
    end

    local function component(value, offset)
        assert(finite(value) and finite(offset), "The resulting layout value is outside the supported range.")
        return UDim.new(value, math.round(offset))
    end
    local function shifted(u, offset)
        return component(u.Scale, u.Offset + offset)
    end
    local function distance(obj, box, axis)
        local raw, actual, span
        if axis == "x" then
            raw, actual, span = obj.Size.X, box.w, box.parentW
        else
            raw, actual, span = obj.Size.Y, box.h, box.parentH
        end
        local fraction, pixels = raw.Scale * box.factor, raw.Offset * box.factor
        if
            obj.SizeConstraint ~= Enum.SizeConstraint.RelativeXY or math.abs(fraction * span + pixels - actual) > 0.01
        then
            -- A constrained object's visible size can differ from Size.
            return 0, actual
        end
        return fraction, pixels
    end
    local function anchorPosition(obj, box, axis, value)
        local old = if axis == "x" then obj.AnchorPoint.X else obj.AnchorPoint.Y
        local pos = if axis == "x" then obj.Position.X else obj.Position.Y
        local fraction, pixels = distance(obj, box, axis)
        return component(pos.Scale + (value - old) * fraction, pos.Offset + (value - old) * pixels)
    end
    local function alignParent(obj, box, axis, edge)
        local anchor = if axis == "x" then obj.AnchorPoint.X else obj.AnchorPoint.Y
        local fraction, pixels = distance(obj, box, axis)
        return component(edge + (anchor - edge) * fraction, (anchor - edge) * pixels)
    end
    local function units(value, span, mode)
        if mode == "scale" then
            return component(value.Scale + value.Offset / span, 0)
        end
        return component(0, value.Scale * span + value.Offset)
    end
    local function requireAxis(axis)
        assert(axis == "x" or axis == "y", "Choose an axis.")
    end
    local function between(value, low, high)
        return finite(value) and value >= low and value <= high
    end
    local function offsets(command, items, boxes)
        local axis = command.axis
        requireAxis(axis)
        local distribute = command.action == "distribute"
        local count = #items
        assert(
            count >= (if distribute then 3 else 2),
            if distribute then "Select at least three layers." else "Select at least two layers."
        )
        local list = {}
        local left, right, sum = math.huge, -math.huge, 0
        for i, item in ipairs(items) do
            assert(item.Parent == items[1].Parent, "Choose layers with the same parent for group alignment.")
            local box = boxes[item]
            local start = box[axis]
            local length = if axis == "x" then box.w else box.h
            left, right = math.min(left, start), math.max(right, start + length)
            sum += length
            table.insert(list, { obj = item, start = start, length = length, index = i })
        end
        local moves = {}
        if distribute then
            table.sort(list, function(a, b)
                if a.start == b.start then
                    return a.index < b.index
                end
                return a.start < b.start
            end)
            local step = (right - left - sum) / (count - 1)
            assert(step >= -0.01, "There is no room for equal gaps. Move the outer layers farther apart first.")
            local nextX = left
            for _, entry in ipairs(list) do
                moves[entry.obj] = nextX - entry.start
                nextX += step + entry.length
            end
        else
            local edge = command.value
            assert(between(edge, 0, 1), "Choose a valid edge.")
            for _, entry in ipairs(list) do
                moves[entry.obj] = left + (right - left - entry.length) * edge - entry.start
            end
        end
        return moves
    end
    function StudioEdit.plan(view, request, reader)
        local items = view.items
        local action = request.action
        assert(#items > 0, "Select at least one GUI control in Explorer.")
        local boxes = {}
        local left, top = math.huge, math.huge
        for _, obj in ipairs(items) do
            validate(obj, request, view)
            local box = if action ~= "nudge" then (reader or StudioEdit.geometry)(obj) else {}
            boxes[obj] = box
            if action == "position" then
                assert(obj.Parent == items[1].Parent, "Choose layers with the same parent to position a group.")
                left, top = math.min(left, box.x), math.min(top, box.y)
            end
        end
        local moves
        if action == "distribute" or (action == "align" and request.group) then
            moves = offsets(request, items, boxes)
        end
        local writes = {}
        local count = 0
        local function change(item, key, value)
            if value ~= item[key] then
                table.insert(writes, { item = item, property = key, before = item[key], value = value })
            end
        end
        for _, obj in ipairs(items) do
            local start = #writes
            local box = boxes[obj]
            local x, y = obj.Position.X, obj.Position.Y
            local w, h = obj.Size.X, obj.Size.Y
            if action == "nudge" then
                assert(
                    between(request.x, -10000, 10000) and between(request.y, -10000, 10000),
                    "Enter a step up to 10,000 px."
                )
                x, y = shifted(x, request.x), shifted(y, request.y)
            elseif action == "position" then
                assert(finite(request.x) or finite(request.y), "Enter X or Y.")
                if request.x ~= nil then
                    assert(finite(request.x), "Enter a valid X coordinate.")
                    x = shifted(x, request.x - left)
                end
                if request.y ~= nil then
                    assert(finite(request.y), "Enter a valid Y coordinate.")
                    y = shifted(y, request.y - top)
                end
            elseif action == "anchor" then
                assert(
                    between(request.x, 0, 1) and between(request.y, 0, 1),
                    "Anchor values must be between 0 and 1."
                )
                x = anchorPosition(obj, box, "x", request.x)
                y = anchorPosition(obj, box, "y", request.y)
                change(obj, "AnchorPoint", Vector2.new(request.x, request.y))
            elseif moves then
                if request.axis == "x" then
                    x = shifted(x, moves[obj])
                else
                    y = shifted(y, moves[obj])
                end
            elseif action == "align" then
                requireAxis(request.axis)
                assert(between(request.value, 0, 1), "Choose a valid edge.")
                if request.axis == "x" then
                    x = alignParent(obj, box, "x", request.value)
                else
                    y = alignParent(obj, box, "y", request.value)
                end
            elseif action == "units" then
                local target = request.target
                assert(
                    target == "position" or target == "size" or target == "both",
                    "Choose position, size or both."
                )
                assert(request.mode == "scale" or request.mode == "pixels", "Choose scale or pixels.")
                if target ~= "size" then
                    x, y = units(x, box.parentW, request.mode), units(y, box.parentH, request.mode)
                end
                if target ~= "position" then
                    w, h = units(w, box.parentW, request.mode), units(h, box.parentH, request.mode)
                    if request.mode == "pixels" then
                        assert(
                            (box.w <= 0 or w.Offset > 0) and (box.h <= 0 or h.Offset > 0),
                            "Pixel rounding would collapse a layer. Increase its size first."
                        )
                    end
                end
            elseif action == "resize" then
                local width, height = request.w, request.h
                assert(width or height, "Enter a width or height.")
                if request.proportional then
                    assert(not (width and height), "Enter just one dimension to keep proportions.")
                    assert(box.w > 0 and box.h > 0, "Both dimensions must be positive.")
                    if width then
                        height = width * box.h / box.w
                    else
                        width = height * box.w / box.h
                    end
                end
                local function resize(raw, requested, span)
                    if requested == nil then
                        return raw
                    end
                    assert(between(requested, 1, 100000), "Use a size between 1 and 100,000 px.")
                    local goal = requested / box.factor
                    if raw.Scale ~= 0 then
                        return component(goal / span, 0)
                    end
                    return component(0, math.max(1, math.round(goal)))
                end
                w, h = resize(w, width, box.parentW), resize(h, height, box.parentH)
            else
                error("Unknown editing action.")
            end
            if action == "resize" or (action == "units" and request.target ~= "position") then
                change(obj, "Size", UDim2.new(w, h))
            end
            if action ~= "resize" then
                change(obj, "Position", UDim2.new(x, y))
            end
            if #writes > start then
                count += 1
            end
        end
        return writes, count
    end

    local actionNames = {
        nudge = "Nudge",
        position = "Position",
        align = "Align",
        distribute = "Distribute",
        anchor = "Change anchor",
        resize = "Resize",
        units = "Convert units",
    }
    function StudioEdit.apply(view, request, selected, reader)
        StudioEdit.verify(view, selected)
        local writes, count = StudioEdit.plan(view, request, reader)
        if count == 0 then
            return "Already at this setting."
        end
        local completed = 0
        StudioEdit.record(actionNames[request.action], function()
            for index, entry in ipairs(writes) do
                entry.item[entry.property] = entry.value
                completed = index
            end
        end, function()
            for index = completed, 1, -1 do
                local entry = writes[index]
                entry.item[entry.property] = entry.before
            end
        end)
        return "Updated " .. count .. (if count == 1 then " layer." else " layers.") .. " Undo in Studio."
    end
end
