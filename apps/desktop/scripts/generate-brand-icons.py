"""Rasterize OpenBot purple cloud brand mark to PNG/ICO (no native cairo)."""
from __future__ import annotations

import math
import struct
import zlib
from pathlib import Path

# BLOB_PATHS.cloud from packages/ui (100×100 viewBox)
CLOUD = (
    "M38 22c10-12 28-14 40-4 8 6 12 16 11 26 12 4 19 16 16 28-3 14-16 22-32 22"
    "H32c-16 0-28-10-28-24 0-10 6-19 16-23 0-10 8-20 18-25z"
)
PURPLE = (0x7C, 0x3A, 0xED, 255)
INK = (0xF5, 0xF5, 0xF5, 255)
BG = (0x0A, 0x0A, 0x0A, 255)


def tokenize(d: str) -> list[str | float]:
    out: list[str | float] = []
    i = 0
    while i < len(d):
        c = d[i]
        if c in "MmCcLlHhVvZz":
            out.append(c)
            i += 1
            continue
        if c in " ,\t\n\r":
            i += 1
            continue
        j = i
        if d[j] in "+-":
            j += 1
        while j < len(d) and (d[j].isdigit() or d[j] == "."):
            j += 1
        out.append(float(d[i:j]))
        i = j
    return out


def cubic(p0, p1, p2, p3, steps=24):
    pts = []
    for s in range(steps + 1):
        t = s / steps
        u = 1 - t
        x = u**3 * p0[0] + 3 * u**2 * t * p1[0] + 3 * u * t**2 * p2[0] + t**3 * p3[0]
        y = u**3 * p0[1] + 3 * u**2 * t * p1[1] + 3 * u * t**2 * p2[1] + t**3 * p3[1]
        pts.append((x, y))
    return pts


def path_points(d: str) -> list[tuple[float, float]]:
    toks = tokenize(d)
    pts: list[tuple[float, float]] = []
    i = 0
    cx = cy = 0.0
    start = (0.0, 0.0)
    while i < len(toks):
        cmd = toks[i]
        i += 1
        if cmd == "M":
            cx, cy = float(toks[i]), float(toks[i + 1])
            i += 2
            start = (cx, cy)
            pts.append((cx, cy))
        elif cmd == "c":
            while i < len(toks) and not isinstance(toks[i], str):
                c1 = (cx + float(toks[i]), cy + float(toks[i + 1]))
                c2 = (cx + float(toks[i + 2]), cy + float(toks[i + 3]))
                end = (cx + float(toks[i + 4]), cy + float(toks[i + 5]))
                i += 6
                seg = cubic((cx, cy), c1, c2, end)
                pts.extend(seg[1:])
                cx, cy = end
        elif cmd == "H":
            cx = float(toks[i])
            i += 1
            pts.append((cx, cy))
        elif cmd in ("z", "Z"):
            pts.append(start)
            cx, cy = start
        else:
            raise ValueError(f"unsupported cmd {cmd}")
    return pts


def fill_poly(w: int, h: int, poly: list[tuple[float, float]], color, bg=None):
    """Even-odd scanline fill into RGBA bytes."""
    buf = bytearray(w * h * 4)
    if bg:
        for i in range(0, len(buf), 4):
            buf[i : i + 4] = bytes(bg)
    else:
        # transparent
        pass

    # edges
    edges = []
    n = len(poly)
    for i in range(n - 1):
        x0, y0 = poly[i]
        x1, y1 = poly[i + 1]
        if y0 == y1:
            continue
        if y0 > y1:
            x0, y0, x1, y1 = x1, y1, x0, y0
        edges.append((y0, y1, x0, (x1 - x0) / (y1 - y0)))

    for y in range(h):
        ymid = y + 0.5
        xs = []
        for y0, y1, x0, inv in edges:
            if y0 <= ymid < y1:
                xs.append(x0 + (ymid - y0) * inv)
        xs.sort()
        for a, b in zip(xs[0::2], xs[1::2]):
            x_start = max(0, int(math.floor(a)))
            x_end = min(w - 1, int(math.ceil(b)))
            for x in range(x_start, x_end + 1):
                o = (y * w + x) * 4
                buf[o : o + 4] = bytes(color)
    return buf


def rounded_rect_mask(w, h, x, y, rw, rh, r):
    """Fill rounded rect into existing buffer helper — return set of pixels."""
    pixels = []
    for py in range(int(y), int(y + rh) + 1):
        for px in range(int(x), int(x + rw) + 1):
            # distance to nearest inner corner
            cx = min(max(px + 0.5, x + r), x + rw - r)
            cy = min(max(py + 0.5, y + r), y + rh - r)
            dx = (px + 0.5) - cx
            dy = (py + 0.5) - cy
            if dx * dx + dy * dy <= r * r + 0.25:
                if 0 <= px < w and 0 <= py < h:
                    pixels.append((px, py))
    return pixels


def render_icon(size: int, with_bg: bool = True) -> bytes:
    """Render size×size RGBA PNG bytes."""
    # Map 100×100 blob into padded square (match electron icon padding)
    pad = size * 0.11
    scale = (size - 2 * pad) / 100.0
    pts = path_points(CLOUD)
    scaled = [(pad + x * scale, pad + y * scale) for x, y in pts]
    bg = BG if with_bg else None
    buf = fill_poly(size, size, scaled, PURPLE, bg)

    # dash eyes: rects at (31,43) 14×6 rx=3 and (55,43)
    for ex in (31.0, 55.0):
        x = pad + ex * scale
        y = pad + 43.0 * scale
        rw = 14.0 * scale
        rh = 6.0 * scale
        r = 3.0 * scale
        for px, py in rounded_rect_mask(size, size, x, y, rw, rh, r):
            o = (py * size + px) * 4
            buf[o : o + 4] = bytes(INK)

    return png_rgba(size, size, buf)


def png_rgba(w: int, h: int, rgba: bytearray) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = bytearray()
    stride = w * 4
    for y in range(h):
        raw.append(0)
        raw.extend(rgba[y * stride : (y + 1) * stride])
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )


def ico_from_pngs(pngs: list[tuple[int, bytes]]) -> bytes:
    """ICO with embedded PNGs (Vista+)."""
    count = len(pngs)
    header = struct.pack("<HHH", 0, 1, count)
    offset = 6 + 16 * count
    entries = b""
    data = b""
    for size, png in pngs:
        w = 0 if size >= 256 else size
        h = 0 if size >= 256 else size
        entries += struct.pack("<BBBBHHII", w, h, 0, 0, 1, 32, len(png), offset)
        offset += len(png)
        data += png
    return header + entries + data


def main() -> None:
    root = Path(__file__).resolve().parents[1]  # apps/desktop
    build = root / "build"
    build.mkdir(exist_ok=True)
    web_public = root.parent / "web" / "public"
    web_app = root.parent / "web" / "src" / "app"
    web_public.mkdir(parents=True, exist_ok=True)

    # Master + sizes
    sizes = [16, 32, 48, 256, 512]
    for s in sizes:
        png = render_icon(s, with_bg=True)
        (build / f"icon-{s}.png").write_bytes(png)
        print(f"wrote icon-{s}.png ({len(png)} bytes)")

    master = render_icon(512, with_bg=True)
    (build / "icon.png").write_bytes(master)
    print("wrote icon.png (512)")

    # Transparent mark for splash/web
    mark512 = render_icon(512, with_bg=False)
    (build / "blob-mark.png").write_bytes(mark512)
    print("wrote blob-mark.png")

    # Windows ICO (multi-size)
    ico_pngs = [(s, render_icon(s, with_bg=True)) for s in (16, 32, 48, 256)]
    (build / "icon.ico").write_bytes(ico_from_pngs(ico_pngs))
    print("wrote icon.ico")

    # Linux icon theme sizes (electron-builder reads icons/ or icon.png)
    icons_dir = build / "icons"
    icons_dir.mkdir(exist_ok=True)
    for s in (16, 32, 48, 128, 256, 512):
        (icons_dir / f"{s}x{s}.png").write_bytes(render_icon(s, with_bg=True))
    print("wrote build/icons/*.png")

    # Web favicon (transparent mark, 32)
    fav = render_icon(32, with_bg=False)
    (web_public / "favicon.png").write_bytes(fav)
    (web_public / "icon-192.png").write_bytes(render_icon(192, with_bg=True))
    (web_public / "icon-512.png").write_bytes(render_icon(512, with_bg=True))
    # Next.js app dir favicon.ico
    web_app.mkdir(parents=True, exist_ok=True)
    (web_app / "favicon.ico").write_bytes(
        ico_from_pngs([(16, render_icon(16, with_bg=False)), (32, render_icon(32, with_bg=False))])
    )
    print("wrote web favicons")

    # Note for mac: icns needs iconutil; ship PNG list for mac agent
    (build / "ICNS-README.txt").write_text(
        "On macOS, electron-builder converts build/icon.png to .icns automatically.\n"
        "Optional manual iconset from build/icons/{16,32,48,128,256,512}x*.png via iconutil.\n"
        "Source of truth: icon.svg, icon.png, icon.ico in this folder.\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
