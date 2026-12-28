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
    local page, draft, pairMode, pairText, busy = "home", "", "idle", "", false
    local pending, queued, applied, statusText, statusTone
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
            TextSize = 14,
            Font = Enum.Font.BuilderSansMedium,
            BorderSizePixel = 0,
            TextTruncate = Enum.TextTruncate.AtEnd,
            Text = text,
            RichText = false,
            AutoButtonColor = not disabled,
            Selectable = not disabled,
        })
        corners(obj, 7)
        padding(obj, 7, 0)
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
    local function report(text, tone)
        statusText, statusTone = text, tone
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

    local function examples()
        local function sample(name)
            return function()
                samples = samples or HttpService:JSONDecode(SAMPLE_LAYOUTS)
                review(samples[name], "Sample")
            end
        end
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
        caption(box, "PasteLabel", "Or paste a layout from Figma", 13, colors.dim)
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
            draft = paste.Text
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

    local function details(plan)
        local counts = frame(body, "Sections", 36)
        flow(counts, 6, true)
        for _, entry in ipairs({ { "additions", "New" }, { "updates", "Changes" }, { "notes", "Kept" } }) do
            local key, name = entry[1], entry[2]
            button(counts, key, name .. " " .. #plan[key], function()
                expanded = key
                detailPage = 1
                render()
            end, if key == expanded then "primary" else "normal", UDim2.new(1 / 3, -4, 0, 36))
        end
        local list = plan[expanded]
        local box = card(body, "ChangeList")
        local headers = { additions = "New objects", updates = "Properties to update", notes = "Kept in Studio" }
        caption(box, "Title", headers[expanded], 15, colors.text, true)
        if #list == 0 then
            caption(box, "Empty", "No items in this section.", 13, colors.dim)
        end
        local pageSize = 12
        local pages = math.ceil(#list / pageSize)
        local first = (detailPage - 1) * pageSize + 1
        if pages > 1 then
            local line = row(box, "Pages")
            local third = UDim2.new(1 / 3, -6, 0, 36)
            button(line, "Previous", "Previous", function()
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
        for i = first, math.min(#list, first + pageSize - 1) do
            caption(box, "Detail" .. i, list[i], 13, if expanded == "notes" then colors.amber else colors.dim)
        end
    end

    local function reviewPage()
        local plan = pending.plan
        local name = (plan.target or plan.staged).Name
        notice(body)
        local box = card(body, "Destination")
        caption(box, "Action", if plan.target then "UPDATE SCREEN" else "NEW SCREEN", 12, colors.accent, true)
        caption(box, "Screen", name, 21, colors.text, true)
        caption(box, "Path", pending.from .. "  /  StarterGui  /  " .. name, 13, colors.dim)
        if plan.target then
            caption(
                box,
                "Summary",
                "Local scripts stay attached. Review changed and protected properties below.",
                13,
                colors.dim
            )
        end
        details(plan)
        local line = row(foot, "Actions")
        button(line, "Back", "Back", reset, "normal", UDim2.new(0, 76, 0, 36))
        local label = (if plan.target then "Update " else "Create ") .. name
        if #plan.changes == 0 then
            label = "Done"
        end
        button(line, "Apply", label, apply, "primary", UDim2.new(1, -84, 0, 36))
    end

    local function success()
        local box = card(body, "Success")
        caption(box, "State", applied.title, 20, colors.mint, true)
        caption(box, "Name", "StarterGui  /  " .. applied.name, 15, colors.text, true)
        caption(box, "Summary", applied.summary, 14, colors.dim)
        if applied.changed then
            caption(box, "Undo", "Use Studio Undo to revert this import in one step.", 13, colors.dim)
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
        if applied.from == "Sample" and applied.name == "Item shop" then
            caption(
                body,
                "NextStep",
                "Try a revision. Rename a Buy button, then open Item shop · second import. The price and color change while your name stays in Studio.",
                14,
                colors.dim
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
            "4   Send the same frame again to update the original screen. Review local edits under Kept.",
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
        if panel then
            panel:Destroy()
        end
        order, paste, reviewButton = 0, nil, nil
        panel = frame(host, "FigRo", 0, colors.base)
        panel.Size = UDim2.fromScale(1, 1)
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
        version.Size = UDim2.fromOffset(50, 24)
        version.Position = UDim2.fromOffset(105, 16)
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
        padding(body, 14, 14)
        flow(body, 12)
        foot = frame(panel, "Footer", 62, colors.surface)
        foot.Position = UDim2.new(0, 0, 1, -62)
        padding(foot, 14, 13)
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
            return { data = data, plan = planImport(data), from = from }
        end)
        busy = false
        if not ok then
            report(friendly(result), "danger")
            render()
            return
        end
        page, pending = "review", result
        report(nil)
        expanded = if #pending.plan.updates > 0
            then "updates"
            elseif #pending.plan.additions > 0 then "additions"
            else "notes"
        detailPage = 1
        if #pending.plan.changes == 0 then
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
            local fresh = planImport(pending.data)
            if not sameReview(pending.plan, fresh) then
                pending.plan = fresh
                detailPage = 1
                report("The place changed during review. Check the refreshed list before you apply.", "amber")
                return
            end
            applyImport(fresh)
            local changed = #fresh.changes > 0
            local target = fresh.target or fresh.staged
            applied = {
                title = if not changed
                    then "Up to date"
                    elseif fresh.target then "Screen updated"
                    else "Screen created",
                target = target,
                name = target.Name,
                from = pending.from,
                changed = changed,
                summary = string.format(
                    "%d new objects, %d property updates, %d kept.",
                    fresh.added,
                    fresh.edited,
                    #fresh.notes
                ),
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
    return {
        changeTheme = function(isLight)
            colors = palette(isLight)
            render(true)
        end,
        destroy = function()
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
