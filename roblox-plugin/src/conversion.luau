local ClassConversion = {
    classes = {
        "Frame",
        "CanvasGroup",
        "TextLabel",
        "TextButton",
        "ImageLabel",
        "ImageButton",
        "TextBox",
        "ScrollingFrame",
    },
}
do
    -- Studio cannot preserve Instance identity across a class change. Check
    -- common explicit references and decline replacement if the scan is too
    -- large to complete. Scripts elsewhere can still look up a class by name.
    local function references(source, roots)
        local scanned = 0
        local function walk(obj, depth)
            scanned += 1
            if scanned > 30000 or depth > 160 then
                return "Reference scan limit reached. Use a copy."
            end
            if obj ~= source then
                if obj:IsA("ObjectValue") and obj.Value == source then
                    return "An ObjectValue refers to this layer. Use a copy."
                elseif obj:IsA("GuiObject") then
                    for _, field in ipairs(Visual.links) do
                        if obj[field] == source then
                            return "Another UI references this layer through " .. field .. ". Use a copy."
                        end
                    end
                elseif obj:IsA("UIDragDetector") then
                    if obj.ReferenceUIInstance == source or obj.BoundingUI == source then
                        return "A drag control references this layer."
                    end
                elseif obj:IsA("UIPageLayout") and obj.CurrentPage == source then
                    return "This layer is the active page. Use a copy."
                end
            end
            for _, child in ipairs(obj:GetChildren()) do
                local reason = walk(child, depth + 1)
                if reason then
                    return reason
                end
            end
            return nil
        end
        for _, root in ipairs(roots) do
            local reason = walk(root, 0)
            if reason then
                return reason
            end
        end
        return nil
    end
    function ClassConversion.roots()
        local roots = {}
        local include = {
            StarterGui = true,
            Workspace = true,
            ServerStorage = true,
            ServerScriptService = true,
            ReplicatedStorage = true,
            ReplicatedFirst = true,
            StarterPack = true,
            StarterPlayer = true,
            Lighting = true,
            Teams = true,
            SoundService = true,
            TextChatService = true,
            MaterialService = true,
        }
        for _, service in ipairs(game:GetChildren()) do
            if include[service.ClassName] then
                table.insert(roots, service)
            end
        end
        return roots
    end
    local function lostProperties(node, target)
        local defaults = Instance.new(node.class)
        local lost = {}
        for key, value in pairs(node.values) do
            local incompatible = not Visual.fields[target].valid[key]
                or (key == "Style" and (target == "Frame" or node.class == "Frame"))
            if incompatible and value ~= defaults[key] and value ~= "" then
                table.insert(lost, key)
            end
        end
        defaults:Destroy()
        if
            Visual.family[node.class] == "text"
            and Visual.family[target] ~= "text"
            and node.values.Text ~= ""
            and not table.find(lost, "Text")
        then
            table.insert(lost, "Text")
        end
        table.sort(lost)
        return lost
    end

    local function tagSet(obj)
        local tags = {}
        for _, value in ipairs(obj:GetTags()) do
            tags[value] = true
        end
        return tags
    end
    local function metadata(source)
        local pointers = {}
        for _, key in ipairs(Visual.links) do
            pointers[key] = source[key]
        end
        return { tags = tagSet(source), attr = source:GetAttributes(), links = pointers }
    end
    local function transfer(source, target, info)
        for tag in pairs(info.tags) do
            target:AddTag(tag)
        end
        for key, value in pairs(info.links) do
            target[key] = if value == source then target else value
        end
        for key, value in pairs(info.attr) do
            if key == "FigRoBase" then
                local previous = HttpService:JSONDecode(value)
                assert(
                    previous.format == 2 and type(previous.children) == "table",
                    "Update the linked screen before converting it."
                )
                styleDefaults(source, previous)
                local nextBase = snapshot(target)
                for field in pairs(nextBase) do
                    if previous[field] ~= nil then
                        nextBase[field] = previous[field]
                    end
                end
                nextBase.format = 2
                nextBase.children = previous.children
                if nextBase.Image then
                    nextBase.imageKey = previous.imageKey
                end
                value = HttpService:JSONEncode(nextBase)
            end
            target:SetAttribute(key, value)
        end
    end

    function ClassConversion.plan(source, target, replace, roots)
        assert(
            source and source.Parent and allowedClasses[source.ClassName] and StudioEdit.localTarget(source),
            "Select one frame, text control or image in a place."
        )
        assert(
            table.find(ClassConversion.classes, target) and target ~= source.ClassName,
            "Choose a different GUI class."
        )
        assert(not StudioEdit.locked(source), "Unlock the layer before conversion.")
        assert(not Visual.hasPackage(source), "Edit the source package or choose a control outside it.")
        local capture = Visual.capture(source)
        assert(not capture.dynamic, "A live camera or editable image cannot be copied safely.")
        local lost = lostProperties(capture.root, target)
        local attrs
        local name = source.Name
        if replace then
            assert(source.Archivable, "This layer is not archivable. Use a copy.")
            assert(not capture.locked, "A child is protected. Unlock it or use a copy.")
            assert(
                capture.skipped == 0,
                "This layer contains "
                    .. (capture.unsupported or "an unsupported object")
                    .. ". Use a copy to leave it intact."
            )
            assert(#lost == 0, "The new class would drop " .. table.concat(lost, ", ") .. ". Use a copy.")
            assert(
                not source:GetAttribute("FigRoId") or source:GetAttribute("FigRoBase"),
                "The import link is incomplete. Use a copy."
            )
            assert(
                not source.Parent:FindFirstChildWhichIsA("UIPageLayout"),
                "Page layouts depend on child order. Use a copy."
            )
            local reason = references(source, roots or ClassConversion.roots())
            assert(not reason, reason)
            attrs = metadata(source)
        else
            name = Visual.unique(source.Parent, name .. " (" .. target .. ")")
        end
        return { source = source, target = target, replace = replace, name = name, capture = capture, attrs = attrs, lost = lost }
    end

    function ClassConversion.apply(review, selection, roots)
        local source = review.source
        assert(#selection == 1 and selection[1] == source, "Select the reviewed control again.")
        assert(not RunService:IsRunning(), "Stop Play before converting a layer.")
        local fresh = ClassConversion.plan(source, review.target, review.replace, roots)
        local current, prior = fresh.attrs, review.attrs
        assert(
            review.name == fresh.name
                and Visual.same(review.capture, fresh.capture)
                and (
                    not prior
                    or (
                        Visual.equalMap(prior.tags, current.tags)
                        and Visual.equalMap(prior.attr, current.attr)
                        and Visual.equalMap(prior.links, current.links)
                    )
                ),
            "The selection changed after review. Check it again."
        )
        local nextObject = Visual.make(fresh.capture.root, review.target, not review.replace)
        local parent = source.Parent
        local children = source:GetChildren()
        local ok, why = pcall(function()
            nextObject.Name = fresh.name
            if review.replace then
                transfer(source, nextObject, current)
            else
                nextObject.Visible = false
            end
            StudioEdit.record(
                if review.replace then "Convert UI class" else "Copy as " .. review.target,
                function()
                    if review.replace then
                        for _, child in ipairs(children) do
                            child.Parent = nextObject
                        end
                        source.Parent = nil
                    end
                    nextObject.Parent = parent
                end,
                function()
                    nextObject.Parent = nil
                    if review.replace then
                        source.Parent = parent
                        for _, child in ipairs(children) do
                            child.Parent = source
                        end
                    end
                end
            )
        end)
        if not ok then
            -- If rollback itself failed, never destroy a user child.
            if not nextObject.Parent and (not review.replace or #nextObject:GetChildren() == 0) then
                nextObject:Destroy()
            end
            error(why)
        end
        return nextObject
    end
end
