local function makePanel(host, light, active, services)
    services = services or {}
    local colors = palette(light)
    -- A floating widget can shrink below the minimum requested from Studio.
    local function layoutMode()
        local size = host.AbsoluteSize
        if size.X < 166 or size.Y < 228 then
            return "tiny"
        end
        return if size.X < 298 then "compact" else "regular"
    end
    local mode, compact
    local page, draft, pairMode, pairText, busy = "home", "", "idle", "", false
    local pending, queued, applied, statusText, statusTone, pasteError, preview, issue
    local expanded, detailPage = "updates", 1
    local advanced, order = false, 0
    local panel, body, foot, paste, reviewButton, receiver
    local render, review, reset, openFile, apply, showGuide, reviewArtwork, openConverter
    local thumbnails = {}
    local function clearThumbnails()
        for _, image in ipairs(thumbnails) do
            image:Destroy()
        end
        table.clear(thumbnails)
    end
    local samples
    local function nextOrder()
        order += 1
        return order
    end
    local function frame(parent, name, height, tint)
        return create("Frame", parent, name, {
            BorderSizePixel = 0,
            BackgroundColor3 = tint or colors.base,
            BackgroundTransparency = if tint then 0 else 1,
            Size = UDim2.new(1, 0, 0, height or 0),
            AutomaticSize = if height then Enum.AutomaticSize.None else Enum.AutomaticSize.Y,
            LayoutOrder = nextOrder(),
        })
    end
    local function card(parent, name, dense)
        local box = frame(parent, name, nil, colors.surface)
        corners(box, 10)
        padding(box, if dense then 10 else 13, if dense then 9 else 12)
        flow(box, if dense then 7 else 9)
        return box
    end
    local function caption(parent, name, text, size, tint, bold, height)
        return create("TextLabel", parent, name, {
            Size = UDim2.new(1, 0, 0, height or 0),
            BackgroundTransparency = 1,
            LayoutOrder = nextOrder(),
            AutomaticSize = if height then Enum.AutomaticSize.None else Enum.AutomaticSize.Y,
            Text = text,
            TextColor3 = tint or colors.text,
            TextSize = size or 14,
            TextWrapped = not height,
            TextTruncate = if height then Enum.TextTruncate.AtEnd else Enum.TextTruncate.None,
            TextXAlignment = Enum.TextXAlignment.Left,
            TextYAlignment = Enum.TextYAlignment.Center,
            Font = if bold then Enum.Font.BuilderSansBold else Enum.Font.BuilderSans,
            LineHeight = 1.13,
            RichText = false,
        })
    end
    local function button(parent, name, text, action, style, width, disabled)
        local owningPanel = panel
        local primary = style == "primary"
        local obj = create("TextButton", parent, name, {
            LayoutOrder = nextOrder(),
            Size = width or UDim2.new(1, 0, 0, 36),
            BackgroundColor3 = if primary
                then colors.accent
                elseif style == "quiet" then colors.surface
                else colors.field,
            TextColor3 = if disabled
                then colors.dim
                elseif primary then colors.ink
                elseif style == "accent" then colors.accent
                else colors.text,
            BackgroundTransparency = if disabled then 0.6 else 0,
            TextSize = if compact then 13 else 14,
            TextWrapped = compact,
            Font = Enum.Font.BuilderSansMedium,
            BorderSizePixel = 0,
            TextTruncate = Enum.TextTruncate.AtEnd,
            Text = text,
            RichText = false,
            AutoButtonColor = not disabled,
            Selectable = not disabled,
        })
        corners(obj, 7)
        padding(obj, if compact then 3 else 7, 0)
        if not disabled then
            obj.MouseButton1Click:Connect(function()
                if not busy and owningPanel == panel and owningPanel.Parent then
                    action()
                end
            end)
        end
        return obj
    end
    local function row(parent, name)
        local line = frame(parent, name, 36)
        flow(line, 8, true)
        return line
    end
    local half = UDim2.new(0.5, -4, 0, 36)
    local function report(text, tone, from, diagnosis)
        statusText, statusTone = text, tone
        issue = if diagnosis and diagnosis.title then diagnosis else nil
        pasteError = from == "Clipboard"
    end
    local function notice(parent)
        if issue then
            local problem = issue
            local box = card(parent, "Notice", true)
            caption(box, "BlockReason", problem.title, 17, colors.danger, true)
            caption(box, "Unchanged", "Import stopped. Nothing changed.", 13, colors.dim)
            local function location(name, label, class, path)
                local group = frame(box, name)
                flow(group, 2)
                caption(group, "Label", label .. "  ·  " .. class, 13, colors.dim, true)
                caption(group, "Path", readablePath(path), 14)
            end
            location("StudioObject", problem.label or "Studio", problem.class, problem.studio)
            if problem.other then
                location("DuplicateObject", "Also in Studio", problem.targets[2].ClassName, problem.other)
            elseif problem.incoming then
                location("FigmaObject", "Figma export", problem.requested, problem.incoming)
            end
            caption(box, "Remedy", problem.remedy, 14)
            if
                not pending
                and problem.title == "Class mismatch"
                and table.find(ClassConversion.classes, problem.requested)
            then
                button(box, "ResolveClass", "Review conversion", function()
                    openConverter(problem)
                end, "accent")
            end
            button(box, "Locate", "Select in Explorer", function()
                if problem ~= issue then
                    return
                end
                -- A place can be edited while the message is open. Never
                -- substitute another object with the same name or layer ID.
                local ok = pcall(function()
                    for _, target in ipairs(problem.targets) do
                        assert(target:IsDescendantOf(StarterGui))
                    end
                    Selection:Set(problem.targets)
                end)
                if not ok then
                    report(
                        "The linked selection changed. Review the layout again.",
                        "amber",
                        if pasteError then "Clipboard" else nil
                    )
                    render()
                end
            end, "accent")
        elseif statusText then
            caption(parent, "Notice", statusText, 14, colors[statusTone or "dim"])
        end
    end
    local function showPairing()
        local box = card(body, "StudioConnection")
        if pairMode == "idle" or pairMode == "error" then
            caption(box, "Title", "Direct transfer", 16, colors.text, true)
            local hint = if IS_LOCAL
                then "Start FigRo Connect on this computer, then enter your pairing code in Figma."
                else "Pair with the Figma plugin to receive screens for review."
            caption(
                box,
                "Instructions",
                pairText ~= "" and pairText or hint,
                13,
                if pairMode == "error" then colors.danger else colors.dim
            )
            button(box, "Pair", "Pair with Figma", receiver.start, "primary")
        elseif pairMode == "code" then
            caption(box, "Title", "Enter in Figma  /  Pair Studio", 14, colors.dim, true)
            local code = create("TextBox", box, "PairingCode", {
                Size = UDim2.new(1, 0, 0, 40),
                Text = pairText,
                TextEditable = false,
                ClearTextOnFocus = false,
                Font = Enum.Font.Code,
                TextSize = 24,
                TextColor3 = colors.accent,
                BackgroundColor3 = colors.tint,
                BorderSizePixel = 0,
                LayoutOrder = nextOrder(),
            })
            corners(code, 7)
            caption(
                box,
                "Expires",
                "Use within five minutes. Keep this code private. Figma sees transfer and review status.",
                13,
                colors.dim
            )
            button(box, "CancelPair", "Cancel pairing", receiver.stop)
        else
            local connected = pairMode == "paired"
            local text = if connected
                then "Paired with Figma"
                elseif pairMode == "retry" then "Reconnecting…"
                else "Requesting code…"
            caption(box, "Connection", text, 16, if connected then colors.mint else colors.text, true)
            caption(
                box,
                "Waiting",
                if connected
                    then "Figma sees review status. Nothing changes until you apply."
                    else "Allow FigRo to contact " .. CONNECT,
                13,
                colors.dim
            )
            button(box, "Disconnect", if connected then "Disconnect" else "Cancel", receiver.stop)
        end
    end

    local function submitPaste()
        if not draft:match("%S") then
            if paste then
                paste:CaptureFocus()
            end
            return
        end
        review(draft, "Clipboard")
    end

    local function sample(name)
        return function()
            samples = samples or HttpService:JSONDecode(SAMPLE_LAYOUTS)
            review(samples[name], "Sample")
        end
    end
    local function examples()
        local box = card(body, "Examples")
        caption(box, "Title", "Try a sample", 15, colors.text, true)
        local line = row(box, "Choices")
        button(line, "Shop", "Item shop", sample("Item shop"), "normal", half)
        button(line, "Quests", "Daily quests", sample("Daily quests"), "normal", half)
        button(box, "Revision", "Item shop  ·  second import", sample("Item shop v2"), "accent")
    end

    local function advancedTools()
        local box = card(body, "Tools")
        button(box, "More", if advanced then "Hide import tools" else "More import tools", function()
            advanced = not advanced
            render(true)
        end, "quiet")
        if not advanced then
            return
        end
        caption(
            box,
            "ZipHelp",
            "You can open a FigRo ZIP directly. To match decals in advance, select them in Explorer with their original filename prefixes.",
            13,
            colors.dim
        )
        button(box, "Decals", "Match selection", function()
            busy = true
            report("Looking up the selected decals…")
            render()
            local ok, count = pcall(matchSelected)
            busy = false
            if ok then
                report("Matched " .. count .. " image references for this session.", "mint")
            else
                report(friendly(count), "danger")
            end
            render()
        end)
        caption(
            box,
            "LockHelp",
            "Protect properties on selected imported objects. Select only protected objects to unlock. Children are independent.",
            13,
            colors.dim
        )
        button(box, "Protect", "Protect or unlock selection", function()
            if RunService:IsRunning() then
                report("Stop Play mode to change protection.", "amber")
            else
                local ok, result = pcall(protectSelection)
                report(if ok then result else friendly(result), if ok then "mint" else "danger")
            end
            render()
        end)
    end

    local function home()
        notice(body)
        if queued then
            button(body, "Incoming", "Review waiting transfer", function()
                local data = queued
                queued = nil
                review(data.layout, "Figma", nil, data.update)
            end, "primary")
        end
        showPairing()
        local box = card(body, "Manual")
        caption(box, "Title", "Open a layout", 16, colors.text, true)
        button(box, "Open", if compact then "Open JSON or ZIP" else "Choose layout or ZIP", openFile)
        local pasteHeader = frame(box, "PasteHeader", 26)
        local pasteLabel = caption(
            pasteHeader,
            "PasteLabel",
            if compact then "Paste" else "Or paste a layout from Figma",
            13,
            colors.dim,
            false,
            26
        )
        pasteLabel.Size = UDim2.new(1, -58, 0, 26)
        local clear = button(pasteHeader, "ClearPaste", "Clear", function()
            paste.Text = ""
        end, "accent", UDim2.fromOffset(54, 26))
        clear.Position = UDim2.new(1, -54, 0, 0)
        clear.Visible = draft ~= ""
        paste = create("TextBox", box, "Layout", {
            LayoutOrder = nextOrder(),
            Size = UDim2.new(1, 0, 0, 54),
            Text = draft,
            PlaceholderText = "Paste here",
            PlaceholderColor3 = colors.dim,
            ClearTextOnFocus = false,
            MultiLine = true,
            TextWrapped = true,
            ClipsDescendants = true,
            TextXAlignment = Enum.TextXAlignment.Left,
            TextYAlignment = Enum.TextYAlignment.Top,
            TextSize = 12,
            Font = Enum.Font.Code,
            TextColor3 = colors.text,
            BackgroundColor3 = colors.field,
            BorderSizePixel = 0,
            RichText = false,
        })
        corners(paste, 7)
        padding(paste, 10, 7)
        paste:GetPropertyChangedSignal("Text"):Connect(function()
            draft = if paste.Text:match("%S") then paste.Text else ""
            clear.Visible = paste.Text ~= ""
            -- Keep focus and selection intact when correcting a bad paste.
            if pasteError then
                report(nil)
                local message = body:FindFirstChild("Notice")
                if message then
                    message.Visible = false
                end
            end
            if reviewButton then
                reviewButton.Text = if draft == "" then "Review pasted layout" else "Review import"
                reviewButton.BackgroundColor3 = if draft == "" then colors.field else colors.accent
                reviewButton.TextColor3 = if draft == "" then colors.dim else colors.ink
            end
        end)
        examples()
        advancedTools()
        reviewButton = button(
            foot,
            "ReviewPaste",
            if draft == "" then "Review pasted layout" else "Review import",
            submitPaste,
            if draft == "" then "normal" else "primary"
        )
        if draft == "" then
            reviewButton.TextColor3 = colors.dim
        end
    end

    local function swatch(parent, name, value, x)
        local chip = frame(parent, name, 14, value)
        chip.Size = UDim2.fromOffset(14, 14)
        chip.Position = UDim2.fromOffset(x, 4)
        corners(chip, 4)
        local hex = caption(parent, name .. "Hex", reviewValue(value), 14, colors.text, false, 22)
        hex.Position = UDim2.fromOffset(x + 20, 0)
        hex.Size = UDim2.fromOffset(78, 22)
    end

    local function compareValues(parent, item, included, index)
        local before, after = reviewValue(item.before), reviewValue(item.after)
        if before == after then
            before, after = reviewValue(item.before, true), reviewValue(item.after, true)
        end
        if
            not compact
            and not item.reason
            and typeof(item.before) == "Color3"
            and typeof(item.after) == "Color3"
        then
            local line = frame(parent, "Swatches", 22)
            swatch(line, "Before", item.before, 0)
            local arrow = caption(line, "Arrow", "→", 16, colors.dim, false, 22)
            arrow.Size = UDim2.fromOffset(22, 22)
            arrow.Position = UDim2.fromOffset(92, 0)
            swatch(line, "After", item.after, 121)
        elseif not item.reason and #before + #after <= 32 then
            caption(
                parent,
                "Diff",
                before .. "  →  " .. after,
                16,
                if included then colors.mint else colors.dim,
                true
            )
        else
            local limit = 110
            local full = pending.expanded[item.key]
            local function value(name, label, text, tint)
                caption(parent, name, label .. "    " .. (if full then text else short(text, limit)), 14, tint)
            end
            value("Before", "Studio", before, if item.reason then colors.text else colors.dim)
            value("After", "Figma", after, if included then colors.mint else colors.dim)
            if short(before, limit) ~= before or short(after, limit) ~= after then
                button(
                    parent,
                    "Expand" .. index,
                    if full then "Collapse values" else "Show full values",
                    function()
                        pending.expanded[item.key] = not full
                        render(true)
                    end,
                    "accent"
                )
            end
        end
    end

    local function propertyRow(parent, item, index)
        local included = not item.reason and not pending.skipped[item.key]
        local tile = frame(parent, "Detail" .. index, nil, colors.surface)
        corners(tile, 9)
        padding(tile, 12, 10)
        flow(tile, 3)
        local head = frame(tile, "Property", 28)
        local title = caption(
            head,
            "Name",
            item.field or item.reason,
            15,
            if item.field then colors.text else colors.amber,
            true,
            28
        )
        if not item.reason then
            local option = button(
                if compact then tile else head,
                "Toggle" .. index,
                if included then "Skip" else "Include",
                function()
                    pending.skipped[item.key] = if included then true else nil
                    render(true)
                end,
                if included then "normal" else "accent",
                if compact then UDim2.new(1, 0, 0, 28) else UDim2.fromOffset(76, 28)
            )
            if compact then
                option.LayoutOrder = 100000
            else
                title.Size = UDim2.new(1, -82, 0, 28)
                option.Position = UDim2.new(1, -76, 0, 0)
            end
        elseif item.field and compact then
            caption(tile, "Reason", item.reason, 13, colors.amber, true)
        elseif item.field then
            title.Size = UDim2.new(1, -100, 0, 28)
            local reason = caption(head, "Reason", item.reason, 13, colors.amber, true, 28)
            reason.Size = UDim2.fromOffset(98, 28)
            reason.Position = UDim2.new(1, -98, 0, 0)
            reason.TextXAlignment = Enum.TextXAlignment.Right
        end
        caption(tile, "Path", item.path, 13, colors.dim)
        if item.field then
            compareValues(tile, item, included, index)
        end
    end

    local function openSearch()
        pending.search = { draft = "", query = "", page = detailPage, list = {} }
        detailPage = 1
        render()
        local field = body and body:FindFirstChild("SearchTerm", true)
        if field then
            task.defer(function()
                if field.Parent then
                    field:CaptureFocus()
                end
            end)
        end
    end

    local function closeSearch()
        detailPage = pending.search.page
        pending.search = nil
        render()
    end

    local function submitSearch(search)
        if not pending or search ~= pending.search or page ~= "review" or busy then
            return
        end
        search.invalid = #search.draft > 512
        search.query = if search.invalid then "" else search.draft:match("^%s*(.-)%s*$")
        search.draft = if search.invalid then search.draft else search.query
        if search.query ~= "" then
            search.list, search.coupled = reviewMatches(pending.plan[expanded], search.query)
        else
            search.list, search.coupled = {}, false
        end
        detailPage = 1
        render()
    end

    local function searchRows(list, selected)
        local search = pending.search
        if not search then
            return list
        end
        local line = if compact then body else row(body, "SearchBar")
        local field = create("TextBox", line, "SearchTerm", {
            LayoutOrder = nextOrder(),
            Size = UDim2.new(1, if compact then 0 else -72, 0, 36),
            Text = search.draft,
            PlaceholderText = if compact then "Find in list" else "Layer, property or value",
            PlaceholderColor3 = colors.dim,
            TextColor3 = colors.text,
            BackgroundColor3 = colors.field,
            Font = Enum.Font.BuilderSans,
            TextXAlignment = Enum.TextXAlignment.Left,
            TextSize = 14,
            ClearTextOnFocus = false,
            MultiLine = false,
            ClipsDescendants = true,
            BorderSizePixel = 0,
            RichText = false,
        })
        corners(field, 7)
        padding(field, 9, 0)
        local function submit()
            search.draft = field.Text
            submitSearch(search)
        end
        field:GetPropertyChangedSignal("Text"):Connect(function()
            search.draft = field.Text
        end)
        field.FocusLost:Connect(function(enterPressed)
            if enterPressed and field.Parent then
                submit()
            end
        end)
        button(line, "FindRows", "Find", submit, "accent", if compact then nil else UDim2.fromOffset(64, 36))
        local count = #search.list
        local label
        if search.invalid then
            label = "Try a shorter search."
        elseif search.query == "" then
            label = if expanded == "additions"
                then "Search new objects by name or class."
                else "Search this list by layer, property or value."
        else
            label = if count == 0 then "No results" else count .. " of " .. #list .. " results"
            label ..= " for “" .. short(search.query, 36) .. "”"
            if search.coupled then
                label ..= "  ·  Text and RichText stay together"
            end
            if expanded == "updates" then
                local here = selectedCount({ updates = search.list }, pending.skipped)
                label ..= "  ·  " .. (selected - here) .. " selected outside this search"
            end
        end
        caption(body, "SearchSummary", label, 13, if search.invalid then colors.amber else colors.dim)
        return search.list
    end

    local function choices(list, selected)
        local searching = pending.search
        local number = if searching then selectedCount({ updates = list }, pending.skipped) else selected
        local line = frame(body, "Selection", if compact and searching then 62 else 30)
        local label = if compact then number .. " / " .. #list else number .. " of " .. #list .. " selected"
        local width = if searching then 115 elseif compact then 68 else 96
        local count = caption(line, "Count", label, 14, colors.text, true, 30)
        local stacked = compact and searching
        if not stacked then
            count.Size = UDim2.new(1, -width - 8, 0, 30)
        end
        local all = number == #list
        local action = if all then "Skip " else "Select "
        local toggleAll = button(line, "ToggleAll", action .. (if searching then "matches" else "all"), function()
            if searching and searching.draft ~= searching.query then
                submitSearch(searching)
                return
            end
            for _, item in list do
                pending.skipped[item.key] = if all then true else nil
            end
            render(true)
        end, "accent", if stacked then UDim2.new(1, 0, 0, 30) else UDim2.fromOffset(width, 30))
        toggleAll.Position = if stacked then UDim2.fromOffset(0, 32) else UDim2.new(1, -width, 0, 0)
    end

    local function conflictRow(parent, item, index)
        local choice = pending.decisions[item.key]
        local tile = card(parent, "Conflict" .. index)
        caption(tile, "Path", item.path, 13, colors.dim)
        if item.hint then
            caption(tile, "Effect", item.hint, 13, colors.amber)
        end
        for _, row in ipairs(item.values) do
            caption(tile, "Name", row.field, 15, colors.text, true)
            compareValues(tile, row, choice == "figma", index)
        end
        local function choose(value)
            return function()
                pending.decisions[item.key] = if value == choice then nil else value
                if pending.refreshed then
                    pending.refreshed = nil
                    report(nil)
                end
                render(true)
            end
        end
        local line = if compact then tile else row(tile, "Decisions")
        local size = if compact then nil else half
        button(
            line,
            "KeepStudio" .. index,
            "Keep Studio",
            choose("studio"),
            if choice == "studio" then "primary" else "normal",
            size
        )
        button(
            line,
            "UseFigma" .. index,
            "Use Figma",
            choose("figma"),
            if choice == "figma" then "primary" else "normal",
            size
        )
        caption(
            tile,
            "Decision",
            if choice == "studio"
                then "Keep the current value and save this choice."
                elseif choice == "figma" then "Replace the Studio value on apply."
                else "Undecided. Keep the Studio value for now.",
            13,
            if choice == "figma" then colors.amber elseif choice then colors.mint else colors.dim
        )
    end

    local function pager(current, pages, change)
        local line = row(body, "Pages")
        local third = UDim2.new(1 / 3, -6, 0, 36)
        button(line, "Previous", if compact then "Prev" else "Previous", function()
            change(current - 1)
        end, "normal", third, current <= 1)
        local info = caption(line, "Index", current .. " / " .. pages, 13, colors.dim, false, 36)
        info.Size = third
        info.TextXAlignment = Enum.TextXAlignment.Center
        button(line, "Next", "Next", function()
            change(current + 1)
        end, "normal", third, current >= pages)
    end

    local function details(plan, selected, remembered, accepted)
        local counts = frame(body, "Sections", 36)
        flow(counts, 6, true)
        for _, entry in ipairs({ { "additions", "New" }, { "updates", "Changes" }, { "notes", "Kept" } }) do
            local key, name = entry[1], entry[2]
            if compact and key == "updates" then
                name = "Edits"
            end
            button(counts, key, name .. (if compact then "\n" else " ") .. #plan[key], function()
                pending.search = nil
                expanded = key
                detailPage = 1
                render()
            end, if key == expanded then "primary" else "normal", UDim2.new(1 / 3, -4, 0, 36))
        end
        if #plan.conflicts > 0 then
            local undecided = #plan.conflicts - remembered - accepted
            local title = if compact
                then "Conflicts " .. #plan.conflicts
                else quantity(#plan.conflicts, "conflict") .. "  ·  " .. (if undecided == 0
                    then "All decided"
                    else undecided .. " undecided")
            button(body, "conflicts", title, function()
                pending.search = nil
                expanded = "conflicts"
                detailPage = 1
                render()
            end, if expanded == "conflicts" then "primary" else "accent")
            if expanded ~= "conflicts" and (accepted > 0 or remembered > 0) then
                caption(
                    body,
                    "ConflictSummary",
                    "Use Figma " .. accepted .. "  ·  Keep Studio " .. remembered,
                    13,
                    colors.amber,
                    true
                )
            end
        end
        local list = searchRows(plan[expanded], selected)
        if pending.search and #list == 0 then
            return
        end
        if #list == 0 then
            local empty = {
                additions = "No new objects.",
                updates = "No property changes.",
                notes = "No local edits to keep.",
            }
            caption(body, "Empty", empty[expanded], 14, colors.dim)
            return
        end
        if expanded == "updates" then
            choices(list, selected)
        elseif expanded == "conflicts" then
            caption(
                body,
                "ConflictHelp",
                "Review your local edits. Keep Studio saves your choice for this revision. Click again to decide later.",
                13,
                colors.dim
            )
        elseif expanded == "notes" then
            caption(body, "Kept", "These stay as they are in Studio.", 14, colors.amber, true)
        else
            caption(body, "New", "These objects will be added together.", 14, colors.text, true)
        end
        local pageSize = if expanded == "additions" then 24 elseif expanded == "conflicts" then 4 else 8
        local pages = math.ceil(#list / pageSize)
        local first = (detailPage - 1) * pageSize + 1
        if pages > 1 then
            pager(detailPage, pages, function(n)
                detailPage = n
                render()
            end)
        end
        local box = if expanded == "additions" then card(body, "ChangeList") else body
        for i = first, math.min(#list, first + pageSize - 1) do
            if expanded == "additions" then
                caption(box, "Detail" .. i, list[i], 13, colors.dim)
            elseif expanded == "conflicts" then
                conflictRow(box, list[i], i)
            else
                propertyRow(box, list[i], i)
            end
        end
    end

    local function localContent(pixels)
        -- Only the dock holds editable pixels. No temporary images enter the place.
        local image = game:GetService("AssetService"):CreateEditableImage({
            Size = Vector2.new(PREVIEW_SIDE, PREVIEW_SIDE),
        })
        assert(image)
        table.insert(thumbnails, image)
        image:WritePixelsBuffer(Vector2.zero, image.Size, buffer.fromstring(pixels))
        return Content.fromObject(image)
    end
    local function previewIcon(parent, pixels, index)
        local tile = frame(parent, "Thumbnail" .. index, 40, colors.field)
        tile.Size = UDim2.fromOffset(40, 40)
        corners(tile, 7)
        if pixels then
            local ok = pcall(function()
                create("ImageLabel", tile, "Artwork", {
                    BackgroundTransparency = 1,
                    Size = UDim2.fromScale(1, 1),
                    ImageContent = localContent(pixels),
                })
            end)
            if ok then
                return
            end
        end
        local number = caption(tile, "Index", tostring(index), 16, colors.accent, true, 40)
        number.TextXAlignment = Enum.TextXAlignment.Center
    end

    local artworkPageSize = 4
    local function focusArtwork(index)
        page, preview = "artwork", nil
        pending.art.page = math.ceil(index / artworkPageSize)
        report(nil)
        render()
        local list = body
        local focus = list and list:FindFirstChild("ImageId" .. index, true)
        if focus then
            task.defer(function()
                -- Wait for wrapping and AutomaticCanvasSize before scrolling.
                RunService.Heartbeat:Wait()
                if not list.Parent or not focus.Parent then
                    return
                end
                local bottom = focus.AbsolutePosition.Y + focus.AbsoluteSize.Y + 14
                local delta = bottom - list.AbsolutePosition.Y - list.AbsoluteWindowSize.Y
                if delta > 0 then
                    list.CanvasPosition = Vector2.new(0, list.CanvasPosition.Y + delta)
                end
                focus:CaptureFocus()
            end)
        end
    end

    local function referenceField(box, key, text, placeholder)
        local field = create("TextBox", box, key, {
            LayoutOrder = nextOrder(),
            Size = UDim2.new(1, 0, 0, 36),
            Text = text,
            PlaceholderText = placeholder,
            PlaceholderColor3 = colors.dim,
            ClearTextOnFocus = false,
            MultiLine = false,
            TextWrapped = false,
            ClipsDescendants = true,
            TextXAlignment = Enum.TextXAlignment.Left,
            TextSize = 14,
            Font = Enum.Font.BuilderSans,
            TextColor3 = colors.text,
            BackgroundColor3 = colors.field,
            BorderSizePixel = 0,
            RichText = false,
        })
        corners(field, 7)
        padding(field, 9, 0)
        return field
    end
    local function usesPage()
        local art = pending.art
        local entry = art.rows[art.current]
        local top = frame(body, "SharedImage")
        flow(top, 5)
        caption(top, "Title", "Shared image", 19, colors.text, true)
        caption(
            top,
            "Info",
            "These layers use the same PNG. Give any layer its own ID or leave it blank to use the shared ID.",
            13,
            colors.dim
        )
        local shared = caption(
            top,
            "BaseId",
            "Shared ID · " .. (if entry.text == "" then "None" else entry.text),
            14,
            colors.text,
            true
        )
        shared.Font = Enum.Font.Code
        local pages = math.ceil(#entry.layers / artworkPageSize)
        if pages > 1 then
            pager(art.layerPage, pages, function(n)
                art.layerPage = n
                render()
            end)
        end
        local start = (art.layerPage - 1) * artworkPageSize + 1
        for i = start, math.min(#entry.layers, start + artworkPageSize - 1) do
            local layer = entry.layers[i]
            local box = card(body, "Use" .. i, true)
            caption(box, "Layer", short(layer.path, 160), 14, colors.text, true)
            local field = referenceField(box, "LayerId" .. i, entry.overrides[layer.id] or "", "Use shared ID")
            local info = caption(box, "Source" .. i, "", 13, colors.dim)
            local function update()
                local value = entry.overrides[layer.id]
                local valid = imageId(value or entry.text)
                info.Text = if valid
                    then (if value then "Layer only" else "Using shared ID")
                    elseif value then "Invalid ID"
                    else "Needs an ID"
                info.TextColor3 = if valid then colors.mint else colors.amber
            end
            field:GetPropertyChangedSignal("Text"):Connect(function()
                entry.overrides[layer.id] = if field.Text:match("%S") then field.Text else nil
                entry.touched = true
                update()
            end)
            update()
        end
        local actions = row(foot, "UsesFooter")
        button(actions, "SharedBack", "Back", function()
            page = "artwork"
            render()
        end, "normal", half)
        button(actions, "UseShared", if compact then "Share all" else "Use shared ID for all", function()
            table.clear(entry.overrides)
            entry.touched = true
            page = "artwork"
            render()
        end, "accent", half, not imageId(entry.text))
    end
    local stopWatching
    local function artworkPage()
        local art = pending.art
        local total = #art.rows
        local pageSize = artworkPageSize
        local top = frame(body, "ImageSummary")
        flow(top, 4)
        local heading = if compact then top else frame(top, "HeadingRow", 24)
        local title = caption(heading, "Heading", "Match images", 20, colors.text, true)
        local count = caption(heading, "ImageCount", "", 14, colors.dim, true)
        if not compact then
            title.Size = UDim2.new(1, -120, 0, 24)
            count.Size = UDim2.fromOffset(120, 24)
            count.Position = UDim2.new(1, -120, 0, 0)
            count.TextXAlignment = Enum.TextXAlignment.Right
        end
        caption(top, "Screen", short(pending.data.root.name, 80), 13, colors.dim)
        notice(body)
        local action = frame(body, "ImageActions")
        flow(action, 7)
        caption(
            action,
            "Instructions",
            "Paste an ID such as 1234 or 1234&version=3. Insert images to suggest matches, or select them in Explorer.",
            13,
            colors.dim
        )
        button(action, "Match", "Match selection", function()
            busy = true
            report("Checking selected images…")
            render()
            local ok, result, tone = pcall(fillArtwork, art)
            busy = false
            if ok then
                report(result, tone)
            else
                report(friendly(result), "danger")
            end
            render()
        end)

        local suggest = button(action, "UseMatches", "", function()
            local filled = proposedArtwork(art, true)
            report("Matched " .. filled .. " by filename. Review the IDs before applying.", "mint")
            render(true)
        end, "accent")
        local ambiguity = caption(action, "Ambiguity", "", 13, colors.amber)
        local function matches()
            local offered, multiple = proposedArtwork(art, false)
            suggest.Visible = offered > 0
            suggest.Text = "Use " .. offered .. (if offered == 1 then " exact match" else " exact matches")
            ambiguity.Visible = multiple > 0
            ambiguity.Text = "Conflicting IDs for "
                .. multiple
                .. (if multiple == 1 then " image. " else " images. ")
                .. "Select the right one in Explorer."
        end
        matches()
        if services.artRoots then
            stopWatching = watchArtwork(services.artRoots, art, active, matches)
        end
        local pages = math.ceil(total / pageSize)
        if pages > 1 then
            pager(art.page, pages, function(n)
                art.page = n
                report(nil)
                render()
            end)
        end

        local line = row(foot, "Actions")
        local width = if compact then 46 else 76
        button(line, "CancelImages", "Back", reset, "normal", UDim2.new(0, width, 0, 36))
        local nextStep = button(line, "ReviewImages", "", function()
            local bindings, _, first = artworkBindings(art)
            if first then
                local entry = art.rows[first]
                if next(entry.overrides) then
                    for i, layer in ipairs(entry.layers) do
                        if not imageId(entry.overrides[layer.id] or entry.text) and entry.overrides[layer.id] then
                            page = "uses"
                            art.current = first
                            art.layerPage = math.ceil(i / artworkPageSize)
                            render()
                            return
                        end
                    end
                end
                focusArtwork(first)
                return
            end
            reviewArtwork(bindings)
        end, "primary", UDim2.new(1, -width - 8, 0, 36))
        local function progress()
            local _, ready, first = artworkBindings(art)
            count.Text = ready .. " / " .. total .. " ready"
            count.TextColor3 = if first then colors.amber else colors.mint
            nextStep.Text = if first then "Find missing" elseif compact then "Review" else "Review layout"
            nextStep.BackgroundColor3 = if first then colors.field else colors.accent
            nextStep.TextColor3 = if first then colors.text else colors.ink
        end

        local start = (art.page - 1) * pageSize + 1
        for i = start, math.min(total, start + pageSize - 1) do
            local entry = art.rows[i]
            local box = card(body, "Asset" .. i, true)
            local head = frame(box, "Identity")
            if compact then
                flow(head, 5)
            end
            previewIcon(head, entry.preview, i)
            local info = frame(head, "Info")
            if not compact then
                info.Size = UDim2.new(1, -51, 0, 0)
                info.Position = UDim2.fromOffset(51, 0)
            end
            flow(info, 2)
            local path = short(entry.path, 100)
            if entry.uses > 1 then
                path ..= "  +" .. (entry.uses - 1)
            end
            local labels = if compact then info else frame(info, "Labels", 19)
            local layer = caption(labels, "Layer", path, 14, colors.text, true, if compact then nil else 19)
            local state = caption(labels, "Status" .. i, "", 13, colors.dim, false, if compact then nil else 19)
            if not compact then
                layer.Size = UDim2.new(1, -82, 0, 19)
                state.Size = UDim2.fromOffset(78, 19)
                state.Position = UDim2.new(1, -78, 0, 0)
                state.TextXAlignment = Enum.TextXAlignment.Right
            end
            local filename = caption(info, "Filename", entry.file, 12, colors.dim)
            filename.Font = Enum.Font.Code
            local field =
                referenceField(box, "ImageId" .. i, entry.text, if compact then "Image ID" else "Roblox image ID")
            if entry.uses > 1 then
                button(box, "Uses" .. i, "Review " .. entry.uses .. " uses", function()
                    page = "uses"
                    art.current = i
                    art.layerPage = 1
                    render()
                end, "accent")
            end
            local function status()
                if resolveArtworkRow(entry) then
                    state.Text, state.TextColor3 =
                        if next(entry.overrides) then "Per layer" else entry.origin or "ID ready", colors.mint
                elseif next(entry.overrides) and (entry.text == "" or imageId(entry.text)) then
                    state.Text, state.TextColor3 = "Check IDs", colors.amber
                elseif entry.text:match("%S") then
                    state.Text, state.TextColor3 = "Invalid ID", colors.danger
                else
                    state.Text, state.TextColor3 = "Needs an ID", colors.amber
                end
            end
            status()
            field:GetPropertyChangedSignal("Text"):Connect(function()
                entry.text = field.Text
                entry.touched = true
                entry.origin = nil
                matches()
                if statusText then
                    report(nil)
                    local message = body:FindFirstChild("Notice")
                    if message then
                        message.Visible = false
                    end
                end
                status()
                progress()
            end)
        end
        progress()
    end

    local inspection, closed
    local history = ImportHistory.open(services.history)
    local function checkOptions(quick)
        return {
            quick = quick,
            box = services.diagnosticBox,
            measure = services.measure,
        }
    end
    local function openCheck(from, roots)
        local check = {
            from = from,
            page = 1,
            filter = "issues",
            roots = roots,
            returnScroll = body and body.CanvasPosition,
        }
        if inspection and inspection.from == from then
            check.returnScroll = inspection.returnScroll
        end
        inspection, page = check, "check"
        report(nil)
        if not roots and from == "home" then
            render()
            return
        end
        local source = from == "review" and pending
        check.loading = true
        render()
        task.defer(function()
            local function stopped()
                return closed or inspection ~= check or page ~= "check"
            end
            if stopped() then
                return
            end
            local options = checkOptions(false)
            options.cancelled = stopped
            options.pause = function(objects)
                if not stopped() and body then
                    local label = body:FindFirstChild("Progress", true)
                    if label then
                        label.Text = "Checking visible layers · " .. objects
                    end
                end
                task.wait()
            end
            local ok, result = pcall(function()
                if source then
                    check.name = source.data.root.name
                    return Diagnostics.incoming(source.plan, source.data, options)
                end
                check.roots = Diagnostics.selection(roots)
                check.name = if #check.roots == 1 then check.roots[1].Name else #check.roots .. " selected objects"
                return Diagnostics.scan(check.roots, options)
            end)
            if stopped() then
                return
            end
            check.loading = nil
            if ok then
                check.result = result
            else
                report(friendly(result), "amber")
            end
            render()
        end)
    end
    local edit = { tab = "move", group = false, step = 4, ratio = false, units = "both", data = {} }
    local function refreshEdit()
        local ok, view = pcall(function()
            return StudioEdit.capture(Selection:Get())
        end)
        edit.view = if ok then view else StudioEdit.capture({})
        edit.error = if ok then nil else friendly(view)
        edit.data = {}
        edit.feedback = nil
        edit.tool, edit.conversion, edit.targetClass, edit.replace = nil, nil, nil, false
        edit.world, edit.placement = nil, nil
    end
    local function navigate(section)
        inspection = nil
        history.confirm, history.detail = nil, nil
        page = section
        report(nil)
        if section == "edit" then
            refreshEdit()
        end
        if section == "check" then
            openCheck("home")
        else
            render()
        end
    end
    openConverter = function(problem)
        local item = problem.targets[1]
        if issue ~= problem or not item:IsDescendantOf(StarterGui) or item.ClassName ~= problem.class then
            report("The original selection changed. Review the import again.", "amber")
            render()
            return
        end
        Selection:Set({ item })
        page = "edit"
        refreshEdit()
        edit.tool, edit.targetClass = "class", problem.requested
        report(nil)
        render()
    end
    local function toolUI()
        local current = inspection
        return {
            body = body,
            foot = foot,
            colors = colors,
            compact = compact,
            button = button,
            caption = caption,
            card = card,
            frame = frame,
            row = row,
            pager = pager,
            half = half,
            render = render,
            report = report,
            notice = notice,
            navigate = navigate,
            refreshEdit = refreshEdit,
            geometry = services.editGeometry,
            space = services.space,
            referenceRoots = services.referenceRoots,
            afterEdit = function(result, message)
                local selected = pcall(function()
                    Selection:Set({ result })
                end)
                refreshEdit()
                report(nil)
                edit.feedback = if selected then message else "Change applied. Check Explorer."
                render()
            end,
            reloadHistory = function()
                history = ImportHistory.open(services.history)
                report(nil)
                render()
            end,
            replay = function(entry)
                local ok, data, images = pcall(ImportHistory.input, entry)
                if ok then
                    review(data, "History", nil, nil, images)
                else
                    report("This review copy could not be opened. Use the original export.", "amber")
                    render()
                end
            end,
            back = function()
                if not current then
                    return navigate("home")
                end
                inspection, page = nil, current.from
                report(nil)
                render(current.returnScroll)
            end,
            checkSelection = function()
                openCheck("home", Selection:Get())
            end,
            recheck = function()
                openCheck(current.from, current.roots)
            end,
        }
    end
    local function reviewPage()
        local plan = pending.plan
        local name = (plan.target or plan.staged).Name
        notice(body)
        local selected = selectedCount(plan, pending.skipped)
        local remembered, accepted, overrides = decisionCounts(plan, pending.decisions)
        local total = selected + overrides
        local box = frame(body, "Destination")
        flow(box, 4)
        if #plan[expanded] > 0 and not pending.search then
            local top = frame(box, "ReviewTitle")
            local width = if compact then 46 else 66
            local title = caption(top, "Screen", name, 21, colors.text, true)
            title.Size = UDim2.new(1, -width - 8, 0, 30)
            local find = button(top, "Find", "Find", openSearch, "accent", UDim2.fromOffset(width, 30))
            find.Position = UDim2.new(1, -width, 0, 0)
        else
            caption(box, "Screen", name, 21, colors.text, true)
        end
        local action = if plan.target then "Update in StarterGui" else "Create in StarterGui"
        caption(box, "Path", pending.from .. "  /  " .. action, 13, colors.dim)
        if pending.from == "History" then
            caption(
                box,
                "HistoryNotice",
                "Reviewing an earlier input, including any skipped edits. Nothing changes until you apply.",
                13,
                colors.amber
            )
        end
        if plan.scope then
            caption(box, "Scope", "Selection only · " .. short(plan.scope.label, 90), 14, colors.mint, true)
            caption(
                box,
                "ScopeNote",
                "Only these layers and their contents are reviewed. Preview hides other layers.",
                13,
                colors.dim
            )
        end
        if total == 0 and plan.historyOnly > 0 and plan.added == 0 and remembered == 0 then
            caption(
                box,
                "Sync",
                "Only the import history needs updating. Visible properties stay as they are.",
                13,
                colors.dim
            )
        end
        if not pending.search then
            local warnings = pending.layoutCount
            local label = if not warnings or warnings == 0
                then "Check layout and text"
                elseif compact then "Check layout · " .. warnings
                else warnings
                    .. (if warnings == 1 then " layout warning" else " layout warnings")
                    .. " · Check text"
            button(box, "ReviewCheck", label, function()
                openCheck("review")
            end, "accent")
        end
        details(plan, selected, remembered, accepted)
        if pending.search then
            button(
                foot,
                "ShowAll",
                if compact then "Back to list" else "Back to full review",
                closeSearch,
                "primary"
            )
            return
        end
        local line = row(foot, "Actions")
        local width = if compact then (if pending.art then 56 else 46) else 76
        local label = confirmationLabel(plan, total, remembered)
        if compact then
            if not plan.target then
                label = "Create"
            elseif plan.added + total > 0 then
                label = "Apply "
                    .. (plan.added + total)
                    .. (if remembered > 0 then "\nSave " .. remembered else "")
            elseif remembered > 0 then
                label = "Save " .. remembered
            elseif plan.historyOnly > 0 then
                label = "Sync history"
            end
        end
        button(line, "Back", if pending.art then "Images" else "Back", function()
            if pending.art then
                page = "artwork"
                report(nil)
                render()
            else
                reset()
            end
        end, "normal", UDim2.new(0, width, 0, 36))
        button(line, "Apply", label, apply, "primary", UDim2.new(1, -width - 8, 0, 36))
    end

    local function success()
        local box = card(body, "Success")
        caption(box, "State", applied.title, 20, colors.mint, true)
        caption(box, "Name", "StarterGui  /  " .. applied.name, 15, colors.text, true)
        caption(box, "Summary", applied.summary, 14, colors.dim)
        if applied.changed then
            caption(box, "Undo", "Use Studio Undo to revert this import in one step.", 13, colors.dim)
        end
        if applied.skipped > 0 then
            caption(
                box,
                "Skipped",
                "Skipped changes and undecided conflicts will be offered again the next time you import this design.",
                13,
                colors.dim
            )
        end
        button(box, "Select", "Select in Explorer", function()
            if applied.target.Parent == StarterGui then
                Selection:Set({ applied.target })
            else
                report("The screen is no longer in StarterGui.", "amber")
                render()
            end
        end)
        button(box, "InspectImport", "Check imported screen", function()
            openCheck("done", { applied.target })
        end, "accent")
        button(box, "WorldImport", "Create world UI", function()
            if applied.target.Parent ~= StarterGui then
                report("The screen is no longer in StarterGui.", "amber")
                render()
                return
            end
            Selection:Set({ applied.target })
            page = "edit"
            refreshEdit()
            if edit.view.items[1] == applied.target then
                edit.tool = "world"
                edit.world = WorldUI.draft(edit.view, applied.designWidth, applied.designHeight)
            end
            report(nil)
            render()
        end)
        notice(body)
        if applied.sample then
            caption(
                body,
                "NextStep",
                if applied.sample == "Item shop"
                    then "Try renaming Buy under Speed tonic in Explorer. Then review a lower price and new colors. Your name stays in Studio."
                    else "Review the same revision again to see what remains. Approved changes will not be repeated.",
                14,
                colors.dim
            )
            button(
                body,
                "ReviewRevision",
                if applied.sample == "Item shop" then "Try second import" else "Review again",
                sample("Item shop v2"),
                "accent"
            )
        end
        button(body, "Details", if applied.open then "Hide import details" else "View import details", function()
            applied.open = not applied.open
            render(true)
        end, "quiet")
        if applied.open then
            local receipt = card(body, "ImportDetails")
            caption(
                receipt,
                "HowToCopy",
                "Select and copy this summary to share. It omits layer names, IDs and values.",
                13,
                colors.dim
            )
            local field = create("TextBox", receipt, "ImportSummary", {
                LayoutOrder = nextOrder(),
                BackgroundColor3 = colors.field,
                TextColor3 = colors.text,
                Font = Enum.Font.BuilderSans,
                TextSize = 14,
                TextXAlignment = Enum.TextXAlignment.Left,
                TextYAlignment = Enum.TextYAlignment.Top,
                TextEditable = false,
                ClearTextOnFocus = false,
                MultiLine = true,
                TextWrapped = true,
                RichText = false,
                BorderSizePixel = 0,
                Size = UDim2.new(1, 0, 0, 0),
                AutomaticSize = Enum.AutomaticSize.Y,
                Text = applied.receipt,
            })
            corners(field, 7)
            padding(field, 10, 9)
        end
        button(body, "OpenHistory", "View import history", function()
            applied = nil
            navigate("history")
        end, "accent")
        button(foot, "NextImport", "Import another screen", reset, "primary")
    end

    local function guide()
        local box = card(body, "Guide")
        caption(box, "Heading", "From Figma to Studio", 19, colors.text, true)
        caption(
            box,
            "Step1",
            "1   Select a frame in Figma, open FigRo, and check the pinned screen.",
            14,
            colors.dim
        )
        caption(
            box,
            "Step2",
            "2   Choose Export and copy the layout. For bigger designs, download the layout and open the file here.",
            14,
            colors.dim
        )
        caption(
            box,
            "Artwork",
            "For a ZIP, paste image IDs or match decals in Explorer. To check them, open Preview, load Roblox images and open the list. Test the final artwork in Play. FigRo never uploads from Studio.",
            14,
            colors.dim
        )
        caption(
            box,
            "Step3",
            "3   Review the destination and changes. Apply only when you recognize the design.",
            14,
            colors.dim
        )
        caption(
            box,
            "Step4",
            "4   Send the same frame again. Use Find to locate a layer or value. Skip a property to revisit it later. Text and its markup mode stay together. Local edits under Kept stay in Studio.",
            14,
            colors.dim
        )
        caption(
            box,
            "Conflicts",
            "If both sides edited a property, choose Keep Studio to remember your local value for this revision, or Use Figma to replace it on apply. Undecided conflicts stay in Studio and return next time.",
            14,
            colors.dim
        )
        local connection = card(body, "Privacy")
        caption(connection, "Title", "Optional transfer", 16, colors.text, true)
        caption(
            connection,
            "Service",
            "Pairing uses "
                .. CONNECT
                .. ". Queued layout data, including text and names, is kept up to five minutes. Pairing lasts up to 30 minutes. Only pair with a designer you trust.",
            13,
            colors.dim
        )
        caption(
            connection,
            "Manual",
            "Manual layouts work offline. ZIP decal matching may look up selected image IDs on Roblox.",
            13,
            colors.dim
        )
        button(foot, "Back", "Back to importer", reset, "primary")
    end

    local function imageListPage()
        local state = preview
        local snapshot = state.snapshot
        local heading = frame(body, "ImageCheck")
        flow(heading, 5)
        caption(heading, "Title", "Roblox images", 19, colors.text, true)
        local summary = snapshot.loaded
            .. " of "
            .. snapshot.linked
            .. (if snapshot.linked == 1 then " linked layer loaded" else " linked layers loaded")
        if snapshot.missing > 0 then
            summary ..= "  ·  " .. snapshot.missing .. " without a valid ID"
        end
        local complete = snapshot.unresolved == 0 and snapshot.missing == 0
        caption(heading, "LoadCount", summary, 14, if complete then colors.mint else colors.amber, true)
        caption(heading, "Scope", "Studio preview only. Test in Play with the intended account.", 13, colors.dim)
        if snapshot.unresolved > 0 then
            local hint = if snapshot.timedOut
                then "Check the ID and Roblox permissions. Slow delivery can also leave an image unloaded."
                else "Loading was still in progress. Check again and wait for the count to settle."
            caption(heading, "LoadHelp", hint, 13, colors.dim)
        end
        local count = #snapshot.rows
        local size = 4
        local pages = math.ceil(count / size)
        if pages > 1 then
            pager(snapshot.page, pages, function(n)
                snapshot.page = n
                render()
            end)
        end
        local first = (snapshot.page - 1) * size + 1
        for i = first, math.min(count, first + size - 1) do
            local entry = snapshot.rows[i]
            local box = card(body, "ImageResult" .. i, true)
            local result = if not entry.id
                then "Needs ID"
                elseif entry.ready then "Loaded"
                elseif snapshot.timedOut then "Not loaded"
                else "Unconfirmed"
            caption(
                box,
                "LayerStatus",
                result .. "  ·  Layer " .. entry.index,
                13,
                if entry.ready then colors.mint else colors.amber,
                true
            )
            caption(box, "LayerPath", readablePath(entry.path), 14, colors.text, true)
            if entry.id then
                caption(box, "RobloxId", "ID " .. entry.id, 13, colors.dim)
            end
            if entry.field and not entry.ready then
                button(box, "FixImage" .. i, "Edit ID", function()
                    local art = pending.art
                    local row = art.rows[entry.field]
                    if row.overrides[entry.layerId] then
                        for index, layer in ipairs(row.layers) do
                            if layer.id == entry.layerId then
                                art.current = entry.field
                                art.page = math.ceil(entry.field / artworkPageSize)
                                art.layerPage = math.ceil(index / artworkPageSize)
                                page, preview = "uses", nil
                                render()
                                return
                            end
                        end
                    end
                    focusArtwork(entry.field)
                end, "accent")
            elseif not entry.ready then
                caption(box, "DirectImage", "Check the source image in Figma.", 13, colors.dim)
            end
        end
        local line = row(foot, "ImageActions")
        local target = if state.from == "review" then "review" else "images"
        button(line, "Back", if compact then "Back" else "Back to " .. target, function()
            page, preview = state.from, nil
            render(state.scroll)
        end, "normal", half)
        button(line, "RetryImages", "Check again", function()
            state.snapshot = nil
            page = "preview"
            render()
        end, "primary", half)
    end

    local function designPage(head)
        local state = preview
        local function back()
            page, preview = state.from, nil
            render(state.scroll)
        end
        local area = frame(panel, "DesignPreview", 0)
        area.Position = UDim2.fromOffset(0, 55)
        area.Size = UDim2.new(1, 0, 1, -117)
        local ok, design = pcall(preparePreview, pending.data, pending.art)
        if not ok then
            padding(area, 12, 12)
            caption(area, "PreviewError", "Preview unavailable. Check the screen in Figma.", 14, colors.amber)
            button(foot, "Back", "Back", back, "primary")
            return
        end

        local inset = if compact then 8 else 14
        local function line(name, y, text, size, tint, bold)
            local label = caption(area, name, text, size, tint, bold, 20)
            label.Position = UDim2.fromOffset(inset, y)
            label.Size = UDim2.new(1, -2 * inset, 0, 20)
            return label
        end
        local heading = if pending.data.selection
            then "Selection only"
            elseif compact then "Incoming design"
            else "Incoming design  ·  " .. design.root.Name
        local name = line("Incoming", 6, heading, 15, colors.text, true)
        local size = line("Dimensions", 26, "", 12, colors.dim)
        local status = line("Sources", 0, "", 12, colors.dim)
        status.Position = UDim2.new(0, inset, 1, -24)
        local canvas = create("CanvasGroup", area, "Clip", {
            Position = UDim2.fromOffset(0, 50),
            Size = UDim2.new(1, 0, 1, -78),
            BackgroundColor3 = colors.field,
            BorderSizePixel = 0,
        })
        local viewport = create("ScrollingFrame", canvas, "Viewport", {
            Size = UDim2.fromScale(1, 1),
            BackgroundTransparency = 1,
            BorderSizePixel = 0,
            ScrollBarThickness = 6,
            ScrollBarImageColor3 = colors.dim,
            CanvasSize = UDim2.new(),
            ScrollingDirection = Enum.ScrollingDirection.XY,
        })
        local surface = frame(viewport, "Design", 0)
        surface.Size = UDim2.fromOffset(design.width, design.height)
        local scale = create("UIScale", surface, "Zoom")
        local function fit()
            local bounds = viewport.AbsoluteSize
            if bounds.X < 1 or bounds.Y < 1 then
                return
            end
            local zoom, actual = previewSize(design, bounds, state.original)
            scale.Scale = zoom
            surface.Position = UDim2.fromOffset(
                math.max(8, math.floor((bounds.X - actual.X) / 2)),
                math.max(8, math.floor((bounds.Y - actual.Y) / 2))
            )
            viewport.CanvasSize = UDim2.fromOffset(actual.X + 16, actual.Y + 16)
            if not state.original then
                viewport.CanvasPosition = Vector2.zero
            end
            size.Text = string.format(
                "%d × %d  ·  %d%%",
                math.round(design.width),
                math.round(design.height),
                math.round(100 * zoom)
            )
        end
        if math.max(design.width, design.height) <= 16384 then
            local toggle
            local function changeZoom()
                state.original = not state.original
                toggle.Text = if state.original then "Fit" else "100%"
                fit()
            end
            toggle = button(
                head,
                "ZoomMode",
                if state.original then "Fit" else "100%",
                changeZoom,
                "normal",
                UDim2.fromOffset(60, 30)
            )
            toggle.Position = UDim2.new(1, -60 - inset, 0, 12)
        end
        viewport:GetPropertyChangedSignal("AbsoluteSize"):Connect(fit)
        fit()

        local shared, localCount, waiting = {}, 0, {}
        local timeout = false
        if state.remote and design.linked > 0 then
            local width = if compact then 48 else 92
            name.Size = UDim2.new(1, -2 * inset - width - 6, 0, 20)
            if compact then
                name.Text = "Incoming"
            end
            local inspect = button(area, "ImageList", if compact then "List" else "Image list", function()
                state.pan = viewport.CanvasPosition
                state.snapshot = previewSnapshot(design, pending.art, timeout)
                page = "imageList"
                render()
            end, "accent", UDim2.fromOffset(width, 30))
            inspect.Position = UDim2.new(1, -inset - width, 0, if compact then 1 else 7)
            if compact then
                size.Position = UDim2.fromOffset(inset, 30)
            else
                size.Size = name.Size
            end
        end
        local function updateStatus(loaded, timedOut)
            timeout = timedOut
            if state.remote then
                local count = loaded .. " / " .. design.linked
                if timedOut then
                    status.Text = count
                        .. (if compact then "  ·  Check IDs" else " loaded  ·  Check IDs in Image list")
                else
                    status.Text = (if compact then "Roblox " else "Roblox images  ·  ") .. count .. " loaded"
                    if not compact and localCount > 0 then
                        status.Text ..= "  ·  " .. localCount .. " from ZIP"
                    end
                end
                status.TextColor3 = if loaded == design.linked then colors.mint else colors.amber
            elseif #design.rows > 0 then
                status.Text = (if compact then "ZIP " else "ZIP thumbnails  ·  ")
                    .. localCount
                    .. " / "
                    .. #design.rows
                if localCount == 0 then
                    status.Text = if compact then "Images hidden" else "Images hidden  ·  No ZIP thumbnails"
                end
            else
                status.Text = if compact then "Before local edits" else "Before local edits and skipped changes"
            end
        end
        for _, imageRow in ipairs(design.rows) do
            local item = imageRow.object
            if state.remote and imageRow.asset then
                item.Image = imageRow.asset
                table.insert(waiting, item)
            else
                local shown = false
                if imageRow.preview then
                    shown = pcall(function()
                        local key = imageRow.key
                        if not shared[key] then
                            shared[key] = localContent(imageRow.preview)
                        end
                        item.ImageContent = shared[key]
                        item.ImageRectOffset, item.ImageRectSize = previewRect(imageRow.width, imageRow.height)
                    end)
                end
                if shown then
                    localCount += 1
                else
                    item.BackgroundColor3 = colors.accent
                    item.BackgroundTransparency = 0.6
                end
            end
        end
        design.root.Parent = surface
        updateStatus(0, false)
        if #waiting > 0 then
            task.defer(trackPreviewImages, surface, waiting, updateStatus)
        end
        if state.original and state.pan then
            task.defer(function()
                if viewport.Parent then
                    viewport.CanvasPosition = state.pan
                end
            end)
        end
        local target = if state.from == "review" then "review" else "images"
        if design.linked > 0 then
            local actions = row(foot, "PreviewActions")
            local backWidth = if compact then 49 else 80
            button(actions, "Back", "Back", back, "normal", UDim2.fromOffset(backWidth, 36))
            local label = if state.remote
                then "Local only"
                elseif compact then "Load images"
                else "Load Roblox images"
            button(actions, "LoadImages", label, function()
                state.pan = viewport.CanvasPosition
                state.remote = not state.remote
                render()
            end, "primary", UDim2.new(1, -backWidth - 8, 0, 36))
        else
            button(foot, "Back", "Back to " .. target, back, "primary")
        end
    end

    render = function(keepScroll)
        if stopWatching then
            stopWatching()
            stopWatching = nil
        end
        local scroll = if typeof(keepScroll) == "Vector2"
            then keepScroll
            elseif keepScroll and body then body.CanvasPosition
            else Vector2.zero
        mode = layoutMode()
        compact = mode == "compact"
        if panel then
            panel:Destroy()
            clearThumbnails()
        end
        order, paste, reviewButton = 0, nil, nil
        panel = frame(host, "FigRo", 0, colors.base)
        panel.Size = UDim2.fromScale(1, 1)
        if mode == "tiny" then
            body, foot = nil, nil
            padding(panel, 8, 10)
            caption(panel, "Resize", "Enlarge FigRo to continue.", 14, colors.text, true)
            return
        end
        local head = frame(panel, "Header", 55, colors.surface)
        local mark = frame(head, "Mark", 24)
        mark.Size = UDim2.fromOffset(24, 24)
        mark.Position = UDim2.fromOffset(if compact then 8 else 16, 16)
        for i, width in ipairs({ 22, 15, 7 }) do
            local strip = frame(mark, "Bar" .. i, 6, if i == 3 then colors.mint else colors.accent)
            strip.Size = UDim2.fromOffset(width, 6)
            strip.Position = UDim2.fromOffset(0, (i - 1) * 8)
            corners(strip, 2)
        end
        local title = caption(head, "Brand", "FigRo", if compact then 18 else 21, colors.text, true, 28)
        title.Size = UDim2.fromOffset(57, 28)
        title.Position = UDim2.fromOffset(if compact then 37 else 46, 13)
        local version = caption(head, "Version", VERSION, 12, colors.dim, false, 24)
        version.Size = UDim2.new(1, -190, 0, 24)
        version.Position = UDim2.fromOffset(105, 16)
        version.Visible = not compact
        if page == "home" then
            local help = button(head, "Help", "Guide", showGuide, "normal", UDim2.fromOffset(66, 30))
            help.Position = UDim2.new(1, if compact then -74 else -81, 0, 12)
        elseif page == "artwork" or page == "review" then
            local inspect = button(head, "Preview", "Preview", function()
                preview = { from = page, scroll = body.CanvasPosition, original = false, remote = false }
                page = "preview"
                render()
            end, "accent", UDim2.fromOffset(if compact then 62 else 70, 30))
            inspect.Position = UDim2.new(1, if compact then -70 else -84, 0, 12)
        end
        local navigation = page == "home"
            or page == "edit"
            or page == "history"
            or (page == "check" and inspection.from == "home")
        local top = 55
        if navigation then
            local strip = ToolPages.tabs(
                toolUI(),
                panel,
                { { "home", "Import" }, { "edit", "Edit" }, { "check", "Check" }, { "history", "History" } },
                page,
                navigate
            )
            strip.Position = UDim2.fromOffset(0, 55)
            top += 36
        end
        body = create("ScrollingFrame", panel, "Body", {
            Position = UDim2.fromOffset(0, top),
            Size = UDim2.new(1, 0, 1, -(top + 62)),
            BackgroundTransparency = 1,
            BorderSizePixel = 0,
            ScrollBarThickness = 4,
            ScrollBarImageColor3 = colors.border,
            CanvasSize = UDim2.new(),
            AutomaticCanvasSize = Enum.AutomaticSize.Y,
            ScrollingDirection = Enum.ScrollingDirection.Y,
        })
        padding(body, if compact then 8 else 14, 14)
        flow(body, 12)
        foot = frame(panel, "Footer", 62, colors.surface)
        foot.Position = UDim2.new(0, 0, 1, -62)
        padding(foot, if compact then 8 else 14, 13)
        if page == "preview" then
            body:Destroy()
            body = nil
            designPage(head)
            return
        elseif page == "imageList" then
            imageListPage()
        elseif page == "artwork" then
            artworkPage()
        elseif page == "uses" then
            usesPage()
        elseif page == "review" then
            reviewPage()
        elseif page == "done" then
            success()
        elseif page == "guide" then
            guide()
        elseif page == "check" then
            ToolPages.check(toolUI(), inspection)
        elseif page == "edit" then
            ToolPages.edit(toolUI(), edit)
        elseif page == "history" then
            ToolPages.history(toolUI(), history)
        else
            home()
        end
        if keepScroll then
            local scrollBody = body
            task.defer(function()
                if scrollBody.Parent then
                    scrollBody.CanvasPosition = scroll
                end
            end)
        end
    end

    showGuide = function()
        page = "guide"
        render()
    end
    reset = function()
        if pending and pending.update then
            pending.update("dismissed")
        end
        page, pending, applied = if pending and pending.from == "History" then "history" else "home", nil, nil
        report(nil)
        render()
    end
    local function firstSection(plan)
        pending.search = nil
        expanded = if #plan.conflicts > 0
            then "conflicts"
            elseif #plan.updates > 0 then "updates"
            elseif #plan.additions > 0 then "additions"
            else "notes"
        detailPage = 1
    end
    local function showPlan(plan, changed)
        page, pending.plan = "review", plan
        local ok, layout = pcall(Diagnostics.incoming, plan, pending.data, checkOptions(true))
        pending.layoutCount = if ok then #layout.layout else nil
        report(nil)
        firstSection(plan)
        if changed then
            report("The layout or place changed. Check the new review before applying.", "amber")
        elseif #plan.changes == 0 and #plan.conflicts == 0 then
            report(
                if #plan.notes > 0
                    then "No automatic changes. Review the items kept in Studio."
                    else "This screen is up to date.",
                "mint"
            )
        end
        render()
    end
    reviewArtwork = function(bindings)
        local diagnosis = {}
        local ok, plan = pcall(planImport, pending.data, nil, nil, bindings, diagnosis)
        if not ok then
            report(friendly(plan), "danger", nil, diagnosis)
            render()
            return
        end
        local changed = pending.plan and not sameReview(pending.plan, plan)
        if changed then
            table.clear(pending.decisions)
            table.clear(pending.skipped)
            table.clear(pending.expanded)
        end
        pending.bindings = bindings
        showPlan(plan, changed)
    end
    review = function(input, from, archive, update, savedImages)
        if busy then
            return
        end
        busy = true
        local diagnosis = {}
        local ok, result = pcall(function()
            local data = input
            if type(input) == "string" then
                assert(#input <= MAX_LAYOUT, "This layout is over 16 MB. Export a smaller frame.")
                local decoded
                decoded, data = pcall(HttpService.JSONDecode, HttpService, (input:gsub("^\239\187\191", "")))
                assert(
                    decoded and type(data) == "table",
                    "This layout looks incomplete. Choose the downloaded JSON file or copy the full layout again."
                )
            end
            local art = collectArtwork(data, archive)
            if savedImages then
                ImportHistory.applyImages(art, savedImages)
            end
            local bindings, missing
            if art then
                local _
                bindings, _, missing = artworkBindings(art)
            end
            return {
                data = data,
                art = art,
                update = update,
                bindings = bindings,
                plan = if missing then nil else planImport(data, nil, nil, bindings, diagnosis),
                from = from,
                skipped = {},
                decisions = {},
                expanded = {},
            }
        end)
        busy = false
        if not ok then
            if update then
                update("rejected")
            end
            report(friendly(result), "danger", from, diagnosis)
            render()
            return
        end
        pending = result
        if update then
            update("review")
        end
        if pending.plan then
            showPlan(pending.plan)
        else
            page = "artwork"
            report(nil)
            render()
        end
    end
    openFile = function()
        busy = true
        local ok, input, archive = pcall(chooseLayout)
        busy = false
        if not ok then
            report(friendly(input), "danger")
            render()
        elseif input then
            review(input, if archive then "ZIP" else "File", archive)
        end
    end
    apply = function()
        if not pending or pending.search or busy then
            return
        end
        if RunService:IsRunning() then
            report("Stop Play mode before importing.", "amber")
            render()
            return
        end
        busy = true
        local diagnosis = {}
        local ok, result = pcall(function()
            local fresh = planImport(pending.data, pending.skipped, pending.decisions, pending.bindings, diagnosis)
            if not sameReview(pending.plan, fresh) then
                local hadChoices = next(pending.decisions) ~= nil
                table.clear(pending.decisions)
                pending.plan = if hadChoices
                    then planImport(pending.data, pending.skipped, nil, pending.bindings, diagnosis)
                    else fresh
                firstSection(pending.plan)
                pending.refreshed = true
                table.clear(pending.expanded)
                report(
                    if hadChoices
                        then "The place changed. Conflict choices were cleared. Review the new values before applying."
                        else "The place changed during review. Check the refreshed list before you apply.",
                    "amber"
                )
                return
            end
            local receipt = importReceipt(fresh, pending.skipped, pending.decisions)
            applyImport(fresh)
            local changed = #fresh.changes > 0
            local target = fresh.target or fresh.staged
            applied = {
                title = if not changed and fresh.deferred > 0
                    then "Studio values kept"
                    elseif not changed and fresh.skipped > 0 then "Update skipped"
                    elseif not changed then "Up to date"
                    elseif fresh.remembered > 0 and fresh.added + fresh.edited == 0 then "Choices saved"
                    elseif fresh.target then "Screen updated"
                    else "Screen created",
                target = target,
                name = target.Name,
                designWidth = pending.data.rootWidth or pending.data.root.width,
                designHeight = pending.data.rootHeight or pending.data.root.height,
                from = pending.from,
                sample = if pending.from == "Sample" and pending.data == samples["Item shop"]
                    then "Item shop"
                    elseif pending.from == "Sample" and pending.data == samples["Item shop v2"] then "Item shop v2"
                    else nil,
                changed = changed,
                skipped = fresh.skipped + fresh.deferred,
                summary = importSummary(fresh),
                receipt = receipt,
            }
            if pending.from == "Clipboard" then
                draft = ""
            end
            if pending.update then
                pending.update(
                    if changed
                        then (if applied.skipped > 0 then "partial" else "applied")
                        elseif applied.skipped > 0 then "skipped"
                        else "unchanged"
                )
            end
            -- The import has committed. A local settings failure must never
            -- turn a successful import into a failed or duplicate transfer.
            local recorded, saved = pcall(ImportHistory.add, history, pending, applied)
            pending, page = nil, "done"
            report(
                if not recorded
                    then "Import complete. History was unavailable."
                    elseif not saved then "Import complete. History is available for this session only."
                    else nil,
                "amber"
            )
        end)
        busy = false
        if not ok then
            report(friendly(result), "danger", nil, diagnosis)
        end
        render()
    end

    receiver = makeReceiver(function(mode, text)
        pairMode, pairText = mode, text or ""
        if page == "home" then
            render(true)
        end
    end, function(layout, update)
        if page == "home" and draft == "" and not busy and active() then
            review(layout, "Figma", nil, update)
        else
            queued = { layout = layout, update = update }
            if page == "home" then
                render(true)
            end
        end
    end, function()
        return active() and not busy and page == "home" and draft == "" and not queued
    end)
    render()
    local resize = host:GetPropertyChangedSignal("AbsoluteSize"):Connect(function()
        if mode ~= layoutMode() then
            render(true)
        end
    end)
    local function selectionChanged()
        if page == "edit" and not busy and not closed then
            -- Set() can deliver SelectionChanged after a conversion has
            -- already selected and captured the very same instance.
            if edit.view and pcall(StudioEdit.verify, edit.view, Selection:Get()) then
                return
            end
            refreshEdit()
            report(nil)
            render()
        end
    end
    local changed = Selection.SelectionChanged and Selection.SelectionChanged:Connect(selectionChanged)
    return {
        refreshSelection = selectionChanged,
        changeTheme = function(isLight)
            colors = palette(isLight)
            render(true)
        end,
        destroy = function()
            closed = true
            if changed then
                changed:Disconnect()
            end
            if stopWatching then
                stopWatching()
            end
            resize:Disconnect()
            receiver.dispose()
            panel:Destroy()
            clearThumbnails()
        end,
    }
end

-- Studio toolbar integration
local toolbar = plugin:CreateToolbar("FigRo")
local toggle = toolbar:CreateButton("FigRoImporter", "Review and import a FigRo layout", "", "FigRo")
toggle.ClickableWhenViewportHidden = true
local info = DockWidgetPluginGuiInfo.new(Enum.InitialDockState.Float, false, false, 390, 650, 310, 375)
local widget = plugin:CreateDockWidgetPluginGuiAsync("FigRoImporterGUI", info)
widget.Title = "FigRo"
widget.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
local studioSettings = settings().Studio
local function lightTheme()
    local color = studioSettings.Theme:GetColor(Enum.StudioStyleGuideColor.MainBackground)
    return color.R + color.G + color.B > 1.5
end
local panelController = makePanel(widget, lightTheme(), function()
    return widget.Enabled
end, {
    history = ImportHistory.storage(plugin, StudioService),
    artRoots = {
        game:GetService("Workspace"),
        game:GetService("ReplicatedStorage"),
        game:GetService("ServerStorage"),
    },
})
local themeConnection = studioSettings.ThemeChanged:Connect(function()
    panelController.changeTheme(lightTheme())
end)
toggle.Click:Connect(function()
    widget.Enabled = not widget.Enabled
end)
widget:GetPropertyChangedSignal("Enabled"):Connect(function()
    toggle:SetActive(widget.Enabled)
    if widget.Enabled then
        panelController.refreshSelection()
    end
end)
toggle:SetActive(widget.Enabled)
plugin.Unloading:Connect(function()
    themeConnection:Disconnect()
    panelController.destroy()
end)
