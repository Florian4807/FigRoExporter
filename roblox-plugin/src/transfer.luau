-- No network requests happen until the user opens pairing or explicitly
-- matches selected decals. Only a layout enters the review queue.
local function postLink(route, payload)
    local ok, result = pcall(function()
        return HttpService:RequestAsync({
            Url = CONNECT .. "/v2/link/" .. route,
            Method = "POST",
            Headers = { ["Content-Type"] = "application/json", ["X-FigRo-Protocol"] = "2" },
            Body = HttpService:JSONEncode(payload),
        })
    end)
    if not ok then
        return nil,
            if IS_LOCAL
                then "Start FigRo Connect on this computer and allow HTTP access for FigRo."
                else "Check your internet connection and allow HTTP access for FigRo."
    end
    if result.StatusCode == 410 then
        return nil, "Connection ended. Request a new code.", true
    end
    if result.StatusCode == 429 then
        return nil, "Too many requests. Wait a minute and try again."
    end
    if not result.Success then
        return nil, "FigRo Connect could not complete that request. Try again."
    end
    local decoded, message = pcall(HttpService.JSONDecode, HttpService, result.Body)
    if not decoded or type(message) ~= "table" then
        return nil, "Unexpected response. Check your FigRo Connect version."
    end
    return message
end

local function makeReceiver(showState, onLayout, canReceive)
    local generation, token, disposed = 0, nil, false
    local receiver = {}
    function receiver.stop()
        generation += 1
        local previous = token
        token = nil
        if previous then
            task.spawn(postLink, "close", { receiver = previous })
        end
        if not disposed then
            showState("idle")
        end
    end
    function receiver.dispose()
        disposed = true
        receiver.stop()
    end
    function receiver.start()
        if disposed then
            return
        end
        receiver.stop()
        local run = generation
        showState("starting")
        task.spawn(function()
            local initial, problem = postLink("start", { client = "studio" })
            if run ~= generation then
                if initial then
                    postLink("close", { receiver = initial.receiver })
                end
                return
            end
            if
                not initial
                or type(initial.receiver) ~= "string"
                or type(initial.code) ~= "string"
                or #initial.code ~= 10
            then
                showState("error", problem or "Could not create a code. Check FigRo Connect.")
                return
            end
            token = initial.receiver
            local expires = os.time() + math.min(300, tonumber(initial.expiresIn) or 300)
            local formatted = initial.code:sub(1, 5) .. "-" .. initial.code:sub(6)
            local paired, failures = false, 0
            showState("code", formatted)
            while not disposed and generation == run do
                task.wait(if failures > 0 then 5 else 2.5)
                if run ~= generation then
                    return
                end
                if not canReceive() then
                    continue
                end
                local reply, problemText, ended = postLink("receive", { receiver = token })
                if run ~= generation then
                    return
                end
                if not reply then
                    failures += 1
                    if ended or failures >= 3 then
                        receiver.stop()
                        showState(if ended then "idle" else "error", problemText)
                        return
                    end
                    showState("retry")
                else
                    if reply.paired == true then
                        if not paired or failures > 0 then
                            showState("paired")
                        end
                        paired = true
                        if reply.layout then
                            local receipt = reply.receipt
                            local update
                            if type(receipt) == "string" and #receipt == 43 then
                                local current = token
                                update = function(state)
                                    if run == generation and not disposed then
                                        -- Status is optional. Never block an edit or include place data.
                                        task.spawn(
                                            postLink,
                                            "report",
                                            { receiver = current, receipt = receipt, state = state }
                                        )
                                    end
                                end
                            end
                            onLayout(reply.layout, update)
                        end
                    elseif os.time() >= expires then
                        receiver.stop()
                        showState("error", "Code expired. Request a fresh one.")
                        return
                    elseif failures > 0 then
                        showState("code", formatted)
                    end
                    failures = 0
                end
            end
        end)
    end
    return receiver
end

local function decalKey(name)
    if type(name) ~= "string" then
        return
    end
    local clean = name:gsub("^Images/", "")
    local hash = clean:match("^(fr%x+)__") or clean:match("^(fr%x+)$")
    if hash and #hash == 26 then
        return hash:lower()
    end
    return clean:match("^(%d+)__")
end

local function artworkReference(raw)
    if type(raw) ~= "string" then
        return nil
    end
    local legacy = raw:match("^https?://www%.roblox%.com/asset/?%?id=(.+)$")
        or raw:match("^https?://roblox%.com/asset/?%?id=(.+)$")
        or raw:match("^https?://assetdelivery%.roblox%.com/v1/asset/?%?id=(.+)$")
    return imageId(legacy or raw)
end

local function readArtworkItem(item)
    if item:IsA("Decal") or item:IsA("Texture") then
        return artworkReference(item.Texture)
    end
    if item:IsA("ImageLabel") or item:IsA("ImageButton") then
        return artworkReference(item.Image)
    end
    return nil
end

local function artworkKey(item)
    local key = decalKey(item.Name)
    local old = item:GetAttribute("Id")
    local alternate = type(old) == "string" and (decalKey(old) or decalKey(old .. "__"))
    if key and alternate and key ~= alternate then
        return nil
    end
    return key or alternate or nil
end

local function matchSelected(wanted)
    local selected = Selection:Get()
    local candidates, seen, found = {}, {}, {}
    local function add(item)
        if
            (item:IsA("Decal") or item:IsA("Texture") or item:IsA("ImageLabel") or item:IsA("ImageButton"))
            and not seen[item]
        then
            assert(#candidates < 250, "Select at most 250 images at a time.")
            seen[item] = true
            table.insert(candidates, item)
        end
    end
    for _, item in ipairs(selected) do
        add(item)
        if item:IsA("Folder") or item:IsA("Model") or item:IsA("BasePart") then
            for _, descendant in ipairs(item:GetDescendants()) do
                add(descendant)
            end
        end
    end
    assert(#candidates > 0, "Select decals, textures, image controls or their folder in Explorer first.")
    local count = 0
    for _, item in ipairs(candidates) do
        local asset = readArtworkItem(item)
        if asset then
            local key = artworkKey(item)
            local image = tonumber(asset:match("^rbxassetid://(%d+)"))
            if not key and image and image <= 9007199254740991 then
                local ok, info = pcall(function()
                    return MarketplaceService:GetProductInfoAsync(image, Enum.InfoType.Asset)
                end)
                if ok and info then
                    key = decalKey(info.Name)
                end
            end
            if key and (not wanted or wanted[key]) then
                assert(
                    not found[key] or found[key] == asset,
                    "Two images have the same filename prefix. Select the correct one."
                )
                if not found[key] then
                    count += 1
                end
                found[key] = asset
            end
        end
    end
    if wanted then
        assert(count > 0, "No images match this layout. Keep the PNG filename prefixes or paste image IDs.")
        return count, found
    end
    assert(count > 0, "No FigRo matches. Keep the original filename prefixes when uploading PNGs.")
    for key, asset in pairs(found) do
        pool[key] = asset
    end
    return count
end
