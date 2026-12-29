-- World displays are independent, script-free copies. Capture reviewed values
-- first, then stage the new instances off-tree before opening one undo record.
local WorldUI = {}
do
    WorldUI.faces = { "Front", "Back", "Right", "Left", "Top", "Bottom" }

    function WorldUI.selection(view)
        local source, part
        for _, item in ipairs(view.items) do
            if not source and (allowedClasses[item.ClassName] or item:IsA("ScreenGui")) then
                source = item
            elseif not part and item:IsA("BasePart") and not item:IsA("Terrain") then
                part = item
            else
                return
            end
        end
        return source, part
    end
    local function measured(source)
        local target = source
        if source:IsA("ScreenGui") and source:GetAttribute("FigRoSource") then
            for _, child in ipairs(source:GetChildren()) do
                if child:IsA("GuiObject") and child:GetAttribute("FigRoId") then
                    target = child
                    break
                end
            end
        end
        if target:IsA("GuiObject") and target.Size.X.Scale == 0 and target.Size.Y.Scale == 0 then
            return target.Size.X.Offset, target.Size.Y.Offset
        end
        local ok, size = pcall(function()
            return target.AbsoluteSize
        end)
        if ok and size and size.X >= 1 and size.Y >= 1 then
            return size.X, size.Y
        end
        local aspect = target:FindFirstChildOfClass("UIAspectRatioConstraint")
        if aspect and aspect.AspectRatio > 0 then
            return 800, 800 / aspect.AspectRatio
        end
        return 800, 450
    end
    local function above(part)
        if not part then
            return 0
        end
        local cf, size = part.CFrame, part.Size
        return math.round(
            (
                math.abs(cf.RightVector.Y) * size.X
                + math.abs(cf.UpVector.Y) * size.Y
                + math.abs(cf.LookVector.Y) * size.Z
                + 2
            ) * 50
        ) / 100
    end
    function WorldUI.draft(view, width, height)
        local source, part = WorldUI.selection(view)
        assert(source, "Select one screen or control, optionally with a part.")
        if not width or not height then
            width, height = measured(source)
        end
        local w, h = math.max(1, math.round(width)), math.max(1, math.round(height))
        return {
            width = tostring(w),
            height = tostring(h),
            face = "Front",
            mode = "surface",
            mount = "player",
            studs = "8",
            pixels = tostring(math.clamp(math.min(w, 320, math.round(240 * w / h)), 1, 2048)),
            offset = tostring(above(part)),
            distance = "100",
            onTop = false,
        }
    end

    local function number(text, lo, hi, label, whole)
        local value = tonumber(text)
        assert(
            value and value >= lo and value <= hi and (not whole or value % 1 == 0),
            label
                .. " must be "
                .. (if whole then "a whole number " else "")
                .. "between "
                .. lo
                .. " and "
                .. hi
                .. "."
        )
        return value
    end

    local function faceSize(size, face)
        if face == "Top" or face == "Bottom" then
            return size.X, size.Z
        end
        if face == "Left" or face == "Right" then
            return size.Z, size.Y
        end
        return size.X, size.Y
    end

    -- Only inspect the two places where FigRo mounts displays. Never walk
    -- the full 3D workspace on a toolbar action, even in very large places.
    local function free(part, class, face)
        local function check(items)
            for _, obj in ipairs(items) do
                if
                    obj:IsA(class)
                    and (obj.Adornee == part or (not obj.Adornee and obj.Parent == part))
                    and (class == "BillboardGui" or obj.Face == face)
                then
                    error(
                        if class == "BillboardGui"
                            then "This part already has a billboard. Select a different part."
                            else "A surface already uses this face. Choose a different face or part."
                    )
                end
            end
        end
        check(part:GetChildren())
        check(StarterGui:GetDescendants())
    end

    local function place(space, studs, height)
        local camera = space.CurrentCamera
        assert(camera, "Open the 3D view and try again.")
        local viewport = camera.ViewportSize
        local ratio = if viewport.Y > 0 and viewport.X > 0 then viewport.X / viewport.Y else 1
        local depth =
            math.max(8, math.max(height, studs / ratio) * 0.7 / math.tan(math.rad(camera.FieldOfView * 0.5)))
        assert(depth < 10000, "Adjust the camera or use a smaller sign.")
        return camera.CFrame * CFrame.new(0, 0, -depth) * CFrame.Angles(0, math.pi, 0), depth
    end

    function WorldUI.plan(view, options, space, reviewed)
        space = space or workspace
        local source, part = WorldUI.selection(view)
        assert(source and StudioEdit.localTarget(source), "Select a screen or control in this place.")
        local surface = options.mode == "surface"
        assert(surface or options.mode == "billboard", "Choose a display type.")
        local attached = options.mount == "part"
        assert(attached or options.mount == "player", "Choose a destination.")
        assert(not StudioEdit.locked(source), "Unlock the selected design before copying it.")
        if not attached then
            assert(not StudioEdit.locked(StarterGui), "StarterGui is protected.")
        end
        local capture = Visual.capture(source)
        assert(capture.controls > 0, "Choose a design with at least one control or frame.")
        assert(not capture.locked, "The selection contains protected layers.")
        assert(not capture.dynamic, "Choose a design without live cameras or editable image objects.")
        local width = number(options.width, 1, 4096, "Design width", true)
        local height = number(options.height, 1, 4096, "Design height", true)
        local class = if surface then "SurfaceGui" else "BillboardGui"
        local result = {
            view = view,
            options = table.clone(options),
            capture = capture,
            space = space,
            source = source,
            part = part,
            class = class,
            attached = attached,
            width = width,
            height = height,
            onTop = options.onTop == true,
        }
        if part then
            assert(part:IsDescendantOf(space), "Choose a part in Workspace.")
            assert(
                not part.Locked and not StudioEdit.locked(part) and not Visual.hasPackage(part),
                "Choose an unlocked part outside a package."
            )
            assert(part.Archivable, "Choose a part that can be saved with the place.")
            result.partSize, result.transform, result.canQuery = part.Size, part.CFrame, part.CanQuery
            result.partName = part.Name
            result.partPath = part:GetFullName()
        else
            assert(not StudioEdit.locked(space), "Workspace is protected.")
            result.partName = Visual.unique(space, source.Name .. (if surface then " Sign" else " Marker"))
            result.partPath = "Workspace." .. result.partName
            result.canQuery = true
        end
        if surface then
            local face = if part then options.face else "Front"
            assert(table.find(WorldUI.faces, face), "Choose a valid face.")
            result.face = Enum.NormalId[face]
            if not part then
                local studs = number(options.studs, 0.25, 128, "Sign width")
                local physicalHeight = studs * height / width
                assert(
                    physicalHeight >= 0.05 and physicalHeight <= 256,
                    "Adjust the sign width. Its height must be 0.05–256 studs."
                )
                result.partSize = Vector3.new(studs, physicalHeight, 0.2)
            end
            local x, y = faceSize(result.partSize, face)
            local ratio = x / y
            -- Center on a larger canvas instead of stretching the design.
            local cw, ch = math.max(width, math.round(height * ratio)), math.max(height, math.round(width / ratio))
            assert(
                cw <= 4096 and ch <= 4096,
                "This face needs a canvas over 4096 px. Choose a closer shape or reduce the design size."
            )
            result.canvas = Vector2.new(cw, ch)
        else
            result.partSize = result.partSize or Vector3.new(0.5, 0.5, 0.5)
            local x = number(options.pixels, 1, 2048, "Display width", true)
            local y = math.round(height * x / width)
            assert(y >= 1 and y <= 2048, "Adjust the display width. Its height must be 1–2048 px.")
            result.canvas = Vector2.new(x, y)
            result.offset = number(options.offset, -2048, 2048, "Vertical offset")
            result.distance = number(options.distance, 1, 10000, "Viewing distance")
        end
        if part then
            free(part, class, result.face)
        elseif reviewed then
            result.transform, result.depth = reviewed.transform, reviewed.depth
        else
            result.transform, result.depth = place(space, result.partSize.X, result.partSize.Y)
        end
        local parent = if attached then part else StarterGui
        local name = source.Name .. (if surface then " Surface" else " Billboard")
        result.name = if parent then Visual.unique(parent, name) else name
        return result
    end

    local function fill(display, plan)
        local root = plan.capture.root
        display.ZIndexBehavior = root.values.ZIndexBehavior or Enum.ZIndexBehavior.Sibling
        display.LightInfluence = 0
        display.AlwaysOnTop = plan.onTop
        if plan.class == "SurfaceGui" then
            display.SizingMode = Enum.SurfaceGuiSizingMode.FixedSize
            display.CanvasSize = plan.canvas
            display.Face = plan.face
        else
            display.Size = UDim2.fromOffset(plan.canvas.X, plan.canvas.Y)
            display.StudsOffsetWorldSpace = Vector3.new(0, plan.offset, 0)
            display.MaxDistance = plan.distance
        end
        WorldUI.design(display, plan)
    end

    function WorldUI.design(display, plan)
        local root = plan.capture.root
        local holder = Instance.new("Frame")
        holder.Name = "Design"
        holder.AnchorPoint = Vector2.new(0.5, 0.5)
        holder.Position = UDim2.fromScale(0.5, 0.5)
        holder.Size = UDim2.fromOffset(plan.width, plan.height)
        holder.BackgroundTransparency = 1
        holder.BorderSizePixel = 0
        holder.ClipsDescendants = true
        holder.Parent = display
        if plan.class == "BillboardGui" and plan.width ~= plan.canvas.X then
            local scale = Instance.new("UIScale")
            scale.Scale = plan.canvas.X / plan.width
            scale.Parent = holder
        end
        if root.class == "ScreenGui" then
            for _, child in ipairs(root.children) do
                Visual.make(child, nil, true).Parent = holder
            end
        else
            local copy = Visual.make(root, nil, true)
            copy.AnchorPoint = Vector2.zero
            copy.SizeConstraint = Enum.SizeConstraint.RelativeXY
            copy.AutomaticSize = Enum.AutomaticSize.None
            copy.Size = UDim2.fromScale(1, 1)
            copy.Position = UDim2.new()
            copy.Visible = true
            -- The selected root's measured dimensions already include UIScale.
            local scale = copy:FindFirstChildOfClass("UIScale")
            if scale then
                scale.Scale = 1
            end
            copy.Parent = holder
        end
    end

    function WorldUI.apply(review, selected)
        StudioEdit.verify(review.view, selected)
        local plan = WorldUI.plan(review.view, review.options, review.space, review)
        local same = Visual.same(review.capture, plan.capture)
        for _, k in ipairs({
            "partName",
            "partPath",
            "partSize",
            "transform",
            "canQuery",
            "name",
            "face",
            "canvas",
        }) do
            if review[k] ~= plan[k] then
                same = false
            end
        end
        assert(same, "Design or target changed. Review the placement again.")
        local part = plan.part or Instance.new("Part")
        local display = Instance.new(plan.class)
        local ok, err = pcall(function()
            if not plan.part then
                part.Name = plan.partName
                part.Size = plan.partSize
                part.CFrame = plan.transform
                part.Anchored = true
                part.CanCollide = false
                part.CanTouch = false
                part.CanQuery = true
                part.CastShadow = false
                part.Color = Color3.fromRGB(31, 34, 42)
                part.Transparency = if plan.face then 0 else 1
            end
            display.Name = plan.name
            fill(display, plan)
            if not plan.attached then
                display.Adornee = part
                display.ResetOnSpawn = false
            end
            StudioEdit.record("Create " .. plan.class, function()
                if not plan.part then
                    part.Parent = plan.space
                end
                display.Parent = if plan.attached then part else StarterGui
            end, function()
                display.Parent = nil
                if not plan.part then
                    part.Parent = nil
                end
            end)
        end)
        if not ok then
            display:Destroy()
            if not plan.part then
                part:Destroy()
            end
            error(err)
        end
        return display
    end
end
