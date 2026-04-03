#!/usr/bin/env python3
"""Generate minimal PNG icons for Tauri until `npm run tauri icon <source.png>` is run."""
from __future__ import annotations

import struct
import zlib
from pathlib import Path


def _chunk(tag: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(tag + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)


def write_png_rgba(path: Path, width: int, height: int, rgba: tuple[int, int, int, int]) -> None:
    """Write a solid-color RGBA PNG (Gaffer-ish dark grey #3a3a3a)."""
    r, g, b, a = rgba
    pixel = bytes([r, g, b, a])
    row = b"\x00" + pixel * width
    raw = row * height
    compressed = zlib.compress(raw, 9)
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + _chunk(b"IHDR", ihdr)
        + _chunk(b"IDAT", compressed)
        + _chunk(b"IEND", b"")
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png)


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    icons = root / "src-tauri" / "icons"
    # Muted dark panel grey (tweak toward Gaffer reference in UI review)
    color = (0x3A, 0x3A, 0x3A, 0xFF)
    for name, size in (("32x32.png", 32), ("128x128.png", 128), ("128x128@2x.png", 256)):
        write_png_rgba(icons / name, size, size, color)
    print(f"Wrote PNGs under {icons}")


if __name__ == "__main__":
    main()
