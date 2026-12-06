"""Compare every file in the ISO's Joliet namespace with the source ZIP."""
import hashlib
import struct
import sys
import zipfile
from pathlib import Path


BLOCK = 2048


def le32(record, start):
    return struct.unpack_from("<I", record, start)[0]


def read_at(stream, start, length):
    stream.seek(start)
    data = stream.read(length)
    if len(data) != length:
        raise ValueError("Truncated ISO extent")
    return data


def joliet_files(stream):
    # Supplementary volume descriptor with a Joliet UCS-2 escape sequence.
    sector = 16
    while True:
        volume = read_at(stream, sector * BLOCK, BLOCK)
        sector += 1
        if volume[1:6] != b"CD001" or volume[0] == 255:
            raise ValueError("Missing Joliet volume descriptor")
        if volume[0] == 2 and volume[88:91] in (b"%/@", b"%/C", b"%/E"):
            break
    if struct.unpack_from("<H", volume, 128)[0] != BLOCK:
        raise ValueError("Unexpected logical block size")
    root = volume[156:190]
    pending = [("", le32(root, 2), le32(root, 10))]
    directories = set()
    files = {}
    while pending:
        prefix, extent, size = pending.pop()
        if extent in directories:
            raise ValueError("Duplicate directory extent")
        directories.add(extent)
        data = read_at(stream, extent * BLOCK, size)
        cursor = 0
        while cursor < size:
            length = data[cursor]
            if length == 0:
                cursor = (cursor // BLOCK + 1) * BLOCK
                continue
            rec = data[cursor:cursor + length]
            cursor += length
            raw = rec[33:33 + rec[32]]
            if raw in (b"\x00", b"\x01"):
                continue
            name = raw.decode("utf-16-be").removesuffix(";1")
            path = prefix + name
            location, count = le32(rec, 2), le32(rec, 10)
            if rec[25] & 2:
                pending.append((path + "/", location, count))
            else:
                if rec[25] & 128 or path in files:
                    raise ValueError(f"Unexpected multi-extent or duplicate file: {path}")
                files[path] = (location * BLOCK, count)
    return files


def check(archive, iso):
    with zipfile.ZipFile(archive) as source, iso.open("rb") as image:
        members = [item for item in source.infolist() if not item.is_dir()]
        names = {item.filename for item in members}
        directory = joliet_files(image)
        if len(names) != len(members):
            raise ValueError("Duplicate release ZIP entry")
        missing, extra = names - directory.keys(), directory.keys() - names
        if missing or extra:
            raise ValueError(f"Joliet filename mismatch: missing={sorted(missing)} extra={sorted(extra)}")
        if not {"Start-MineSim.cmd", "release/MineSim.html"} <= names:
            raise ValueError("Missing competition startup files")
        for member in members:
            pos, size = directory[member.filename]
            data = read_at(image, pos, size)
            if size != member.file_size or data != source.read(member):
                raise ValueError(f"File content differs: {member.filename}")
        # A root launcher must still locate the entry point on read-only media.
        start, size = directory["Start-MineSim.cmd"]
        if b"%~dp0release\\MineSim.html" not in read_at(image, start, size):
            raise ValueError("Launcher does not reference its neighboring offline HTML")
        image.seek(0)
        checksum = hashlib.file_digest(image, "sha256").hexdigest()
        print(f"Joliet verified: {len(members)} files, {sum(x.file_size for x in members)} payload bytes, ISO SHA-256 {checksum}")


if __name__ == "__main__":
    check(Path(sys.argv[1]), Path(sys.argv[2]))
