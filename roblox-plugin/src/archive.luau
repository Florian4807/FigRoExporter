-- Read only the uncompressed format emitted by the Figma plugin. Nothing is
-- extracted to disk, decompressed or executed. Larger packages can still use
-- the original JSON-only path after the designer extracts the archive.
local MAX_LAYOUT = 16 * 1024 * 1024
local MAX_PACKAGE = 64 * 1024 * 1024
local PREVIEW_SIDE = 40
local badPackage = "Choose the original FigRo ZIP or extract it and open its .figro.json file."

local function layoutCRC(bytes)
    local lookup = table.create(256)
    for i = 0, 255 do
        local n = i
        for _ = 1, 8 do
            n = bit32.bxor(bit32.rshift(n, 1), if bit32.band(n, 1) == 1 then 0xEDB88320 else 0)
        end
        lookup[i + 1] = n
    end
    local n = 0xFFFFFFFF
    for i = 1, #bytes do
        local idx = bit32.band(bit32.bxor(n, string.byte(bytes, i)), 255)
        n = bit32.bxor(bit32.rshift(n, 8), lookup[idx + 1])
    end
    return bit32.bnot(n)
end

local function previewField(extra)
    -- Unknown or absent optional fields do not block older packages.
    local pos = 1
    while pos + 3 <= #extra do
        local id, length, start = string.unpack("<I2I2", extra, pos)
        if start + length - 1 > #extra then
            return
        end
        if id == 0x5246 and length == 1 + PREVIEW_SIDE * PREVIEW_SIDE * 4 and extra:byte(start) == 1 then
            return extra:sub(start + 1, start + length - 1)
        end
        pos = start + length
    end
end

local function pngKey(bytes)
    local hash = game:GetService("EncodingService"):ComputeStringHash(bytes, Enum.HashAlgorithm.Sha256)
    local key = "fr"
    for i = 1, 12 do
        key ..= string.format("%02x", string.byte(hash, i))
    end
    return key
end

local function readPackage(raw)
    assert(#raw <= MAX_PACKAGE, "ZIP over 64 MB. Extract it and open the .figro.json file.")
    local last = #raw - 21
    assert(last > 1 and raw:sub(last, last + 3) == "PK\5\6", badPackage)
    local disks, onDisk, count, length, offset, comment = string.unpack("<I4I2I2I4I4I2", raw, last + 4)
    assert(disks == 0 and count == onDisk and count >= 1 and count <= MAX_NODES + 1, badPackage)
    assert(comment == 0 and offset + length == last - 1, badPackage)
    local cursor, directory = 1, offset + 1
    local json, images = nil, {}
    for i = 1, count do
        -- Walk the directory and its local records in lockstep. Never use
        -- offsets from the input to select unbounded slices.
        assert(cursor + 30 <= offset + 1 and directory + 46 <= last, badPackage)
        assert(
            raw:sub(cursor, cursor + 3) == "PK\3\4" and raw:sub(directory, directory + 3) == "PK\1\2",
            badPackage
        )
        local flags, method, _, crc, packed, size, n, x, start =
            string.unpack("<I2I2I4I4I4I4I2I2", raw, cursor + 6)
        local notes, disk = string.unpack("<I2I2", raw, directory + 32)
        local localOffset = string.unpack("<I4", raw, directory + 42)
        assert(localOffset == cursor - 1 and disk == 0 and notes == 0, badPackage)
        assert((flags == 0 or flags == 2048) and method == 0 and packed == size, badPackage)
        assert(n > 0 and n <= 512 and x <= 8192 and start + n + x + size <= offset + 1, badPackage)
        assert(directory + 46 + n + x <= last, badPackage)
        assert(raw:sub(cursor + 4, cursor + 29) == raw:sub(directory + 6, directory + 31), badPackage)
        assert(raw:sub(start, start + n + x - 1) == raw:sub(directory + 46, directory + 45 + n + x), badPackage)
        local name = raw:sub(start, start + n - 1)
        local data = start + n + x
        if name:match("^[^/\\%c]+%.figro%.json$") then
            assert(not json and size > 0 and size <= MAX_LAYOUT, badPackage)
            json = raw:sub(data, data + size - 1)
            assert(layoutCRC(json) == crc, "The layout in this ZIP is damaged. Export a new package.")
        else
            local key = name:match("^images/(fr%x+)__[^/\\%c]+%.png$")
            assert(key and #key == 26 and not images[key] and size >= 24, badPackage)
            assert(raw:sub(data, data + 7) == "\137PNG\r\n\26\n", badPackage)
            assert(
                pngKey(raw:sub(data, data + size - 1)) == key,
                "A PNG changed inside this ZIP. Export a new package."
            )
            images[key] = {
                file = name:sub(8),
                preview = if i <= 129 then previewField(raw:sub(start + n, data - 1)) else nil,
            }
        end
        cursor, directory = data + size, directory + 46 + n + x
    end
    assert(json and cursor == offset + 1 and directory == last, badPackage)
    return json, images
end

local function chooseLayout()
    local file = StudioService:PromptImportFileAsync({ "json", "zip" })
    if not file then
        return
    end
    local function read()
        local zip = file.Name:lower():match("%.zip$")
        if zip then
            assert(file.Size <= MAX_PACKAGE, "ZIP over 64 MB. Extract it and open the .figro.json file.")
            return readPackage(file:GetBinaryContents())
        end
        assert(file.Size <= MAX_LAYOUT, "This layout is over 16 MB. Export a smaller frame.")
        return file:GetBinaryContents()
    end
    local ok, input, images = pcall(read)
    file:Destroy()
    if not ok then
        error(input, 0)
    end
    return input, images
end
