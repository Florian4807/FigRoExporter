-- All buttons in this view act on the same captured selection. Stale
-- fields never migrate to the next Explorer selection.
function ToolPages.edit(ui, state)
    if state.tool == "class" then
        return ToolPages.convert(ui, state)
    elseif state.tool == "world" then
        return ToolPages.world(ui, state)
    end
    local body, foot, colors = ui.body, ui.foot, ui.colors
    local button, caption, card, row = ui.button, ui.caption, ui.card, ui.row
    local plan = state.view
    local total = #plan.items
    local first = plan.items[1]
    local subject = if total == 1 then first.Name else tostring(total) .. " selected layers"
    local data = state.data
    local function apply(cmd)
        local ok, message = pcall(function()
            return StudioEdit.apply(plan, cmd, Selection:Get(), ui.geometry)
        end)
        if ok then
            ui.refreshEdit()
            state.feedback = message
        end
        ui.report(if ok then nil else friendly(message), "amber")
        ui.render(ok)
    end
    local function number(key)
        local value = data[key]
        if not value or not value:match("%S") then
            return nil
        end
        local n = tonumber(value)
        if not n or n ~= n or math.abs(n) > 1000000 then
            error("Enter a valid number in each field or leave it empty.")
        end
        return n
    end
    local function read(fn)
        local ok, command = pcall(fn)
        if not ok then
            ui.report(friendly(command), "amber")
            ui.render()
            return
        end
        apply(command)
    end
    local function pair(parent, a, b, nameX, nameY)
        local group = row(parent, a .. b)
        for _, key in ipairs({ a, b }) do
            local box = create("TextBox", group, key, {
                Size = ui.half,
                BackgroundColor3 = colors.field,
                TextColor3 = colors.text,
                TextSize = 14,
                Text = data[key] or "",
                PlaceholderText = if key == a then nameX else nameY,
                PlaceholderColor3 = colors.dim,
                TextXAlignment = Enum.TextXAlignment.Left,
                Font = Enum.Font.Code,
                BorderSizePixel = 0,
                ClearTextOnFocus = false,
                ClipsDescendants = true,
                MultiLine = false,
                LayoutOrder = if key == a then 1 else 2,
            })
            padding(box, 8, 0)
            corners(box, 6)
            box:GetPropertyChangedSignal("Text"):Connect(function()
                data[key] = box.Text
            end)
        end
    end
    local function format(n)
        return tostring(math.round(n * 100) / 100)
    end
    local head = ui.frame(body, "EditSelection")
    flow(head, 4)
    caption(
        head,
        "EditTitle",
        if total == 0 then "Edit a selection" else short(subject, 70),
        19,
        colors.text,
        true
    )
    ui.notice(body)
    local function refresh()
        ui.report(nil)
        ui.refreshEdit()
        ui.render()
    end
    if not first then
        caption(
            head,
            "EditIntro",
            state.error
                or "Select layers in Explorer to edit them. For world UI, select one screen or control and optionally a part in Workspace.",
            14,
            colors.dim
        )
        button(foot, "EditRefresh", "Use selection", refresh, "primary")
        return
    end
    local gui = true
    for _, item in ipairs(plan.items) do
        if not item:IsA("GuiObject") then
            gui = false
            break
        end
    end
    local source, part = WorldUI.selection(plan)
    local function openWorld()
        local ok, draft = pcall(function()
            StudioEdit.verify(plan, Selection:Get())
            return WorldUI.draft(plan)
        end)
        if ok then
            state.world = draft
            state.tool = "world"
        else
            ui.refreshEdit()
        end
        ui.report(if ok then nil else friendly(draft), "amber")
        ui.render()
    end
    if source and not gui then
        caption(
            head,
            "WorldIntro",
            if part
                then "Place a copy of " .. short(source.Name, 60) .. " on " .. short(part.Name, 60) .. " or above it."
                else "Create a sign or billboard from this screen. To use an existing part, add it to the selection in Explorer.",
            14,
            colors.dim
        )
        if state.feedback then
            caption(head, "EditStatus", state.feedback, 13, colors.mint)
        end
        button(foot, "EditWorld", "Create world UI", openWorld, "primary")
        return
    end
    if not gui then
        if state.feedback then
            caption(head, "EditStatus", state.feedback, 14, colors.mint)
        end
        if first:IsA("SurfaceGui") or first:IsA("BillboardGui") then
            caption(
                head,
                "EditIntro",
                "Open the display in Explorer and select a layer inside it to edit.",
                14,
                colors.dim
            )
        elseif first:IsA("BasePart") then
            caption(
                head,
                "EditIntro",
                "Add a screen or control to the selection to put a display here.",
                14,
                colors.dim
            )
        else
            caption(head, "EditIntro", "For positioning, select the controls inside a GUI.", 14, colors.dim)
        end
        button(foot, "EditRefresh", "Use selection", refresh)
        return
    end
    local anchor = first.AnchorPoint
    if total == 1 then
        local ok, box = pcall(ui.geometry or StudioEdit.geometry, first)
        local metrics = if ok
            then "X "
                .. format(box.x)
                .. "    Y "
                .. format(box.y)
                .. "     ·     "
                .. format(box.w)
                .. " × "
                .. format(box.h)
                .. " px"
            else first.ClassName
        caption(head, "EditMetrics", metrics, 13, colors.dim)
    else
        caption(head, "EditMetrics", "Locked and layout-controlled objects stop the edit.", 13, colors.dim)
    end
    caption(
        head,
        "EditStatus",
        state.feedback or "One undo step per action.",
        13,
        if state.feedback then colors.mint else colors.dim,
        false,
        18
    )
    if not source then
        button(foot, "EditRefresh", "Refresh", refresh)
    else
        local footer = row(foot, "EditActions")
        button(footer, "EditClass", if ui.compact then "Class" else "Change class", function()
            state.tool = "class"
            ui.report(nil)
            ui.render()
        end, "accent", ui.half, total ~= 1 or not allowedClasses[first.ClassName])
        button(footer, "EditWorld", if ui.compact then "World" else "World UI", openWorld, "accent", ui.half)
    end
    ToolPages.tabs(
        ui,
        body,
        { { "move", "Move" }, { "align", "Align" }, { "size", "Size" } },
        state.tab,
        function(tab)
            state.tab = tab
            ui.report(nil)
            ui.render()
        end
    )
    if state.tab == "move" then
        local box = card(body, "Movement", true)
        caption(box, "NudgeSize", "Nudge by " .. state.step .. " px", 15, colors.text, true)
        ToolPages.tabs(ui, box, { { 1, "1" }, { 4, "4" }, { 8, "8" }, { 16, "16" } }, state.step, function(step)
            state.step = step
            ui.report(nil)
            ui.render(true)
        end)
        local line = row(box, "Directions")
        local quarter = UDim2.new(0.25, -6, 0, 36)
        for _, dir in ipairs({
            { "Left", "←", -1, 0 },
            { "Up", "↑", 0, -1 },
            { "Down", "↓", 0, 1 },
            {
                "Right",
                "→",
                1,
                0,
            },
        }) do
            local b = button(line, "Nudge" .. dir[1], dir[2], function()
                apply({ action = "nudge", x = dir[3] * state.step, y = dir[4] * state.step })
            end, "accent", quarter)
            b.TextSize = 19
            b.TextWrapped = false
        end
        local exact = card(body, "ExactPosition", true)
        caption(
            exact,
            "Title",
            if total == 1 then "Top-left position" else "Group top-left",
            15,
            colors.text,
            true
        )
        caption(
            exact,
            "Help",
            "From the parent’s inner edge, in pixels. Leave a field blank to keep that axis.",
            13,
            colors.dim
        )
        pair(exact, "EditX", "EditY", "X", "Y")
        button(exact, "SetPosition", "Set position", function()
            read(function()
                return { action = "position", x = number("EditX"), y = number("EditY") }
            end)
        end, "primary")
    elseif state.tab == "align" then
        local box = card(body, "Alignment", true)
        local group = total > 1 and state.group
        caption(
            box,
            "AlignTo",
            if group then "Align within selection" else "Align to parent",
            15,
            colors.text,
            true
        )
        if total > 1 then
            ToolPages.tabs(
                ui,
                box,
                { { "parent", "Parent" }, { "group", "Group" } },
                if group then "group" else "parent",
                function(id)
                    state.group = id == "group"
                    ui.report(nil)
                    ui.render(true)
                end
            )
        end
        local third = UDim2.new(1 / 3, -6, 0, 36)
        for _, axis in ipairs({ "x", "y" }) do
            local line = row(box, "Align" .. axis)
            local full = if axis == "x" then { "Left", "Center", "Right" } else { "Top", "Middle", "Bottom" }
            local labels = if ui.compact
                then (if axis == "x" then { "L", "C", "R" } else { "T", "M", "B" })
                else full
            for index, label in ipairs(labels) do
                button(line, "Align" .. full[index], label, function()
                    apply({ action = "align", axis = axis, value = (index - 1) / 2, group = group })
                end, "normal", third)
            end
        end
        if total >= 3 then
            caption(box, "Spacing", "Equal gaps between layers", 13, colors.dim)
            local line = row(box, "SpacingAxes")
            for _, axis in ipairs({ "x", "y" }) do
                button(
                    line,
                    "Distribute" .. axis,
                    if ui.compact then axis:upper() else (if axis == "x" then "Horizontal" else "Vertical"),
                    function()
                        apply({ action = "distribute", axis = axis })
                    end,
                    "accent",
                    ui.half
                )
            end
        end
        local pivot = card(body, "Pivot", true)
        caption(
            pivot,
            "AnchorTitle",
            "Anchor" .. (if total == 1 then "  ·  " .. format(anchor.X) .. ", " .. format(anchor.Y) else ""),
            15,
            colors.text,
            true
        )
        caption(pivot, "AnchorHelp", "Move the anchor while keeping the layer in place.", 13, colors.dim)
        for y = 0, 2 do
            local line = row(pivot, "AnchorRow" .. y)
            for x = 0, 2 do
                local current = total == 1 and anchor.X == x / 2 and anchor.Y == y / 2
                local dot = button(line, "Anchor" .. x .. y, if current then "●" else "○", function()
                    apply({ action = "anchor", x = x / 2, y = y / 2 })
                end, if current then "primary" else "normal", third)
                dot.TextSize = 18
            end
        end
        pair(pivot, "PivotX", "PivotY", "X 0–1", "Y 0–1")
        button(pivot, "SetAnchor", "Set anchor", function()
            read(function()
                return { action = "anchor", x = number("PivotX"), y = number("PivotY") }
            end)
        end, "accent")
    else
        local box = card(body, "ResizeControls", true)
        caption(box, "Title", "Size in pixels", 15, colors.text, true)
        caption(
            box,
            "SizeHelp",
            if state.ratio then "Enter only a width or height." else "Leave either field blank to keep its size.",
            13,
            colors.dim
        )
        pair(box, "EditW", "EditH", if ui.compact then "W" else "Width", if ui.compact then "H" else "Height")
        button(box, "Ratio", if state.ratio then "Proportional · On" else "Proportional · Off", function()
            state.ratio = not state.ratio
            ui.report(nil)
            ui.render(true)
        end, if state.ratio then "accent" else "quiet")
        button(box, "SetSize", "Resize", function()
            read(function()
                return { action = "resize", w = number("EditW"), h = number("EditH"), proportional = state.ratio }
            end)
        end, "primary")
        local convert = card(body, "UnitControls", true)
        caption(convert, "Title", "Convert units", 15, colors.text, true)
        caption(
            convert,
            "UnitHelp",
            "Use the current layout as a reference. Pixel values round to whole numbers.",
            13,
            colors.dim
        )
        ToolPages.tabs(
            ui,
            convert,
            {
                { "position", if ui.compact then "Pos" else "Position" },
                { "sizeOnly", "Size" },
                { "both", "Both" },
            },
            state.units,
            function(value)
                state.units = value
                ui.report(nil)
                ui.render(true)
            end
        )
        local line = row(convert, "Units")
        for _, id in ipairs({ "scale", "pixels" }) do
            button(line, "Units" .. id, if id == "scale" then "Scale" else "Pixels", function()
                apply({
                    action = "units",
                    target = if state.units == "sizeOnly" then "size" else state.units,
                    mode = id,
                })
            end, "accent", ui.half)
        end
    end
    if source then
        button(body, "EditRefresh", "Refresh selection", refresh, "quiet")
    end
end
