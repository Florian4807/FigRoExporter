function ToolPages.history(ui, h)
    local body, foot, colors = ui.body, ui.foot, ui.colors
    local card, caption, button, row = ui.card, ui.caption, ui.button, ui.row
    local function switch(id)
        ui.report(nil)
        h.detail = id
        h.confirm = nil
        ui.render()
    end
    local function back()
        switch(nil)
    end
    local function stamp(time)
        local ok, result = pcall(os.date, "%b %d, %Y  ·  %H:%M", time)
        return if ok then result else "Recent import"
    end
    local detail = h.detail and h.items[h.detail]
    local title = ui.frame(body, "HistoryHeader")
    flow(title, 4)
    caption(title, "Heading", if detail then "Import details" else "Import history", 20, colors.text, true)
    caption(
        title,
        "StorageSummary",
        if h.paused
            then "Saving paused"
            elseif h.remember then "Saved on this device"
            else "This Studio session only",
        13,
        if h.paused then colors.amber else colors.dim
    )
    ui.notice(body)
    if h.warning then
        caption(body, "HistoryWarning", h.warning, 13, colors.amber)
    end
    if h.confirm then
        local box = card(body, "HistoryQuestion")
        local copy = {
            enable = {
                "Save history on this device?",
                "FigRo will save recent and future imports in this Studio account’s local plugin settings, including design names, text and image IDs. Anyone with access to these files can read them. ZIPs and thumbnails stay out.",
                "Save history",
            },
            disable = {
                "Stop saving history?",
                "This removes the saved list from this device. Entries stay in this session until Studio closes.",
                "Stop saving",
            },
            clear = {
                "Clear import history?",
                "This removes the list and replay copies. Your Studio screens and uploaded images stay in place.",
                "Clear list",
            },
            forget = {
                "Forget this import?",
                "This removes just the entry and its review copy. Your Studio screen stays in place.",
                "Forget",
            },
            reload = {
                "Reload saved history?",
                "Replace the current session list with the latest saved copy. Unsaved entries will be lost.",
                "Reload",
            },
            erase = {
                "Remove saved history?",
                "Discard the unreadable settings for history on this device. Your session entries stay here.",
                "Remove",
            },
        }
        local action = h.confirm
        local content = copy[action]
        caption(box, "Question", content[1], 17, colors.text, true)
        caption(box, "What", content[2], 14, colors.dim)
        local actions = row(foot, "HistoryConfirmations")
        button(actions, "CancelHistory", "Cancel", function()
            h.confirm = nil
            ui.render()
        end, "normal", ui.half)
        button(actions, "ConfirmHistory", content[3], function()
            if action == "reload" then
                ui.reloadHistory()
                return
            elseif action == "enable" or action == "disable" or action == "erase" then
                ImportHistory.remember(h, action == "enable")
            else
                ImportHistory.remove(h, if action == "forget" then h.detail else nil)
            end
            back()
        end, "primary", ui.half)
        return
    end
    local function confirm(action)
        ui.report(nil)
        h.confirm = action
        ui.render()
    end
    if detail then
        local box = card(body, "HistoryDetail")
        caption(box, "HistoryName", short(detail.name, 140), 17, colors.text, true)
        caption(
            box,
            "HistoryDate",
            stamp(detail.time) .. "  ·  " .. detail.via .. "  ·  " .. detail.version,
            13,
            colors.dim
        )
        caption(box, "HistoryState", detail.title, 15, colors.mint, true)
        if detail.scope > 0 then
            caption(
                box,
                "HistoryScope",
                "Selection only · " .. quantity(detail.scope, "layer"),
                13,
                colors.accent,
                true
            )
        end
        caption(box, "Receipt", detail.receipt, 13, colors.dim)
        caption(
            body,
            "HistoryHelp",
            if detail.payload
                then "Review the original input against this place. It includes skipped edits. Current locks and conflict rules still apply."
                else "Summary only. Reopen the original export to review the layout.",
            14,
            colors.dim
        )
        button(body, "LocateImport", "Select linked screen", function()
            local match
            for _, screen in ipairs(StarterGui:GetChildren()) do
                if screen:IsA("ScreenGui") and screen:GetAttribute("FigRoSource") == detail.source then
                    if match then
                        ui.report("More than one screen uses this link.", "amber")
                        ui.render()
                        return
                    end
                    match = screen
                end
            end
            if match then
                Selection:Set({ match })
            else
                ui.report("No linked screen in this place.", "amber")
                ui.render()
            end
        end, "accent")
        button(body, "ForgetImport", "Forget entry", function()
            confirm("forget")
        end, "quiet")
        local actions = row(foot, "HistoryActions")
        button(actions, "HistoryBack", "Back", back, "normal", ui.half)
        button(actions, "ReplayImport", if ui.compact then "Review" else "Review layout", function()
            ui.replay(detail)
        end, "primary", ui.half, not detail.payload)
        return
    end
    local count = #h.items
    if count == 0 then
        caption(
            body,
            "EmptyHistory",
            "Import a layout to see its result here. You can review an earlier version before applying it again.",
            14,
            colors.dim
        )
    end
    local pages = math.ceil(count / 3)
    if pages > 1 then
        ui.pager(h.page, pages, function(page)
            h.page = page
            ui.render()
        end)
    end
    local start = (h.page - 1) * 3 + 1
    for i = start, math.min(start + 2, count) do
        local item = h.items[i]
        local box = card(body, "HistoryEntry" .. i, true)
        caption(box, "HistoryName" .. i, short(item.name, 90), 16, colors.text, true)
        caption(box, "HistoryTime" .. i, stamp(item.time) .. "  ·  " .. item.via, 13, colors.dim)
        local meta = if item.scope > 0 then "  ·  Selection" else ""
        if not item.payload then
            meta ..= "  ·  Summary only"
        end
        caption(box, "HistoryResult" .. i, item.title .. meta, 14, colors.text)
        button(box, "ImportDetails" .. i, "View details", function()
            switch(i)
        end, "accent")
    end
    caption(
        body,
        "HistoryLimit",
        "Up to 12 results. Review copies share 1 MB. Layouts over 256 KB keep a summary. History does not follow Undo.",
        13,
        colors.dim
    )
    if h.paused then
        button(body, "ReloadHistory", "Reload saved list", function()
            confirm("reload")
        end)
        button(body, "EraseHistory", "Remove saved list", function()
            confirm("erase")
        end)
    elseif h.store then
        button(
            body,
            "SaveHistory",
            if h.remember then "Stop saving history" else "Save history on device",
            function()
                confirm(if h.remember then "disable" else "enable")
            end
        )
    else
        caption(
            body,
            "DeviceUnavailable",
            "Sign in to Studio to make local history available across sessions.",
            13,
            colors.dim
        )
    end
    button(foot, "ClearHistory", "Clear history", function()
        confirm("clear")
    end, "normal", nil, count == 0)
end
