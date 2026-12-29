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

-- Search the labels and values the reviewer can see, never source IDs or
-- serialized metadata. Use plain substring matching even for patterns in names.
local function reviewMatches(items, query)
    local needle = string.lower(query)
    local function has(value)
        return type(value) == "string" and string.find(string.lower(value), needle, 1, true) ~= nil
    end
    local function property(row)
        if has(row.field) or has(row.reason) then
            return true
        end
        if row.before == nil and row.after == nil then
            return false
        end
        local before, after = reviewValue(row.before), reviewValue(row.after)
        if before == after then
            before, after = reviewValue(row.before, true), reviewValue(row.after, true)
        end
        return has(before) or has(after)
    end
    local function matches(entry)
        if type(entry) == "string" then
            return has(entry)
        end
        if has(entry.path) or has(entry.hint) or property(entry) then
            return true
        end
        if entry.values then
            for _, value in entry.values do
                if property(value) then
                    return true
                end
            end
        end
        return false
    end
    -- Keep a single decision visible in full. Text and RichText share the
    -- same key, even when just the new text matches a search.
    local hits, keys = {}, {}
    for _, entry in items do
        if matches(entry) then
            hits[entry] = true
            if type(entry) == "table" and entry.key then
                keys[entry.key] = true
            end
        end
    end
    local list = {}
    local coupled = false
    for _, entry in items do
        if hits[entry] then
            table.insert(list, entry)
        elseif type(entry) == "table" and keys[entry.key] then
            coupled = true
            table.insert(list, entry)
        end
    end
    return list, coupled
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

-- Keep the result portable. Only property names defined by the importer,
-- fixed decision labels and totals belong here, never names, paths or values.
local function importReceipt(plan, skipped, decisions)
    local lines = {
        "FigRo " .. VERSION .. "  /  Studio import",
        importSummary(plan),
    }
    local changed, held, later = {}, {}, {}
    local function increment(group, name)
        group[name] = (group[name] or 0) + 1
    end
    for _, row in plan.updates do
        increment(if skipped[row.key] then later else changed, row.field)
    end
    for _, row in plan.notes do
        increment(held, row.reason)
    end
    for _, group in plan.conflicts do
        if decisions[group.key] == "figma" then
            for _, row in group.values do
                increment(changed, row.field)
            end
        elseif decisions[group.key] == "studio" then
            increment(held, "Keep Studio")
        else
            increment(later, "Undecided conflict")
        end
    end
    local function section(label, counts)
        local keys = {}
        for key in counts do
            table.insert(keys, key)
        end
        if #keys == 0 then
            return
        end
        table.sort(keys)
        table.insert(lines, "")
        table.insert(lines, label)
        for _, key in keys do
            table.insert(lines, key .. "  ×  " .. counts[key])
        end
    end
    section("Properties applied", changed)
    section("Kept in Studio", held)
    section("For later review", later)
    if plan.replaced > 0 then
        table.insert(lines, "")
        table.insert(lines, "Conflicts resolved with Figma  ·  " .. plan.replaced)
    end
    return table.concat(lines, "\n")
end
