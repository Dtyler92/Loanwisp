from pathlib import Path

from PIL import Image, ImageDraw

SCALE = 4
SIZE = 1024
OUT = Path(__file__).resolve().parents[1] / "assets" / "icon.png"


def scaled(value: int) -> int:
    return value * SCALE


image = Image.new("RGB", (scaled(SIZE), scaled(SIZE)), "#F7F4ED")
draw = ImageDraw.Draw(image)

primary = "#36543C"
secondary = "#6B8068"
payment = "#E5E9DE"

# Quiet payment-card field that keeps the mark readable at small sizes.
draw.rounded_rectangle(
    (scaled(122), scaled(122), scaled(902), scaled(902)),
    radius=scaled(184),
    fill=payment,
)

# A sturdy roof line establishes the homeowner context.
roof = [(scaled(226), scaled(494)), (scaled(512), scaled(248)), (scaled(798), scaled(494))]
draw.line(roof, fill=primary, width=scaled(78), joint="curve")
for x, y in roof:
    draw.ellipse(
        (
            x - scaled(39),
            y - scaled(39),
            x + scaled(39),
            y + scaled(39),
        ),
        fill=primary,
    )

# Three rounded comparison bars communicate financing options and confidence.
bars = [
    (scaled(306), scaled(594), scaled(414), scaled(766)),
    (scaled(458), scaled(516), scaled(566), scaled(766)),
    (scaled(610), scaled(426), scaled(718), scaled(766)),
]
for bounds in bars:
    draw.rounded_rectangle(bounds, radius=scaled(54), fill=secondary)

# Anchor the bars as one calm, balanced financial result.
draw.rounded_rectangle(
    (scaled(284), scaled(746), scaled(740), scaled(810)),
    radius=scaled(32),
    fill=primary,
)

image = image.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
image.save(OUT, format="PNG", optimize=True)
print(OUT)
