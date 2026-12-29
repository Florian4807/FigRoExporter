function ToolPages.convert(ui, state)
    local body, colors, foot = ui.body, ui.colors, ui.foot
    local caption, card, button, row = ui.caption, ui.card, ui.button, ui.row
    local view = state.view
    local source = view.items[1]
    local target = state.targetClass
    local review = state.conversion
    local function back()
        if review then
            state.conversion = nil
        else
            state.tool = nil
            state.targetClass = nil
            state.replace = false
        end
        ui.report(nil)
        ui.render()
    end
    local actions = row(foot, "ClassActions")
    button(actions, "ClassBack", "Back", back, "normal", ui.half)
    local top = ui.frame(body, "ClassHeader")
    flow(top, 4)
    caption(top, "ClassTitle", if review then "Review conversion" else "Change class", 19, colors.text, true)
    ui.notice(body)
    if #view.items ~= 1 or not source or not allowedClasses[source.ClassName] then
        caption(body, "PickOne", "Choose one frame, image or text control in Explorer.", 14, colors.dim)
        return
    end
    caption(top, "CurrentClass", short(source.Name, 90) .. "  ·  " .. source.ClassName, 14, colors.dim)
    if not review then
        local box = card(body, "ClassOptions", true)
        caption(box, "Label", "New class", 15, colors.text, true)
        local line
        for i, name in ipairs(ClassConversion.classes) do
            if i % 2 == 1 or ui.compact then
                line = row(box, "Targets" .. i)
            end
            button(
                line,
                "To" .. name,
                name,
                function()
                    state.targetClass = name
                    ui.report(nil)
                    ui.render(true)
                end,
                if target == name then "primary" else "normal",
                if ui.compact then nil else ui.half,
                name == source.ClassName
            )
        end
        ToolPages.tabs(
            ui,
            body,
            { { "copy", "Copy" }, { "replace", "Replace" } },
            if state.replace then "replace" else "copy",
            function(id)
                state.replace = id == "replace"
                ui.report(nil)
                ui.render(true)
            end
        )
        caption(
            body,
            "ClassNote",
            if state.replace
                then "A replacement has a new Studio identity. FigRo checks for unsupported content and common references first."
                else "Creates a hidden visual copy beside the original. The copy has no scripts, tags, custom attributes or FigRo links.",
            13,
            colors.dim
        )
        button(actions, "PlanConversion", if ui.compact then "Review" else "Review change", function()
            local ok, result = pcall(function()
                StudioEdit.verify(view, Selection:Get())
                return ClassConversion.plan(source, target, state.replace, ui.referenceRoots)
            end)
            if ok then
                state.conversion = result
                ui.report(nil)
            else
                ui.report(friendly(result), "amber")
            end
            ui.render()
        end, "primary", ui.half, not target)
        return
    end
    local summary = card(body, "ClassSummary")
    caption(summary, "Target", source.ClassName .. "  →  " .. review.target, 17, colors.accent, true)
    if review.replace then
        caption(
            summary,
            "How",
            "Replace the original and keep its name, compatible properties, tags, attributes and existing children.",
            14,
            colors.text
        )
        caption(
            summary,
            "Identity",
            "This creates a different instance. Outside scripts and runtime connections may still expect the old class or object. Use a copy if unsure.",
            14,
            colors.amber
        )
        if source:GetAttribute("FigRoId") then
            caption(
                summary,
                "Link",
                "The link stays. Set the same class on the original Figma layer before the next import.",
                13,
                colors.dim
            )
        end
    else
        caption(
            summary,
            "How",
            "Create a hidden copy named "
                .. short(review.name, 120)
                .. ". Turn on Visible in Properties when ready.",
            14,
            colors.text
        )
        caption(
            summary,
            "Contents",
            "Visual objects and modifiers only. Scripts, tags, attributes and design links stay on the original.",
            13,
            colors.dim
        )
        if review.capture.skipped > 0 then
            caption(
                summary,
                "Omitted",
                review.capture.skipped
                    .. " unsupported branches left out, including "
                    .. review.capture.unsupported
                    .. ".",
                14,
                colors.amber
            )
        end
        if #review.lost > 0 then
            caption(
                summary,
                "Dropped",
                "Only on the original · " .. table.concat(review.lost, ", "),
                14,
                colors.amber
            )
        end
    end
    caption(body, "ClassUndo", "Undo in Studio restores the previous state.", 13, colors.dim)
    button(
        actions,
        "CommitConversion",
        if review.replace then "Replace" elseif ui.compact then "Copy" else "Create copy",
        function()
            local ok, result = pcall(ClassConversion.apply, review, Selection:Get(), ui.referenceRoots)
            state.conversion = nil
            if ok then
                ui.afterEdit(
                    result,
                    if review.replace then "Class changed. Undo in Studio." else "Copy created. Visible is off."
                )
            else
                ui.report(friendly(result), "amber")
                ui.render()
            end
        end,
        "primary",
        ui.half
    )
end
