"""
Builds the app's brand assets from the source logos in recursos/ (kept out of git).

    python tools/brand/build_assets.py

Outputs (committed): assets/brand/*.png (ivory, transparent, trimmed) and the app icon set in
assets/images/. Re-run whenever the source logos change.
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "recursos"
BRAND = ROOT / "assets" / "brand"
IMAGES = ROOT / "assets" / "images"

IVORY = (245, 243, 238)
BG = (11, 11, 11)


def load_mark(name: str, alpha_floor: int = 40) -> Image.Image:
    """Black-on-transparent logo → alpha mask, with the faint residual shadow removed, trimmed."""
    im = Image.open(SRC / name).convert("RGBA")
    a = im.getchannel("A").point(lambda v: 0 if v < alpha_floor else v)
    bbox = a.getbbox()
    return a.crop(bbox)


def tinted(mask: Image.Image, rgb=IVORY) -> Image.Image:
    out = Image.new("RGBA", mask.size, rgb + (0,))
    out.putalpha(mask)
    return out


def fit(mask: Image.Image, box: int) -> Image.Image:
    s = box / max(mask.size)
    return mask.resize((max(1, round(mask.width * s)), max(1, round(mask.height * s))), Image.LANCZOS)


def centered(canvas: int, mark: Image.Image, rgb, bg=None) -> Image.Image:
    out = Image.new("RGBA", (canvas, canvas), (bg + (255,)) if bg else (0, 0, 0, 0))
    layer = tinted(mark, rgb)
    out.alpha_composite(layer, ((canvas - layer.width) // 2, (canvas - layer.height) // 2))
    return out


def main() -> None:
    BRAND.mkdir(parents=True, exist_ok=True)
    wordmark = load_mark("Minimal NŌVA Geometric Logo.png")
    lockup = load_mark("Minimalist NŌVA Wavy Logo.png")
    wave = load_mark("Bold Black Wave Swoosh Logo.png")

    # In-app marks (ivory on transparent). @3x-ish widths; RN scales them down.
    tinted(fit(wordmark, 900)).save(BRAND / "wordmark.png")
    tinted(fit(lockup, 1200)).save(BRAND / "lockup.png")
    tinted(fit(wave, 600)).save(BRAND / "wave.png")
    # Light-theme variants (brand black).
    tinted(fit(wordmark, 900), BG).save(BRAND / "wordmark-dark.png")
    tinted(fit(lockup, 1200), BG).save(BRAND / "lockup-dark.png")
    tinted(fit(wave, 600), BG).save(BRAND / "wave-dark.png")

    # The band: product photo (trimmed, transparent) and its line icon (tab bar / small places).
    band = Image.open(SRC / "NŌVA Black Woven Smartband.png").convert("RGBA")
    band = band.crop(band.getchannel("A").point(lambda v: 0 if v < 8 else v).getbbox())
    s = 900 / band.height
    band.resize((round(band.width * s), 900), Image.LANCZOS).save(BRAND / "band.png", optimize=True)
    band_line = load_mark("NŌVA Smartband Line Icon.png", alpha_floor=60)
    tinted(fit(band_line, 240)).save(BRAND / "band-line.png")
    tinted(fit(band_line, 240), BG).save(BRAND / "band-line-dark.png")

    # App icon (iOS + fallback): ivory wave on brand black, ~58 % of the canvas.
    centered(1024, fit(wave, 600), IVORY, BG).convert("RGB").save(IMAGES / "icon.png")
    # Android adaptive: foreground inside the 66 % safe zone, solid background, monochrome for themed icons.
    centered(1024, fit(wave, 520), IVORY).save(IMAGES / "android-icon-foreground.png")
    Image.new("RGB", (1024, 1024), BG).save(IMAGES / "android-icon-background.png")
    centered(1024, fit(wave, 520), (255, 255, 255)).save(IMAGES / "android-icon-monochrome.png")
    # Android notification small icon: white silhouette on transparent, 96 px.
    centered(96, fit(wave, 80), (255, 255, 255)).save(IMAGES / "notification-icon.png")
    # Splash mark and favicon.
    centered(400, fit(wave, 360), IVORY).save(IMAGES / "splash-icon.png")
    # Light-theme splash: the same mark in brand black (shown on a white background).
    centered(400, fit(wave, 360), BG).save(IMAGES / "splash-icon-light.png")
    centered(48, fit(wave, 40), IVORY, BG).save(IMAGES / "favicon.png")
    print("ok", wordmark.size, lockup.size, wave.size)


if __name__ == "__main__":
    main()
