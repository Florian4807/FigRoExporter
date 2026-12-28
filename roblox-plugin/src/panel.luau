local function palette(light)
    local function color(dark, bright)
        return Color3.fromHex(if light then bright else dark)
    end
    return {
        base = color("17181E", "F5F5F9"),
        surface = color("1E1F27", "FFFFFF"),
        field = color("282933", "ECECF3"),
        border = color("3A3B47", "D5D6E2"),
        text = color("F5F5FB", "212231"),
        dim = color("A8ABBD", "5D6073"),
        accent = color("B7A3FF", "6643CC"),
        ink = color("1B1234", "FFFFFF"),
        mint = color("75E8C7", "11745E"),
        amber = color("F7C376", "94641B"),
        danger = color("FFA8AC", "AF2938"),
        tint = color("342F4F", "E8E1FF"),
    }
end

local function create(class, parent, name, properties)
    local instance = Instance.new(class)
    instance.Name = name
    for key, value in pairs(properties or {}) do
        instance[key] = value
    end
    instance.Parent = parent
    return instance
end

local function corners(parent, px)
    create("UICorner", parent, "Corners", { CornerRadius = UDim.new(0, px) })
end

local function padding(parent, x, y)
    create("UIPadding", parent, "Inset", {
        PaddingLeft = UDim.new(0, x),
        PaddingRight = UDim.new(0, x),
        PaddingTop = UDim.new(0, y),
        PaddingBottom = UDim.new(0, y),
    })
end

local function flow(parent, space, horizontal)
    create("UIListLayout", parent, "Layout", {
        Padding = UDim.new(0, space),
        SortOrder = Enum.SortOrder.LayoutOrder,
        FillDirection = if horizontal then Enum.FillDirection.Horizontal else Enum.FillDirection.Vertical,
    })
end

local function short(text, length)
    local ok, cut = pcall(utf8.offset, text, length + 1)
    if ok and cut then
        return text:sub(1, cut - 1) .. "…"
    end
    return text
end

local function friendly(err)
    local message = tostring(err):gsub("^.-:%d+:%s*", "")
    if message:find("attempt to ") or message:find("expected, got") or message:find("Unable to assign") then
        return "A layout value is invalid. Re-export the screen with FigRo 2."
    end
    return short(message, 320)
end

local function protectSelection()
    local items = {}
    local protect = false
    for _, item in ipairs(Selection:Get()) do
        if item:IsDescendantOf(StarterGui) and item:GetAttribute("FigRoId") and item:GetAttribute("FigRoBase") then
            table.insert(items, item)
            if not item:GetAttribute("FigRoLocked") then
                protect = true
            end
        end
    end
    assert(#items > 0, "Select one or more imported objects in StarterGui first.")
    local recording = ChangeHistoryService:TryBeginRecording("FigRoLock", "FigRo property protection")
    assert(recording, "Finish the active edit before changing protection.")
    local ok, reason = pcall(function()
        for _, item in ipairs(items) do
            item:SetAttribute("FigRoLocked", protect or nil)
        end
    end)
    ChangeHistoryService:FinishRecording(
        recording,
        if ok then Enum.FinishRecordingOperation.Commit else Enum.FinishRecordingOperation.Cancel
    )
    if not ok then
        error(reason)
    end
    return (if protect then "Protected " else "Unlocked ") .. #items .. " selected objects."
end

local function makePanel(host, light, active)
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
    local pending, queued, applied, statusText, statusTone, pasteError
    local expanded, detailPage = "updates", 1
    local advanced, order = false, 0
    local panel, body, foot, paste, reviewButton, receiver
    local render, review, reset, openFile, apply, showGuide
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
    local function card(parent, name)
        local box = frame(parent, name, nil, colors.surface)
        corners(box, 10)
        padding(box, 13, 12)
        flow(box, 9)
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
                if not busy then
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
    local function report(text, tone, from)
        statusText, statusTone = text, tone
        pasteError = from == "Clipboard"
    end
    local function notice(parent)
        if statusText then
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
            caption(box, "Expires", "Use within five minutes. Keep this code private.", 13, colors.dim)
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
                    then "Send a screen from Figma. Nothing changes until you apply it."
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
            "For a ZIP, upload its PNGs to Roblox first. Keep the filename prefixes, select the decals in Explorer, then match them before opening the layout.",
            13,
            colors.dim
        )
        button(box, "Decals", "Match selected decals", function()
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
                review(data, "Figma")
            end, "primary")
        end
        showPairing()
        local box = card(body, "Manual")
        caption(box, "Title", "Open a layout", 16, colors.text, true)
        button(box, "Open", "Choose .figro.json file", openFile)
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

    local function choices(plan, selected)
        local line = frame(body, "Selection", 30)
        local label = if compact
            then selected .. " / " .. #plan.updates
            else selected .. " of " .. #plan.updates .. " selected"
        local width = if compact then 68 else 96
        local count = caption(line, "Count", label, 14, colors.text, true, 30)
        count.Size = UDim2.new(1, -width - 8, 0, 30)
        local all = selected == #plan.updates
        local toggleAll = button(line, "ToggleAll", if all then "Skip all" else "Select all", function()
            table.clear(pending.skipped)
            if all then
                for _, item in ipairs(plan.updates) do
                    pending.skipped[item.key] = true
                end
            end
            render(true)
        end, "accent", UDim2.fromOffset(width, 30))
        toggleAll.Position = UDim2.new(1, -width, 0, 0)
    end

    local function conflictRow(parent, item, index)
        local choice = pending.decisions[item.key]
        local tile = card(parent, "Conflict" .. index)
        caption(tile, "Path", item.path, 13, colors.dim)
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

    local function details(plan, selected, remembered, accepted)
        local counts = frame(body, "Sections", 36)
        flow(counts, 6, true)
        for _, entry in ipairs({ { "additions", "New" }, { "updates", "Changes" }, { "notes", "Kept" } }) do
            local key, name = entry[1], entry[2]
            if compact and key == "updates" then
                name = "Edits"
            end
            button(counts, key, name .. (if compact then "\n" else " ") .. #plan[key], function()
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
        local list = plan[expanded]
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
            choices(plan, selected)
        elseif expanded == "conflicts" then
            caption(
                body,
                "ConflictHelp",
                "Both sides edited these values. Keep Studio saves your choice for this revision. Click again to decide later.",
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
            local line = row(body, "Pages")
            local third = UDim2.new(1 / 3, -6, 0, 36)
            button(line, "Previous", if compact then "Prev" else "Previous", function()
                detailPage -= 1
                render()
            end, "normal", third, detailPage <= 1)
            local info = caption(line, "Index", detailPage .. " / " .. pages, 13, colors.dim, false, 36)
            info.Size = third
            info.TextXAlignment = Enum.TextXAlignment.Center
            button(line, "Next", "Next", function()
                detailPage += 1
                render()
            end, "normal", third, detailPage >= pages)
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

    local function reviewPage()
        local plan = pending.plan
        local name = (plan.target or plan.staged).Name
        notice(body)
        local selected = selectedCount(plan, pending.skipped)
        local remembered, accepted, overrides = decisionCounts(plan, pending.decisions)
        local total = selected + overrides
        local box = frame(body, "Destination")
        flow(box, 4)
        caption(box, "Screen", name, 21, colors.text, true)
        local action = if plan.target then "Update in StarterGui" else "Create in StarterGui"
        caption(box, "Path", pending.from .. "  /  " .. action, 13, colors.dim)
        if total == 0 and plan.historyOnly > 0 and plan.added == 0 and remembered == 0 then
            caption(
                box,
                "Sync",
                "Only the import history needs updating. Visible properties stay as they are.",
                13,
                colors.dim
            )
        end
        details(plan, selected, remembered, accepted)
        local line = row(foot, "Actions")
        local width = if compact then 46 else 76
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
        button(line, "Back", "Back", reset, "normal", UDim2.new(0, width, 0, 36))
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
            "Step3",
            "3   Review the destination and changes. Apply only when you recognize the design.",
            14,
            colors.dim
        )
        caption(
            box,
            "Step4",
            "4   Send the same frame again. Skip any property you want to revisit later. Text and its markup mode stay together. Local edits under Kept stay in Studio.",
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

    render = function(keepScroll)
        local scroll = if keepScroll and body then body.CanvasPosition else Vector2.zero
        mode = layoutMode()
        compact = mode == "compact"
        if panel then
            panel:Destroy()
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
        mark.Position = UDim2.fromOffset(16, 16)
        for i, width in ipairs({ 22, 15, 7 }) do
            local strip = frame(mark, "Bar" .. i, 6, if i == 3 then colors.mint else colors.accent)
            strip.Size = UDim2.fromOffset(width, 6)
            strip.Position = UDim2.fromOffset(0, (i - 1) * 8)
            corners(strip, 2)
        end
        local title = caption(head, "Brand", "FigRo", 21, colors.text, true, 28)
        title.Size = UDim2.fromOffset(57, 28)
        title.Position = UDim2.fromOffset(46, 13)
        local version = caption(head, "Version", VERSION, 12, colors.dim, false, 24)
        version.Size = UDim2.new(1, -190, 0, 24)
        version.Position = UDim2.fromOffset(105, 16)
        version.Visible = not compact
        if page == "home" then
            local help = button(head, "Help", "Guide", showGuide, "normal", UDim2.fromOffset(66, 30))
            help.Position = UDim2.new(1, -81, 0, 12)
        end
        body = create("ScrollingFrame", panel, "Body", {
            Position = UDim2.fromOffset(0, 55),
            Size = UDim2.new(1, 0, 1, -117),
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
        if page == "review" then
            reviewPage()
        elseif page == "done" then
            success()
        elseif page == "guide" then
            guide()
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
        page, pending, applied = "home", nil, nil
        report(nil)
        render()
    end
    local function firstSection(plan)
        expanded = if #plan.conflicts > 0
            then "conflicts"
            elseif #plan.updates > 0 then "updates"
            elseif #plan.additions > 0 then "additions"
            else "notes"
        detailPage = 1
    end
    review = function(input, from)
        if busy then
            return
        end
        busy = true
        local ok, result = pcall(function()
            local data = input
            if type(input) == "string" then
                assert(#input <= 16 * 1024 * 1024, "This layout is over 16 MB. Export a smaller frame.")
                local decoded
                decoded, data = pcall(HttpService.JSONDecode, HttpService, (input:gsub("^\239\187\191", "")))
                assert(
                    decoded and type(data) == "table",
                    "This layout looks incomplete. Choose the downloaded JSON file or copy the full layout again."
                )
            end
            return {
                data = data,
                plan = planImport(data),
                from = from,
                skipped = {},
                decisions = {},
                expanded = {},
            }
        end)
        busy = false
        if not ok then
            report(friendly(result), "danger", from)
            render()
            return
        end
        page, pending = "review", result
        report(nil)
        firstSection(pending.plan)
        if #pending.plan.changes == 0 and #pending.plan.conflicts == 0 then
            report(
                if #pending.plan.notes > 0
                    then "No automatic changes. Review the items kept in Studio."
                    else "This screen is up to date.",
                "mint"
            )
        end
        render()
    end
    openFile = function()
        busy = true
        local ok, input = pcall(function()
            local file = StudioService:PromptImportFileAsync({ "json" })
            if not file then
                return nil
            end
            return file:GetBinaryContents()
        end)
        busy = false
        if not ok then
            report("Could not open that file. Choose a .figro.json layout or paste it here.", "danger")
            render()
        elseif input then
            review(input, "File")
        end
    end
    apply = function()
        if not pending or busy then
            return
        end
        if RunService:IsRunning() then
            report("Stop Play mode before importing.", "amber")
            render()
            return
        end
        busy = true
        local ok, result = pcall(function()
            local fresh = planImport(pending.data, pending.skipped, pending.decisions)
            if not sameReview(pending.plan, fresh) then
                local hadChoices = next(pending.decisions) ~= nil
                table.clear(pending.decisions)
                pending.plan = if hadChoices then planImport(pending.data, pending.skipped) else fresh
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
                from = pending.from,
                sample = if pending.from == "Sample" and pending.data == samples["Item shop"]
                    then "Item shop"
                    elseif pending.from == "Sample" and pending.data == samples["Item shop v2"] then "Item shop v2"
                    else nil,
                changed = changed,
                skipped = fresh.skipped + fresh.deferred,
                summary = importSummary(fresh),
            }
            if pending.from == "Clipboard" then
                draft = ""
            end
            pending, page = nil, "done"
            report(nil)
        end)
        busy = false
        if not ok then
            report(friendly(result), "danger")
        end
        render()
    end

    receiver = makeReceiver(function(mode, text)
        pairMode, pairText = mode, text or ""
        if page == "home" then
            render(true)
        end
    end, function(layout)
        if page == "home" and draft == "" and not busy and active() then
            review(layout, "Figma")
        else
            queued = layout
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
    return {
        changeTheme = function(isLight)
            colors = palette(isLight)
            render(true)
        end,
        destroy = function()
            resize:Disconnect()
            receiver.dispose()
            panel:Destroy()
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
local studioSettings = settings().Studio
local function lightTheme()
    local color = studioSettings.Theme:GetColor(Enum.StudioStyleGuideColor.MainBackground)
    return color.R + color.G + color.B > 1.5
end
local panelController = makePanel(widget, lightTheme(), function()
    return widget.Enabled
end)
local themeConnection = studioSettings.ThemeChanged:Connect(function()
    panelController.changeTheme(lightTheme())
end)
toggle.Click:Connect(function()
    widget.Enabled = not widget.Enabled
end)
widget:GetPropertyChangedSignal("Enabled"):Connect(function()
    toggle:SetActive(widget.Enabled)
end)
toggle:SetActive(widget.Enabled)
plugin.Unloading:Connect(function()
    themeConnection:Disconnect()
    panelController.destroy()
end)
