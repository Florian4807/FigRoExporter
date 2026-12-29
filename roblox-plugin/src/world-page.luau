-- Review the actual visual tree in the dock. The presentation size can change
-- while the user drags the dock without changing the destination in the plan.
function ToolPages.world(ui, state)
    local body, foot, colors = ui.body, ui.foot, ui.colors
    local button, caption, card, row = ui.button, ui.caption, ui.card, ui.row
    local options, review, view = state.world, state.placement, state.view
    local source, part = WorldUI.selection(view)
    local surface = options.mode == "surface"
    local attached = options.mount == "part"
    local function redraw(keep)
        ui.report(nil)
        ui.render(keep)
    end
    local function choose(field)
        return function(value)
            options[field] = value
            redraw(true)
        end
    end
    local function input(parent, field, width)
        if not width then
            parent = ui.frame(parent, "Input" .. field, 36)
        end
        local box = create("TextBox", parent, "World" .. field, {
            Size = width or UDim2.new(1, 0, 0, 36),
            BackgroundColor3 = colors.field,
            TextColor3 = colors.text,
            TextSize = 14,
            Text = options[field],
            Font = Enum.Font.Code,
            BorderSizePixel = 0,
            ClipsDescendants = true,
            ClearTextOnFocus = false,
            MultiLine = false,
        })
        padding(box, 6, 0)
        corners(box, 6)
        box:GetPropertyChangedSignal("Text"):Connect(function()
            options[field] = box.Text
        end)
        return box
    end
    local function dimension(w, h)
        return math.round(w * 100) / 100 .. " × " .. math.round(h * 100) / 100
    end
    local header = ui.frame(body, "WorldHeader")
    flow(header, 4)
    caption(header, "WorldTitle", if review then "Review placement" else "Create world UI", 19, colors.text, true)
    caption(header, "WorldSource", short(source.Name, 70) .. "  ·  " .. source.ClassName, 13, colors.dim)
    ui.notice(body)
    local actions = row(foot, "WorldActions")
    button(actions, "WorldBack", "Back", function()
        if review then
            state.placement = nil
        else
            ui.refreshEdit()
        end
        redraw()
    end, "normal", ui.half)
    if not review then
        ToolPages.tabs(
            ui,
            body,
            { { "surface", "Surface" }, { "billboard", "Billboard" } },
            options.mode,
            choose("mode")
        )
        local target = card(body, "WorldTarget", true)
        caption(
            target,
            "TargetName",
            if part then short(part.Name, 80) elseif surface then "New sign" else "New marker",
            15,
            colors.text,
            true
        )
        if part then
            caption(
                target,
                "TargetHint",
                if surface then "Choose the face for this display." else "Faces the camera above the part.",
                13,
                colors.dim
            )
        else
            caption(
                target,
                "TargetHint",
                "Anchored in front of the camera. To use a part instead, add it to the selection in Explorer.",
                13,
                colors.dim
            )
        end
        if surface and part then
            local line
            for i, face in ipairs(WorldUI.faces) do
                local n = if ui.compact then 2 else 3
                if (i - 1) % n == 0 then
                    line = row(target, "Faces" .. i)
                end
                local item = button(
                    line,
                    "Face" .. face,
                    face,
                    function()
                        choose("face")(face)
                    end,
                    if options.face == face then "primary" else "normal",
                    if ui.compact then ui.half else UDim2.new(1 / 3, -6, 0, 36)
                )
                if ui.compact then
                    item.TextSize = 12
                end
            end
        elseif surface then
            caption(target, "SignWidth", "Width in studs", 13, colors.text)
            input(target, "studs")
        else
            for _, field in ipairs({
                { "pixels", "Display width in pixels" },
                { "offset", "Height above center in studs" },
                { "distance", "Max distance in studs" },
            }) do
                caption(target, "Label" .. field[1], field[2], 13, colors.text)
                input(target, field[1])
            end
        end
        local sizing = card(body, "WorldSize", true)
        caption(sizing, "DesignLabel", "Design size in pixels", 15, colors.text, true)
        caption(sizing, "DesignHint", "Width × height", 13, colors.dim)
        local line = row(sizing, "WorldDimensions")
        input(line, "width", ui.half).LayoutOrder = 1
        input(line, "height", ui.half).LayoutOrder = 2
        ToolPages.tabs(
            ui,
            body,
            { { "player", "StarterGui" }, { "part", "On part" } },
            options.mount,
            choose("mount")
        )
        caption(
            body,
            "WorldHelp",
            if attached
                then "Static display. Buttons cannot receive input on a part."
                else "Linked to the part with Adornee. Add your own scripts for button actions.",
            13,
            colors.dim
        )
        button(
            body,
            "WorldTop",
            if options.onTop then "Always on top · On" else "Always on top · Off",
            function()
                choose("onTop")(not options.onTop)
            end,
            if options.onTop then "accent" else "quiet"
        )
        button(actions, "PlanWorld", if ui.compact then "Review" else "Review placement", function()
            local ok, result = pcall(function()
                StudioEdit.verify(view, Selection:Get())
                return WorldUI.plan(view, options, ui.space)
            end)
            if ok then
                state.placement = result
            end
            ui.report(if ok then nil else friendly(result), "amber")
            ui.render()
        end, "primary", ui.half)
        return
    end
    local box = card(body, "Placement", true)
    caption(
        box,
        "WorldType",
        review.class .. (if surface then "  ·  " .. review.face.Name else ""),
        16,
        colors.accent,
        true
    )
    local canvas = review.canvas
    if review.capture.count <= 600 then
        local preview = ui.frame(box, "WorldPreview", 158, colors.field)
        preview.ClipsDescendants = true
        preview.Interactable = false
        corners(preview, 6)
        if typeof(preview) == "Instance" then
            local plate = ui.frame(preview, "Display", canvas.Y, Color3.fromRGB(31, 34, 42))
            plate.Size = UDim2.fromOffset(canvas.X, canvas.Y)
            plate.Position = UDim2.fromScale(0.5, 0.5)
            plate.AnchorPoint = Vector2.new(0.5, 0.5)
            plate.ClipsDescendants = true
            local zoom = create("UIScale", plate, "Fit", {})
            local function fit()
                local area = preview.AbsoluteSize
                zoom.Scale = math.max(0.001, math.min((area.X - 16) / canvas.X, (area.Y - 16) / canvas.Y))
            end
            fit()
            preview:GetPropertyChangedSignal("AbsoluteSize"):Connect(fit)
            local ok = pcall(WorldUI.design, plate, review)
            if not ok then
                preview:Destroy()
                caption(
                    box,
                    "NoPreview",
                    "Preview unavailable. Check the design before creating this copy.",
                    13,
                    colors.amber
                )
            end
        end
    end
    caption(
        box,
        "WorldCanvas",
        dimension(canvas.X, canvas.Y) .. " px  ·  " .. (if surface then "Fixed canvas" else "Fixed size"),
        14,
        colors.text,
        true
    )
    caption(
        box,
        "WorldPath",
        (if attached then "On part" else "StarterGui") .. "  /  " .. short(review.name, 100),
        14,
        colors.text
    )
    caption(box, "WorldPart", short(review.partPath, 150), 13, colors.dim)
    if not part then
        caption(
            box,
            "WorldDepth",
            (
                if surface
                    then "New sign · " .. dimension(review.partSize.X, review.partSize.Y) .. " studs"
                    else "New invisible marker"
            )
                .. " · "
                .. math.round(review.depth * 10) / 10
                .. " studs ahead at review time",
            13,
            colors.dim
        )
    end
    if not surface then
        caption(
            box,
            "WorldOffset",
            "Y offset " .. review.offset .. " studs  ·  View up to " .. review.distance .. " studs",
            13,
            colors.dim
        )
    elseif canvas.X ~= review.width or canvas.Y ~= review.height then
        caption(box, "WorldMargins", "Centered with margins to keep the original proportions.", 13, colors.dim)
    end
    if review.onTop then
        caption(box, "WorldOnTop", "Visible through objects.", 13, colors.amber)
    end
    local count = review.capture
    caption(
        body,
        "WorldIndependence",
        "Create a separate copy of "
            .. count.controls
            .. (if count.controls == 1 then " layer." else " layers.")
            .. " Scripts, tags, attributes and design links stay on the original.",
        14,
        colors.text
    )
    if count.skipped > 0 then
        caption(
            body,
            "WorldSkipped",
            count.skipped .. " unsupported branches left out, including " .. count.unsupported .. ".",
            13,
            colors.amber
        )
    end
    if count.input > 0 and attached then
        caption(body, "WorldStatic", "Static display. Use StarterGui to enable input.", 13, colors.amber)
    elseif count.input > 0 and surface and not review.canQuery then
        caption(
            body,
            "WorldQuery",
            "Input is blocked because CanQuery is off. The part will stay unchanged.",
            13,
            colors.amber
        )
    end
    caption(body, "WorldUndo", "Undo in Studio removes this placement.", 13, colors.dim)
    button(actions, "CommitWorld", if ui.compact then "Create" else "Create copy", function()
        local ok, result = pcall(WorldUI.apply, review, Selection:Get())
        state.placement = nil
        if ok then
            ui.afterEdit(result, review.class .. " created. Undo in Studio.")
        else
            ui.report(friendly(result), "amber")
            ui.render()
        end
    end, "primary", ui.half)
end
