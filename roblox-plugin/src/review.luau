-- Keep display formatting separate from comparisons and saved FigRoBase values.
local function reviewValue(value, precise)
    local kind = typeof(value)
    if kind == "Color3" then
        return "#" .. string.upper(canonical(value))
    elseif kind == "table" and value.corners then
        local lines = {}
        for i, name in ipairs({ "Top left", "Top right", "Bottom right", "Bottom left" }) do
            table.insert(lines, name .. " " .. reviewValue(value.corners[i], precise))
        end
        return table.concat(lines, "  /  ")
    elseif kind == "boolean" then
        return if value then "On" else "Off"
    elseif kind == "number" then
        return tostring(math.round(value * 1000000) / 1000000)
    elseif kind == "UDim" then
        if value.Scale == 0 then
            return tostring(value.Offset) .. " px"
        end
        local percent = value.Scale * 100
        local ratio = reviewValue(if precise then percent else math.round(percent * 100) / 100) .. "%"
        if value.Offset == 0 then
            return ratio
        end
        return ratio .. (if value.Offset < 0 then " − " else " + ") .. math.abs(value.Offset) .. " px"
    elseif kind == "UDim2" or kind == "Vector2" then
        return reviewValue(value.X, precise) .. ", " .. reviewValue(value.Y, precise)
    elseif kind == "EnumItem" then
        return value.Name
    elseif kind == "Font" then
        local family = value.Family:match("([^/]+)%.json$") or value.Family
        return family
            .. " "
            .. value.Weight.Name
            .. (if value.Style.Name == "Normal" then "" else " " .. value.Style.Name)
    elseif kind == "ColorSequence" or kind == "NumberSequence" then
        local points = {}
        for _, stop in ipairs(value.Keypoints) do
            table.insert(points, reviewValue(stop.Value) .. " at " .. reviewValue(stop.Time * 100) .. "%")
        end
        return table.concat(points, "  /  ")
    end
    local text = tostring(value)
    if text == "" then
        return "(empty)"
    end
    -- Expose whitespace-only edits and line breaks in the review.
    if text:match("^%s") or text:match("%s$") or text:find("[%c]") then
        return "“" .. text:gsub("\n", "\\n"):gsub("\r", "\\r"):gsub("\t", "\\t") .. "”"
    end
    return text
end

local function selectedCount(plan, skipped)
    local count = 0
    for _, item in ipairs(plan.updates) do
        if not skipped[item.key] then
            count += 1
        end
    end
    return count
end

local function decisionCounts(plan, decisions)
    local studio, figma, edits = 0, 0, 0
    for _, item in ipairs(plan.conflicts) do
        if decisions[item.key] == "studio" then
            studio += 1
        elseif decisions[item.key] == "figma" then
            figma += 1
            edits += #item.values
        end
    end
    return studio, figma, edits
end

local function quantity(n, singular)
    return tostring(n) .. " " .. singular .. (if n == 1 then "" else "s")
end

local function confirmationLabel(plan, selected, remembered)
    if not plan.target then
        return "Create " .. plan.staged.Name
    end
    if remembered and remembered > 0 and plan.added + selected > 0 then
        return "Apply " .. (plan.added + selected) .. "  ·  Save " .. quantity(remembered, "choice")
    elseif plan.added > 0 then
        if selected > 0 then
            return "Add " .. plan.added .. "  ·  Update " .. selected
        end
        return "Add " .. quantity(plan.added, "object")
    elseif selected > 0 then
        return "Apply " .. quantity(selected, "change")
    elseif remembered and remembered > 0 then
        return "Save " .. quantity(remembered, "choice")
    elseif plan.historyOnly > 0 then
        return "Sync import history"
    elseif #plan.conflicts > 0 then
        return "Keep for now"
    end
    return if #plan.updates > 0 then "Skip this update" else "Done"
end

local function importSummary(plan)
    local parts = {}
    if plan.added > 0 then
        table.insert(parts, quantity(plan.added, "new object"))
    end
    if plan.edited > 0 then
        table.insert(parts, quantity(plan.edited, "change") .. " applied")
    end
    if #plan.notes + plan.remembered > 0 then
        table.insert(parts, (#plan.notes + plan.remembered) .. " kept")
    end
    if plan.skipped > 0 then
        table.insert(parts, plan.skipped .. " skipped")
    end
    if plan.deferred > 0 then
        table.insert(parts, quantity(plan.deferred, "conflict") .. " deferred")
    end
    if plan.remembered > 0 then
        table.insert(parts, quantity(plan.remembered, "Studio choice") .. " saved")
    elseif plan.historyOnly > 0 and plan.edited + plan.added == 0 then
        table.insert(parts, "Import history synced")
    end
    return if #parts > 0 then table.concat(parts, "  ·  ") else "No changes needed."
end
