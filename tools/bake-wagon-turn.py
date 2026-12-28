"""Optional tyre and rim regeneration for the 3D drawing guides.

Requires NumPy and Pillow. Run before node tools/wagon-guide.mjs to preview
new tyres in node_modules/wagon-guide without replacing any published art.
"""
import json
from math import cos, radians, sin
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "public/assets"
SCRATCH = ROOT / "node_modules/wagon-guide"
RIG = json.loads(Path(__file__).with_name("wagon-guide.json").read_text())
STEP_DEGREES = RIG["stepDegrees"]

# The hub, forward radius and vertical radius of each photographed sidewall.
WHEEL_UV = [
    [((170,222),(-20,11),(0,-32)), ((311,153),(-15,8),(0,-27))],
    [((191,215),(17,10),(0,-29)), ((80,144),(12,7),(0,-24))],
]
DISC = 128
TYRE_CELL = RIG["tyre"]["cell"]
RADIUS = RIG["tyre"]["radius"]
HALF_WIDTH = RIG["tyre"]["halfWidth"]


def wheel_textures(sides):
    atlas = Image.new("RGBA", (DISC*8, DISC))
    size = DISC * 4
    y, x = (np.indices((size, size)) + .5) * (2/size) - 1
    r, angle = np.hypot(x,y), np.arctan2(y,x)
    # The hub, rolled lip and illumination stay put. Only the slots and lug
    # nuts rotate. Repeating each detail around the axle keeps their pitch
    # circles concentric even where the original painting was foreshortened.
    relief = np.interp(r, [0,.13,.17,.20,.22,.25,.30,.43,.53,.57,.60,.64,.67,.71,.79],
                          [.97,1.02,1.14,.83,.50,.74,.97,1.06,1.02,.82,1.27,1.19,.57,.64,.83])
    # The outer lip casts a narrow shadow on the bead. Pick out the dark
    # edge and the inner glint with the same ink weight as the wheel arches.
    relief *= np.interp(r, [.0,.11,.14,.16,.29,.315,.35,.60,.625,.65,.69,.76,.92],
                          [.77,.82,.59,1.08,.93,.69,1.04,.96,.93,.54,.67,.95,.77])
    light = .94 + .24*y - .095*x
    detail_shade = np.ones_like(r)
    detail_alpha = np.zeros_like(r)
    for count, orbit, width, height, tones in (
            (9, .76, .135, .103, (.17,.24,.54,1.27)),
            (5, .40, .081, .081, (1.43,1.10,.66,.38))):
        offset = (angle + np.pi/count) % (2*np.pi/count) - np.pi/count
        tangent = r*np.sin(offset)
        radial = r*np.cos(offset)-orbit
        shape = np.hypot(tangent/width, radial/height)
        inside = shape < 1
        detail_shade[inside] = np.interp(shape[inside], [0,.54,.80,1], tones)
        detail_alpha[inside] = np.clip((1-shape[inside])*12, 0, 1)
    for side, image in enumerate(sides):
        for axle, (hub, forward, up) in enumerate(WHEEL_UV[side]):
            a, b = np.array(forward)*2/size, np.array(up)*2/size
            offset = np.array(hub) - forward - up
            face = image.transform((size,size), Image.Transform.AFFINE,
                (a[0],b[0],offset[0],a[1],b[1],offset[1]), Image.Resampling.BICUBIC)
            paint = np.asarray(face.convert("RGB"), dtype=float)
            grain = paint - np.asarray(face.convert("RGB").filter(ImageFilter.GaussianBlur(size/32)))
            steel = np.percentile(paint[(r>.28) & (r<.64)], 65, axis=0)
            moving = Image.fromarray(np.uint8(np.clip(np.dstack(
                (steel*detail_shade[...,None], detail_alpha*255)), 0, 255)))
            plate = steel * (relief*light)[...,None] + np.clip(grain, -32, 32)*.65
            rubber = np.clip((r-.72)/.12, 0, 1)[...,None]
            tread = np.cos(36*angle + 12*r)
            paint *= (.88 + .10*tread - .32*(tread < -.92))[...,None]
            fixed = Image.fromarray(np.uint8(np.clip(plate*(1-rubber) + paint*rubber, 0, 255)))
            fixed.putalpha(Image.fromarray(np.uint8(255*np.clip((1-r)*25, 0, 1))))
            index = side*2 + axle
            atlas.paste(moving.resize((DISC,DISC), Image.Resampling.BOX), (index*DISC,0))
            atlas.paste(fixed.resize((DISC,DISC), Image.Resampling.LANCZOS), ((4+index)*DISC,0))
    atlas.save(SCRATCH / "car_wheel_faces.webp", lossless=True)


def bake_tyre(front):
    # Cast orthographic rays through a rounded cylinder. Its longitudinal and
    # vertical coordinates give a continuous rubber texture around both shoulders.
    slope = RIG["slope"]
    columns = RIG["tyre"]["columns"]
    count = round(90/STEP_DEGREES)+1
    atlas = Image.new("RGBA", (columns*TYRE_CELL, ((count+columns-1)//columns)*TYRE_CELL))
    yy, xx = (np.indices((TYRE_CELL*2, TYRE_CELL*2))+.5)/2-TYRE_CELL/2
    rubber = np.asarray(front.convert("RGB"))
    for frame in range(count):
        angle = radians(frame*STEP_DEGREES)
        c, s = cos(angle), sin(angle)
        nearest = np.full(xx.shape, -np.inf)
        for inset in range(5):
            width = HALF_WIDTH-inset
            radius = RADIUS-4+(16-(4-inset)**2)**.5
            # Screen x is constant along a ray. In wheel space its coordinates
            # are (x*c-depth*s, x*s+depth*c, y-slope*depth).
            k = c*c+slope**2
            b = xx*s*c-yy*slope
            discriminant = b*b-k*((xx*s)**2+yy**2-radius**2)
            root = np.sqrt(np.maximum(0, discriminant))
            lo, hi = (-b-root)/k, (-b+root)/k
            if s > 1e-6:
                lo = np.maximum(lo,(xx*c-width)/s)
                hi = np.minimum(hi,(xx*c+width)/s)
            valid = (discriminant>=0) & (lo<=hi) & ((s>1e-6) | (np.abs(xx*c)<=width))
            nearest = np.where(valid, np.maximum(nearest,hi), nearest)
        hit = np.isfinite(nearest)
        depth = np.where(hit,nearest,0)
        across = xx*c-depth*s
        along, down = xx*s+depth*c, yy-slope*depth
        u = np.clip(np.rint(130+across*.74).astype(int),121,139)
        v = 240 + (np.floor(8*np.arctan2(down,along)).astype(int) % 7)
        cel = np.dstack((rubber[v,u], hit.astype(np.uint8)*255))
        tile = Image.fromarray(cel).resize((TYRE_CELL,TYRE_CELL), Image.Resampling.LANCZOS)
        atlas.paste(tile, (frame%columns*TYRE_CELL,frame//columns*TYRE_CELL))
    atlas.save(SCRATCH / "car_tyre.webp", quality=94)


if __name__ == "__main__":
    SCRATCH.mkdir(parents=True, exist_ok=True)
    driver = Image.open(ASSETS / "sprites/car_driver.webp").resize((360,272))
    road = Image.open(ASSETS / "sprites/car_turn_road.webp").resize((768,512))
    wheel_textures([driver.convert("RGBA"), road.crop((384,256,768,512)).convert("RGBA")])
    bake_tyre(road.crop((384,0,768,256)))
