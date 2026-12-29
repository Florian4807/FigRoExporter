-- Shared dock navigation. Review and preview are self-contained tasks, so
-- the tab strip cannot abandon a pending import or an image-matching draft.
local ToolPages = {}
function ToolPages.tabs(ui, parent, entries, selected, choose)
    local colors = ui.colors
    local bar = ui.frame(parent, "Tabs", 36, colors.surface)
    for index, entry in ipairs(entries) do
        local id, label = entry[1], entry[2]
        local active = selected == id
        local tab = ui.button(bar, "Tab" .. id, label, function()
            if not active then
                choose(id)
            end
        end, "quiet", UDim2.new(1 / #entries, 0, 0, 34))
        tab.Position = UDim2.fromScale((index - 1) / #entries, 0)
        tab.AutoButtonColor = not active
        tab.TextWrapped = false
        tab.TextSize = if ui.compact then 12 else 14
        if ui.compact then
            local inset = tab:FindFirstChild("Inset")
            inset.PaddingLeft, inset.PaddingRight = UDim.new(), UDim.new()
        end
        tab.TextColor3 = if active then colors.accent else colors.dim
        tab.Font = if active then Enum.Font.BuilderSansBold else Enum.Font.BuilderSansMedium
        if active then
            local rule = ui.frame(bar, "ActiveTab", 2, colors.accent)
            rule.Size = UDim2.new(1 / #entries, -10, 0, 2)
            rule.Position = UDim2.new((index - 1) / #entries, 5, 1, -2)
        end
    end
    return bar
end

function ToolPages.check(ui, check)
    local body, foot, colors = ui.body, ui.foot, ui.colors
    local frame, card, button, caption = ui.frame, ui.card, ui.button, ui.caption
    local result = check.result
    local incoming = check.from == "review"
    local top = frame(body, "CheckHeader")
    flow(top, 4)
    caption(top, "Title", if incoming then "Design check" else "Layout check", 20, colors.text, true)
    ui.notice(body)
    if check.loading then
        caption(top, "Progress", "Measuring text and checking visible layers…", 14, colors.dim)
        button(foot, "CancelCheck", "Cancel", ui.back)
        return
    end
    if not result then
        caption(
            top,
            "CheckHelp",
            "Select a screen, frame or control in Explorer. Check text fit, clipping, scrolling and overlapping controls.",
            14,
            colors.dim
        )
        caption(
            body,
            "ReadOnly",
            "This check is read-only. It uses the current Studio size. Switch devices in Studio to test another size.",
            13,
            colors.dim
        )
    else
        local total = #result.issues
        caption(top, "CheckSource", readablePath(check.name), 14, colors.text, true)
        caption(
            top,
            "CheckSize",
            if incoming
                then "Design size · before local edits and review choices"
                else "Studio size · snapshot of the visible layers",
            13,
            colors.dim
        )
        local summary = card(body, "CheckSummary", true)
        caption(
            summary,
            "CheckCount",
            if total == 0
                then (if result.partial then "Partial check" else "No issues found")
                else tostring(total) .. (if total == 1 then " item to check" else " items to check"),
            17,
            if total > 0 or result.partial then colors.amber else colors.mint,
            true
        )
        caption(
            summary,
            "CheckStats",
            result.objects
                .. " visible  ·  "
                .. #result.labels
                .. " with text  ·  "
                .. result.hidden
                .. " hidden",
            13,
            colors.dim
        )
        if result.partial or result.skipped > 0 then
            caption(
                summary,
                "Coverage",
                (if result.partial then "Limit reached. Try a smaller selection. " else "")
                    .. (
                        if result.skipped > 0
                            then "Rotation excluded from bounds checks on " .. result.skipped .. " layers."
                            else ""
                    ),
                13,
                colors.amber
            )
        end
        ToolPages.tabs(
            ui,
            body,
            { { "issues", "Issues" }, { "labels", "Text" }, { "layout", "Layout" } },
            check.filter,
            function(id)
                check.filter, check.page = id, 1
                ui.render()
            end
        )
        local rows = result[check.filter]
        local pageSize = 5
        local pages = math.ceil(#rows / pageSize)
        if pages > 1 then
            ui.pager(check.page, pages, function(value)
                check.page = value
                ui.render()
            end)
        end
        if #rows == 0 then
            caption(
                body,
                "CheckEmpty",
                if result.objects == 0
                    then "No visible objects. Check the screen and layer visibility."
                    elseif check.filter == "labels" then "No visible text in this selection."
                    elseif check.filter == "layout" then "No layout warnings at this size."
                    else "Open Text to see the measurements. Check other screen sizes before publishing.",
                14,
                colors.dim
            )
        end
        local first = (check.page - 1) * pageSize + 1
        for i = first, math.min(first + pageSize - 1, #rows) do
            local item = rows[i]
            local box = card(body, "Finding" .. i, true)
            caption(
                box,
                "CheckTitle" .. i,
                item.title,
                15,
                if item.severity == 1
                    then colors.danger
                    elseif item.severity == 2 then colors.amber
                    else colors.mint,
                true
            )
            caption(box, "CheckPath" .. i, readablePath(item.path), 14, colors.text, true)
            caption(box, "CheckDetail" .. i, item.description, 13, colors.dim)
            if item.item then
                button(box, "LocateCheck" .. i, "Select in Explorer", function()
                    local ok = pcall(function()
                        assert(item.item.Parent == item.parent and item.parent and item.item.Name == item.name)
                        local under = false
                        for _, root in ipairs(check.roots) do
                            if root.Parent and (root == item.item or item.item:IsDescendantOf(root)) then
                                under = true
                                break
                            end
                        end
                        assert(under)
                        Selection:Set({ item.item })
                    end)
                    if not ok then
                        ui.report("The layer changed or was moved. Check the selection again.", "amber")
                        ui.render()
                    end
                end, "accent")
            end
        end
        caption(
            body,
            "CheckNotes",
            "Values are in pixels. The 12 px text and 44 px touch guides are estimates. Intentional crops and overlays can appear here.",
            12,
            colors.dim
        )
    end
    if check.from ~= "home" then
        local line = ui.row(foot, "CheckActions")
        button(
            line,
            "Back",
            if ui.compact then "Back" elseif incoming then "Back to review" else "Back to import",
            ui.back,
            "normal",
            ui.half
        )
        button(line, "Recheck", "Check again", ui.recheck, "primary", ui.half)
    elseif result then
        local line = ui.row(foot, "CheckActions")
        button(line, "Recheck", "Recheck", ui.recheck, "normal", ui.half)
        button(
            line,
            "CheckSelection",
            if ui.compact then "Selection" else "Check selection",
            ui.checkSelection,
            "primary",
            ui.half
        )
    else
        button(foot, "CheckSelection", "Check selection", ui.checkSelection, "primary")
    end
end
