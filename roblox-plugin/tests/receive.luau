-- Runs only with tests/transfer.mjs. The host supplies HTTP and Studio services;
-- pairing, polling, review planning and apply are from the shipped plugin.
local fs = require("@lune/fs")
local luau = require("@lune/luau")
local net = require("@lune/net")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")
local process = require("@lune/process")
local task = require("@lune/task")
local origin = assert(process.env.FIGRO_TEST_ORIGIN)
assert(origin:match("^http://127%.0%.0%.1:%d+$"))
local source = fs.readFile("roblox-plugin/FigRoImporter.lua")
local first = assert(source:find("local allowedClasses =", 1, true))
local stop = assert(source:find("local function decalKey", first, true))
local starter = roblox.Instance.new("StarterGui")
local history = { count = 0 }
function history:TryBeginRecording()
    return "test"
end
function history:FinishRecording(_, op)
    assert(op == roblox.Enum.FinishRecordingOperation.Commit)
    self.count += 1
end
local env = table.clone(roblox)
env.StarterGui = starter
env.ChangeHistoryService = history
env.pool = {}
env.MAX_NODES = 5000
env.IS_LOCAL = true
env.CONNECT = origin
env.task = {
    wait = function()
        task.wait(0.05)
    end,
    spawn = task.spawn,
}
env.HttpService = {
    JSONEncode = function(_, data)
        return serde.encode("json", data)
    end,
    JSONDecode = function(_, data)
        return serde.decode("json", data)
    end,
    RequestAsync = function(_, options)
        local response = net.request({
            url = options.Url,
            method = options.Method,
            headers = options.Headers,
            body = options.Body,
        })
        return { Success = response.ok, StatusCode = response.statusCode, Body = response.body }
    end,
}
local plan, apply, make = luau.load(
    "local positionMode\n" .. source:sub(first, stop - 1) .. "\nreturn planImport,applyImport,makeReceiver",
    { environment = env, injectGlobals = true }
)()
local count, finished, blocked, button, attached, failure = 0, false, false, nil, nil, nil
local art, localPosition, extra
local cards = {}
local receiver
receiver = make(function(state, text)
    if state == "code" then
        print("PAIR " .. text)
    end
    if state == "error" then
        failure = text
    end
end, function(layout, update)
    local ok, err = pcall(function()
        blocked = true
        assert(update, "Missing transfer status callback")
        update("review")
        local review = plan(layout)
        count += 1
        if count == 1 then
            assert(#starter:GetChildren() == 0)
            apply(review)
            local frame = starter["Item shop"]["Item shop"]
            button = frame["Speed tonic"].Buy
            assert(button.ClassName == "TextButton" and button.Price.Text == "400")
            button.Name = "LocalButton"
            attached = roblox.Instance.new("LocalScript")
            attached.Parent = button
            frame.Caption.Text = "Studio copy"
            update("applied")
            print("REVISION")
        elseif count == 2 then
            assert(button.Price.Text == "400" and review.edited > 0)
            apply(review)
            assert(#starter:GetChildren() == 1 and attached.Parent == button and button.Name == "LocalButton")
            assert(button.Price.Text == "325" and starter["Item shop"]["Item shop"].Caption.Text == "Studio copy")
            art = button.Icon
            assert(art.Image == "rbxassetid://101")
            localPosition = roblox.UDim2.fromOffset(5, 8)
            art.Position = localPosition
            print("ARTWORK")
        elseif count == 3 then
            assert(art.Image == "rbxassetid://101" and review.edited == 2)
            assert(review.scope and review.scope.count == 1 and #review.conflicts == 1 and review.added == 0)
            assert(review.conflicts[1].field == "Position" and review.conflicts[1].path:find("Icon", 1, true))
            assert(#layout.root.children == 1 and #layout.root.children[1].children == 1)
            local frame = starter["Item shop"]["Item shop"]
            local outside = frame.Caption:GetAttribute("FigRoBase")
            for _, note in ipairs(review.notes) do
                assert(note.reason ~= "Absent in Figma" and not note.path:find("Caption", 1, true))
            end
            apply(review)
            assert(frame.Caption.Text == "Studio copy" and frame.Caption:GetAttribute("FigRoBase") == outside)
            assert(button.Icon == art and art.Image == "rbxassetid://102" and art.Position == localPosition)
            assert(button.Price.Text == "300" and attached.Parent == button and button.Name == "LocalButton")
            print("INVENTORY")
        elseif count == 4 then
            apply(review)
            local inventory = starter.Inventory.Inventory
            for i = 0, 29 do
                cards[i] = inventory["Card" .. i]
                assert(cards[i].Icon.Image == "rbxassetid://" .. (103 + i % 2))
            end
            extra = roblox.Instance.new("Folder")
            extra.Parent = cards[1]
            print("REORDER")
        else
            local keptCard = false
            for _, note in ipairs(review.notes) do
                if note.reason == "Absent in Figma" and note.path == "Inventory / Card0" then
                    keptCard = true
                end
            end
            assert(review.added == 0 and keptCard)
            apply(review)
            local inventory = starter.Inventory.Inventory
            local cardCount = 0
            for _, child in ipairs(inventory:GetChildren()) do
                if child:IsA("Frame") then
                    cardCount += 1
                end
            end
            assert(#starter:GetChildren() == 2 and cardCount == 30)
            assert(extra.Parent == cards[1] and cards[0].Parent == inventory)
            assert(cards[0].Icon.Image == "rbxassetid://103")
            for i = 1, 29 do
                local card = cards[i]
                assert(inventory["Card" .. i] == card and card.LayoutOrder == 30 - i)
                local firstAsset = if count == 5 then 103 else 203
                assert(card.Icon.Image == "rbxassetid://" .. (firstAsset + i % 2))
            end
            if count == 5 then
                print("OWNER")
            end
        end
        assert(history.count == count and #plan(layout).changes == 0)
        if count == 6 then
            print("APPLIED")
            finished = true
        end
        blocked = false
    end)
    if not ok then
        failure = tostring(err)
    end
end, function()
    return not blocked and not finished
end)
receiver.start()
for _ = 1, 250 do
    task.wait(0.05)
    if finished or failure then
        break
    end
end
receiver.dispose()
assert(not failure, failure)
assert(finished and count == 6, "Missing revision after transfer " .. count)
