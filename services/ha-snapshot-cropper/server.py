#!/usr/bin/env python3
"""Lightweight HTTP service that crops Home Assistant doorbell snapshots around a Gemini bounding box."""

from __future__ import annotations

import io
import logging
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from PIL import Image, ImageOps

HOST = os.environ.get("CROPPER_HOST", "0.0.0.0")
PORT = int(os.environ.get("CROPPER_PORT", "8765"))
HA_BASE_URL = os.environ.get("HA_BASE_URL", "http://homeassistant.local:8123").rstrip("/")

ALLOWED_FRAMES = {
    "1": "/local/front_door_1.jpg",
    "2": "/local/front_door_2.jpg",
}

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    stream=sys.stdout,
)
logger = logging.getLogger("ha-snapshot-cropper")


def _parse_float(params: dict[str, list[str]], key: str, default: float | None = None) -> float | None:
    raw = params.get(key, [None])[0]
    if raw is None or raw == "":
        return default
    try:
        return float(raw)
    except ValueError:
        return default


def _clamp_box(x1: float, y1: float, x2: float, y2: float, width: int, height: int) -> tuple[int, int, int, int]:
    """Clamp a crop window to image bounds while preserving its width and height."""
    cw = min(x2 - x1, float(width))
    ch = min(y2 - y1, float(height))

    if x1 < 0:
        x1 = 0.0
        x2 = cw
    elif x2 > width:
        x2 = float(width)
        x1 = width - cw

    if y1 < 0:
        y1 = 0.0
        y2 = ch
    elif y2 > height:
        y2 = float(height)
        y1 = height - ch

    ix1 = max(0, min(width - 1, int(round(x1))))
    iy1 = max(0, min(height - 1, int(round(y1))))
    ix2 = max(ix1 + 1, min(width, int(round(x2))))
    iy2 = max(iy1 + 1, min(height, int(round(y2))))
    return ix1, iy1, ix2, iy2


def compute_square_crop(
    img: Image.Image,
    ymin: float | None,
    xmin: float | None,
    ymax: float | None,
    xmax: float | None,
    pad: float = 0.45,
    output_size: int = 800,
) -> Image.Image:
    width, height = img.size
    min_dim = min(width, height)

    valid_box = (
        ymin is not None
        and xmin is not None
        and ymax is not None
        and xmax is not None
        and 0 <= ymin < ymax <= 1000
        and 0 <= xmin < xmax <= 1000
        and (ymax - ymin) >= 15
        and (xmax - xmin) >= 15
    )

    if not valid_box:
        # Center-square fallback (slightly biased toward the middle of the porch)
        side = min_dim
        cx = width / 2.0
        cy = height / 2.0
    else:
        px1 = (xmin / 1000.0) * width
        py1 = (ymin / 1000.0) * height
        px2 = (xmax / 1000.0) * width
        py2 = (ymax / 1000.0) * height

        bw = px2 - px1
        bh = py2 - py1
        cx = (px1 + px2) / 2.0
        cy = (py1 + py2) / 2.0

        # If Gemini returned a tall full-body box, bias slightly upward toward face/upper torso
        if bh > bw * 1.45:
            cy = py1 + bh * 0.42

        side = max(bw, bh) * (1.0 + max(0.0, min(2.0, pad)))
        # Keep crop crisp (never zoom into a tiny blurry patch) and within image height
        min_side = min_dim * 0.28
        side = max(min_side, min(float(min_dim), side))

    half = side / 2.0
    crop_rect = _clamp_box(cx - half, cy - half, cx + half, cy + half, width, height)
    cropped = img.crop(crop_rect)
    return cropped.resize((output_size, output_size), Image.Resampling.LANCZOS)


def compute_pip_image(
    img: Image.Image,
    ymin: float | None,
    xmin: float | None,
    ymax: float | None,
    xmax: float | None,
    pad: float = 0.45,
) -> Image.Image:
    """Full porch frame resized to 1280px wide with a zoomed square inset in the bottom-right corner."""
    base = img.copy()
    base.thumbnail((1280, 960), Image.Resampling.LANCZOS)
    inset_size = int(base.height * 0.44)
    inset = compute_square_crop(img, ymin, xmin, ymax, xmax, pad=pad, output_size=inset_size)
    bordered = ImageOps.expand(inset, border=6, fill="white")
    margin = 16
    pos = (base.width - bordered.width - margin, base.height - bordered.height - margin)
    base.paste(bordered, pos)
    return base


def fetch_snapshot(frame: str) -> Image.Image:
    rel_path = ALLOWED_FRAMES.get(frame, ALLOWED_FRAMES["1"])
    url = f"{HA_BASE_URL}{rel_path}"
    req = urllib.request.Request(url, headers={"Cache-Control": "no-cache"})
    with urllib.request.urlopen(req, timeout=5) as resp:
        data = resp.read()
    img = Image.open(io.BytesIO(data))
    img.load()
    if img.mode != "RGB":
        img = img.convert("RGB")
    return img


class CropHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args: object) -> None:
        logger.info("%s - %s", self.address_string(), fmt % args)

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)

        if parsed.path == "/health":
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(b"ok\n")
            return

        if parsed.path != "/crop":
            self.send_response(404)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(b"not found\n")
            return

        params = urllib.parse.parse_qs(parsed.query)
        frame = params.get("frame", ["1"])[0]
        mode = params.get("mode", ["square"])[0].lower()
        ymin = _parse_float(params, "ymin")
        xmin = _parse_float(params, "xmin")
        ymax = _parse_float(params, "ymax")
        xmax = _parse_float(params, "xmax")
        pad = _parse_float(params, "pad", 0.45) or 0.45
        size = int(_parse_float(params, "size", 800) or 800)
        size = max(256, min(1200, size))

        try:
            img = fetch_snapshot(frame)
            if mode == "pip":
                out = compute_pip_image(img, ymin, xmin, ymax, xmax, pad=pad)
            else:
                out = compute_square_crop(img, ymin, xmin, ymax, xmax, pad=pad, output_size=size)

            buf = io.BytesIO()
            out.save(buf, format="JPEG", quality=88, optimize=True, progressive=True)
            payload = buf.getvalue()

            self.send_response(200)
            self.send_header("Content-Type", "image/jpeg")
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(payload)
        except urllib.error.URLError as exc:
            logger.error("Failed to fetch snapshot frame=%s: %s", frame, exc)
            self.send_response(502)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(f"upstream error: {exc}\n".encode())
        except Exception as exc:
            logger.exception("Failed to crop snapshot: %s", exc)
            self.send_response(500)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(f"crop error: {exc}\n".encode())


def main() -> None:
    server = ThreadingHTTPServer((HOST, PORT), CropHandler)
    logger.info("ha-snapshot-cropper listening on http://%s:%d (HA=%s)", HOST, PORT, HA_BASE_URL)
    server.serve_forever()


if __name__ == "__main__":
    main()
