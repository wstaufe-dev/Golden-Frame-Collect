"""Puts the macro source into a workbook's VBA project without Excel.

    python3 tools/excel/vba_project.py update math/GoldenFrameCollect.xlsm tools/excel/ProtoTools.bas

Replaces the ProtoTools module source inside the workbook's xl/vbaProject.bin
and leaves every other part of the workbook unchanged. The project is saved
without compiled code (MS-OVBA "source only": no p-code in the module streams,
no SRP caches, a version-less _VBA_PROJECT stream), so Excel compiles the
modules from their source the next time it opens the workbook.

On Windows with Excel, `Install Excel Tools.bat` does the same job through
Excel itself; this tool is for machines without Excel (for example a cloud
session) so the .xlsm macros never fall behind tools/excel/ProtoTools.bas.
Python 3 standard library only.
"""
import io
import struct
import sys
import zipfile

# ---------------------------------------------------------------- MS-OVBA 2.4.1 compression


def decompress(buf: bytes) -> bytes:
    if not buf or buf[0] != 1:
        raise ValueError("not a compressed VBA container")
    out = bytearray()
    p = 1
    while p < len(buf):
        header = buf[p] | (buf[p + 1] << 8)
        size = (header & 0x0FFF) + 3
        end = min(p + size, len(buf))
        p += 2
        start = len(out)
        if not header & 0x8000:  # raw chunk
            out += buf[p:p + 4096]
            p += 4096
            continue
        while p < end:
            flags = buf[p]
            p += 1
            for bit in range(8):
                if p >= end:
                    break
                if not flags & (1 << bit):
                    out.append(buf[p])
                    p += 1
                    continue
                token = buf[p] | (buf[p + 1] << 8)
                p += 2
                bits = max((len(out) - start - 1).bit_length(), 4)
                length = (token & (0xFFFF >> bits)) + 3
                offset = (token >> (16 - bits)) + 1
                for _ in range(length):
                    out.append(out[-offset])
    return bytes(out)


def compress(data: bytes) -> bytes:
    out = bytearray([1])
    for start in range(0, len(data), 4096):
        end = min(start + 4096, len(data))
        chunk = bytearray()
        seen = {}  # 3-byte prefix -> positions in this chunk
        i = start

        def remember(upto):
            nonlocal_pos = remember.pos
            while nonlocal_pos < upto:
                if nonlocal_pos + 3 <= end:
                    seen.setdefault(data[nonlocal_pos:nonlocal_pos + 3], []).append(nonlocal_pos)
                nonlocal_pos += 1
            remember.pos = nonlocal_pos

        remember.pos = start
        while i < end:
            flag_at = len(chunk)
            chunk.append(0)
            flags = 0
            for bit in range(8):
                if i >= end:
                    break
                bits = max((i - start - 1).bit_length(), 4)
                max_len = (0xFFFF >> bits) + 3
                best, best_off = 0, 0
                for j in reversed(seen.get(data[i:i + 3], ())):
                    n = 0
                    while n < max_len and i + n < end and data[j + n] == data[i + n]:
                        n += 1
                    if n > best:
                        best, best_off = n, i - j
                        if n == max_len:
                            break
                if best >= 3:
                    token = ((best_off - 1) << (16 - bits)) | (best - 3)
                    chunk += struct.pack("<H", token)
                    flags |= 1 << bit
                    i += best
                else:
                    chunk.append(data[i])
                    i += 1
                remember(i)
            chunk[flag_at] = flags
        if len(chunk) > 4096 and end - start == 4096:
            out += b"\xff\x3f" + data[start:end]  # raw chunk: compression didn't help
        else:
            out += struct.pack("<H", (len(chunk) - 1) | 0x3000 | 0x8000) + chunk
    return bytes(out)


# ---------------------------------------------------------------- MS-CFB (compound file) reading and writing

FREE, END, FATSECT, NOSTREAM = 0xFFFFFFFF, 0xFFFFFFFE, 0xFFFFFFFD, 0xFFFFFFFF


def read_cfb(blob: bytes) -> dict:
    """All streams as {"VBA/dir": bytes, ...}."""
    if blob[:8] != bytes.fromhex("D0CF11E0A1B11AE1"):
        raise ValueError("not a compound file")
    ssz = 1 << struct.unpack_from("<H", blob, 30)[0]
    msz = 1 << struct.unpack_from("<H", blob, 32)[0]
    n_fat, first_dir = struct.unpack_from("<II", blob, 44)[0], struct.unpack_from("<I", blob, 48)[0]
    cutoff, first_mini, _n_mini, first_difat, n_difat = struct.unpack_from("<IIIII", blob, 56)
    sector = lambda s: blob[512 + s * ssz: 512 + (s + 1) * ssz]
    difat = list(struct.unpack_from("<109I", blob, 76))
    s = first_difat
    for _ in range(n_difat):
        words = struct.unpack("<%dI" % (ssz // 4), sector(s))
        difat += words[:-1]
        s = words[-1]
    fat = []
    for s in difat[:n_fat]:
        fat += struct.unpack("<%dI" % (ssz // 4), sector(s))

    def chain(s, table):
        while s not in (END, FREE):
            yield s
            s = table[s]

    def big(s):
        return b"".join(sector(x) for x in chain(s, fat))

    dirs = big(first_dir)
    entries = []
    for k in range(len(dirs) // 128):
        e = dirs[k * 128:(k + 1) * 128]
        nlen = struct.unpack_from("<H", e, 64)[0]
        kind = e[66]
        left, right, child = struct.unpack_from("<III", e, 68)
        start, size = struct.unpack_from("<IQ", e, 116)
        entries.append((e[:max(nlen - 2, 0)].decode("utf-16-le"), kind, left, right, child, start, size))
    root = entries[0]
    ministream = big(root[5])[:root[6]]
    minifat = []
    if first_mini not in (END, FREE):
        raw = big(first_mini)
        minifat = list(struct.unpack("<%dI" % (len(raw) // 4), raw))
    streams = {}

    def walk(idx, prefix):
        if idx == NOSTREAM:
            return
        name, kind, left, right, child, start, size = entries[idx]
        walk(left, prefix)
        walk(right, prefix)
        if kind == 1:
            walk(child, prefix + name + "/")
        elif kind == 2:
            if size < cutoff:
                data = b"".join(ministream[x * msz:(x + 1) * msz] for x in chain(start, minifat))
            else:
                data = big(start)
            streams[prefix + name] = data[:size]

    walk(root[4], "")
    return streams


def write_cfb(streams: dict) -> bytes:
    """A version 3 compound file holding `streams` ({"VBA/dir": bytes, ...})."""
    SECT, MINI, CUTOFF = 512, 64, 4096

    class Node:
        def __init__(self, name, kind, data=b""):
            self.name, self.kind, self.data = name, kind, data
            self.children, self.id = {}, 0
            self.left = self.right = self.child = NOSTREAM
            self.start, self.size = END, 0

    key = lambda n: (len(n.name), n.name.upper())
    root = Node("Root Entry", 5)
    for path, data in streams.items():
        parts, node = path.split("/"), root
        for s in parts[:-1]:
            node = node.children.setdefault(s, Node(s, 1))
        node.children[parts[-1]] = Node(parts[-1], 2, bytes(data))
    order = []

    def number(n):
        n.id = len(order)
        order.append(n)
        for c in sorted(n.children.values(), key=key):
            number(c)

    number(root)

    def tree(nodes):  # balanced search tree of siblings
        if not nodes:
            return NOSTREAM
        m = len(nodes) // 2
        nodes[m].left, nodes[m].right = tree(nodes[:m]), tree(nodes[m + 1:])
        return nodes[m].id

    for n in order:
        if n.children:
            n.child = tree(sorted(n.children.values(), key=key))

    sectors, fat = [], []

    def place(data):
        if not data:
            return END
        count = -(-len(data) // SECT)
        first = len(sectors)
        data = data + b"\0" * (count * SECT - len(data))
        sectors.extend(data[i * SECT:(i + 1) * SECT] for i in range(count))
        fat.extend([first + i + 1 for i in range(count - 1)] + [END])
        return first

    mini, minifat = bytearray(), []
    for n in order:
        if n.kind != 2:
            continue
        n.size = len(n.data)
        if n.size >= CUTOFF:
            n.start = place(n.data)
        elif n.size:
            count = -(-n.size // MINI)
            n.start = len(mini) // MINI
            mini += n.data + b"\0" * (count * MINI - n.size)
            minifat += [n.start + i + 1 for i in range(count - 1)] + [END]
    root.start, root.size = (place(bytes(mini)), len(mini)) if mini else (END, 0)
    first_minifat, n_minifat = END, 0
    if minifat:
        minifat += [FREE] * ((-len(minifat)) % (SECT // 4))
        first_minifat = place(struct.pack("<%dI" % len(minifat), *minifat))
        n_minifat = len(minifat) * 4 // SECT

    n_dir = -(-len(order) // 4)
    first_dir = len(sectors)
    sectors.extend([b""] * n_dir)
    fat.extend([first_dir + i + 1 for i in range(n_dir - 1)] + [END])
    n_fat = 1
    while len(sectors) + n_fat > n_fat * (SECT // 4):
        n_fat += 1
    if n_fat > 109:
        raise ValueError("too large")
    first_fat = len(sectors)
    fat += [FATSECT] * n_fat
    fat += [FREE] * (n_fat * (SECT // 4) - len(fat))
    fat_bytes = struct.pack("<%dI" % len(fat), *fat)
    sectors.extend(fat_bytes[i * SECT:(i + 1) * SECT] for i in range(n_fat))

    def entry(n):
        name = n.name.encode("utf-16-le")
        return (name + b"\0" * (64 - len(name)) + struct.pack("<HBB", len(name) + 2, n.kind, 1)
                + struct.pack("<III", n.left, n.right, n.child) + b"\0" * 36 + struct.pack("<IQ", n.start, n.size))

    unused = b"\0" * 66 + b"\0\0" + struct.pack("<III", NOSTREAM, NOSTREAM, NOSTREAM) + b"\0" * 36 + struct.pack("<IQ", 0, 0)
    dirs = b"".join(entry(n) for n in order) + unused * (n_dir * 4 - len(order))
    for i in range(n_dir):
        sectors[first_dir + i] = dirs[i * SECT:(i + 1) * SECT]

    header = (bytes.fromhex("D0CF11E0A1B11AE1") + b"\0" * 16 + struct.pack("<HHHHH", 0x3E, 3, 0xFFFE, 9, 6) + b"\0" * 6
              + struct.pack("<IIII", 0, n_fat, first_dir, 0) + struct.pack("<IIIII", CUTOFF, first_minifat, n_minifat, END, 0)
              + struct.pack("<109I", *([first_fat + i for i in range(n_fat)] + [FREE] * (109 - n_fat))))
    return header + b"".join(sectors)


# ---------------------------------------------------------------- VBA project


def dir_records(d: bytes):
    i = 0
    while i < len(d):
        rid, size = struct.unpack_from("<HI", d, i)
        if rid == 0x0009:  # PROJECTVERSION: its Size field says 4, but 6 bytes follow
            size = 6
        yield rid, i + 6, size
        i += 6 + size


def modules(streams: dict):
    """[(name, source bytes)] and the dir stream with every module offset set to 0."""
    d = bytearray(decompress(streams["VBA/dir"]))
    found, name = [], None
    for rid, pos, size in dir_records(bytes(d)):
        if rid == 0x001A:  # MODULESTREAMNAME
            name = bytes(d[pos:pos + size]).decode("latin-1")
        elif rid == 0x0031:  # MODULEOFFSET
            offset = struct.unpack_from("<I", d, pos)[0]
            found.append((name, decompress(streams["VBA/" + name][offset:])))
            struct.pack_into("<I", d, pos, 0)
    return found, bytes(d)


def rebuild(vba_bin: bytes, replace: dict) -> bytes:
    """A source-only VBA project: the same modules, with `replace` ({name: source}) applied."""
    streams = read_cfb(vba_bin)
    mods, d = modules(streams)
    names = [m for m, _ in mods]
    for m in replace:
        if m not in names:
            raise ValueError("the VBA project has no module %s (it has %s)" % (m, ", ".join(names)))
    out = {"PROJECT": streams["PROJECT"], "PROJECTwm": streams["PROJECTwm"],
           "VBA/_VBA_PROJECT": b"\xcc\x61\xff\xff\x00\x00\x00", "VBA/dir": compress(d)}
    for m, src in mods:
        out["VBA/" + m] = compress(replace.get(m, src))
    blob = write_cfb(out)
    # Check: read it back and compare every module.
    back, _ = modules(read_cfb(blob))
    for (m, src), (m2, src2) in zip(mods, back):
        if m != m2 or src2 != replace.get(m, src):
            raise RuntimeError("check failed for module " + m)
    return blob


def bas_source(path: str) -> bytes:
    text = open(path, "rb").read()
    try:
        text.decode("ascii")
    except UnicodeDecodeError:
        raise SystemExit(path + " must be plain ASCII (the project's code page is Windows-1252)")
    return text.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")


def update(xlsm: str, bas: str, module: str = "ProtoTools"):
    with zipfile.ZipFile(xlsm) as z:
        items = [(i, z.read(i.filename)) for i in z.infolist()]
    names = [i.filename for i, _ in items]
    if "xl/vbaProject.bin" not in names:
        raise SystemExit(xlsm + " has no VBA project: create it with Install Excel Tools.bat first")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for info, data in items:
            if info.filename == "xl/vbaProject.bin":
                data = rebuild(data, {module: bas_source(bas)})
            z.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED)
    open(xlsm, "wb").write(buf.getvalue())
    print("Updated the %s macros in %s from %s" % (module, xlsm, bas))


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[1] == "update":
        update(sys.argv[2], sys.argv[3])
    else:
        raise SystemExit(__doc__)
