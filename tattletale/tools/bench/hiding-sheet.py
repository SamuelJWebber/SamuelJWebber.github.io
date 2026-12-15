"""Pictures for labelling faces by eye, by the rules in HIDING-SPEC.md (second face measurement, 2026-12-15).

Needs Python 3 and Pillow. The photos and everything written here stay outside the repository.

  python hiding-sheet.py proposals <photos dir> <boxes.jsonl> <out dir> [--min 0.05] [--min-h 14]
      groups the face boxes of a wide-open run of hiding-measure.mjs (overlapping boxes become one numbered
      proposal) and draws, for each photo, a contact sheet of numbered crops (<photo>-sheet-1.jpg, ...) and writes
      the numbered proposals (<photo>-proposals.json)
  python hiding-sheet.py tiles <photos dir> <out dir> [--scale 1.6] [--side 640] [--proposals <dir>]
      each photo cut into overlapping tiles, enlarged, with a pixel grid every 20 px (labelled every 100 px, in the
      photo's own pixels) and, with --proposals, the numbered proposals drawn on them (<photo>-tile-r<i>c<j>.jpg)
  python hiding-sheet.py labels <photos dir> <proposals dir> <decisions.json> <out labels.jsonl>
      turns the decisions made by eye into the label file: one JSON line per photo,
      {"file", "W", "H", "faces": [{"x1", "y1", "x2", "y2", "marks": [...]}]}. decisions.json:
      {"f01.jpg": {"accept": [1, 4, {"n": 7, "marks": ["profile"], "box": [x1, y1, x2, y2]}],
                   "add": [{"box": [x1, y1, x2, y2], "marks": ["dark"]}]}, ...}
      "box" replaces a proposal's box when it was off; every photo in the folder gets a line, with no faces when
      it has no entry.
"""
import json
import math
import os
import sys

from PIL import Image, ImageDraw, ImageFont

MARKS = {"profile", "partly-hidden", "behind-glass", "dark"}


def font(size):
    for name in ("arial.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()


def photos(folder):
    return sorted(f for f in os.listdir(folder) if f.lower().endswith((".jpg", ".jpeg", ".png")))


def stem(f):
    return os.path.splitext(f)[0]


def iou(a, b):
    w = min(a["x2"], b["x2"]) - max(a["x1"], b["x1"])
    h = min(a["y2"], b["y2"]) - max(a["y1"], b["y1"])
    if w <= 0 or h <= 0:
        return 0.0
    ar = lambda r: (r["x2"] - r["x1"]) * (r["y2"] - r["y1"])
    return w * h / (ar(a) + ar(b) - w * h)


def group(boxes, min_score, min_h):
    """Highest score first; a box joins the first group whose lead box it overlaps by IoU > 0.3, or when either holds
    the other's centre."""
    groups = []
    for b in sorted((b for b in boxes if b["s"] >= min_score), key=lambda b: -b["s"]):
        cx, cy = (b["x1"] + b["x2"]) / 2, (b["y1"] + b["y2"]) / 2
        for g in groups:
            r = g["lead"]
            rx, ry = (r["x1"] + r["x2"]) / 2, (r["y1"] + r["y2"]) / 2
            if iou(b, r) > 0.3 or (r["x1"] <= cx <= r["x2"] and r["y1"] <= cy <= r["y2"]) or (b["x1"] <= rx <= b["x2"] and b["y1"] <= ry <= b["y2"]):
                g["members"] += 1
                g["passes"].add(b.get("p", "base"))
                break
        else:
            groups.append({"lead": b, "members": 1, "passes": {b.get("p", "base")}})
    out = []
    for g in groups:
        r = g["lead"]
        if r["y2"] - r["y1"] >= min_h:
            out.append(g)
    out.sort(key=lambda g: (g["lead"]["y1"] // 200, g["lead"]["x1"]))
    return [{"n": i + 1, "x1": g["lead"]["x1"], "y1": g["lead"]["y1"], "x2": g["lead"]["x2"], "y2": g["lead"]["y2"],
             "s": g["lead"]["s"], "members": g["members"], "passes": sorted(g["passes"])} for i, g in enumerate(out)]


def cmd_proposals(a):
    src, boxes_file, out = a[0], a[1], a[2]
    min_score = float(opt(a, "--min", 0.05))
    min_h = float(opt(a, "--min-h", 14))
    os.makedirs(out, exist_ok=True)
    rows = {}
    with open(boxes_file, encoding="utf-8") as fh:
        for line in fh:
            if line.strip():
                r = json.loads(line)
                rows[r["file"]] = r
    f_small, f_big = font(13), font(16)
    cell, cols, per = 180, 6, 36
    for f in photos(src):
        r = rows.get(f)
        if not r:
            print(f"{f}: no boxes in {boxes_file}")
            continue
        im = Image.open(os.path.join(src, f)).convert("RGB")
        if im.size != (r["W"], r["H"]):
            sys.exit(f"{f}: the boxes were made at {r['W']}x{r['H']}, the photo is {im.size[0]}x{im.size[1]}")
        props = group(r["faces"], min_score, min_h)
        with open(os.path.join(out, stem(f) + "-proposals.json"), "w", encoding="utf-8") as fh:
            json.dump({"file": f, "W": r["W"], "H": r["H"], "proposals": props}, fh)
        for k in range(max(1, math.ceil(len(props) / per))):
            part = props[k * per:(k + 1) * per]
            rows_n = max(1, math.ceil(len(part) / cols))
            sheet = Image.new("RGB", (cols * cell, rows_n * (cell + 22) + 24), (40, 40, 40))
            d = ImageDraw.Draw(sheet)
            d.text((6, 4), f"{f}: {len(props)} proposals (floor {min_score}, at least {min_h:g} px high), sheet {k + 1}", fill=(255, 255, 255), font=f_small)
            for i, p in enumerate(part):
                w, h = p["x2"] - p["x1"], p["y2"] - p["y1"]
                pad = max(w, h) * 0.9
                box = (int(max(0, p["x1"] - pad)), int(max(0, p["y1"] - pad)), int(min(r["W"], p["x2"] + pad)), int(min(r["H"], p["y2"] + pad)))
                crop = im.crop(box)
                k2 = min((cell - 8) / crop.width, (cell - 8) / crop.height)
                crop = crop.resize((max(1, int(crop.width * k2)), max(1, int(crop.height * k2))), Image.LANCZOS)
                cd = ImageDraw.Draw(crop)
                cd.rectangle(((p["x1"] - box[0]) * k2, (p["y1"] - box[1]) * k2, (p["x2"] - box[0]) * k2, (p["y2"] - box[1]) * k2), outline=(255, 40, 40), width=2)
                x0, y0 = (i % cols) * cell, 24 + (i // cols) * (cell + 22)
                sheet.paste(crop, (x0 + 4, y0 + 4))
                d.text((x0 + 4, y0 + cell), f"#{p['n']} s{p['s']:.2f} h{h:.0f}", fill=(255, 255, 0), font=f_big)
            sheet.save(os.path.join(out, f"{stem(f)}-sheet-{k + 1}.jpg"), quality=88)
        print(f"{f}: {len(props)} proposals")


def cmd_tiles(a):
    src, out = a[0], a[1]
    scale = float(opt(a, "--scale", 1.6))
    side = int(opt(a, "--side", 640))
    pdir = opt(a, "--proposals", None)
    os.makedirs(out, exist_ok=True)
    f_lab, f_num = font(14), font(18)
    for f in photos(src):
        im = Image.open(os.path.join(src, f)).convert("RGB")
        W, H = im.size
        props = []
        if pdir and os.path.exists(os.path.join(pdir, stem(f) + "-proposals.json")):
            with open(os.path.join(pdir, stem(f) + "-proposals.json"), encoding="utf-8") as fh:
                props = json.load(fh)["proposals"]
        nx, ny = max(1, math.ceil(W / side)), max(1, math.ceil(H / side))
        tw, th = math.ceil(W / nx) + 40, math.ceil(H / ny) + 40
        for j in range(ny):
            for i in range(nx):
                x0 = min(max(0, i * (W // nx) - 20), max(0, W - tw))
                y0 = min(max(0, j * (H // ny) - 20), max(0, H - th))
                x1, y1 = min(W, x0 + tw), min(H, y0 + th)
                t = im.crop((x0, y0, x1, y1)).resize((int((x1 - x0) * scale), int((y1 - y0) * scale)), Image.LANCZOS)
                d = ImageDraw.Draw(t, "RGBA")
                for gx in range((x0 // 20 + 1) * 20, x1, 20):
                    strong = gx % 100 == 0
                    d.line(((gx - x0) * scale, 0, (gx - x0) * scale, t.height), fill=(255, 255, 255, 110 if strong else 45), width=1)
                    if strong:
                        d.text(((gx - x0) * scale + 2, 2), str(gx), fill=(255, 255, 0, 255), font=f_lab)
                for gy in range((y0 // 20 + 1) * 20, y1, 20):
                    strong = gy % 100 == 0
                    d.line((0, (gy - y0) * scale, t.width, (gy - y0) * scale), fill=(255, 255, 255, 110 if strong else 45), width=1)
                    if strong:
                        d.text((2, (gy - y0) * scale + 2), str(gy), fill=(255, 255, 0, 255), font=f_lab)
                for p in props:
                    if p["x2"] < x0 or p["x1"] > x1 or p["y2"] < y0 or p["y1"] > y1:
                        continue
                    d.rectangle(((p["x1"] - x0) * scale, (p["y1"] - y0) * scale, (p["x2"] - x0) * scale, (p["y2"] - y0) * scale), outline=(0, 230, 255, 255), width=2)
                    d.text(((p["x1"] - x0) * scale, (p["y2"] - y0) * scale + 1), str(p["n"]), fill=(0, 230, 255, 255), font=f_num)
                t.save(os.path.join(out, f"{stem(f)}-tile-r{j + 1}c{i + 1}.jpg"), quality=85)
        print(f"{f}: {nx * ny} tiles")


def cmd_labels(a):
    src, pdir, dec_file, out = a[0], a[1], a[2], a[3]
    with open(dec_file, encoding="utf-8") as fh:
        dec = json.load(fh)
    unknown = set(dec) - set(photos(src))
    if unknown:
        sys.exit(f"decisions for photos not in the folder: {sorted(unknown)}")
    n = 0
    with open(out, "w", encoding="utf-8", newline="\n") as fh:
        for f in photos(src):
            W, H = Image.open(os.path.join(src, f)).size
            d = dec.get(f, {})
            props = {}
            pf = os.path.join(pdir, stem(f) + "-proposals.json")
            if os.path.exists(pf):
                with open(pf, encoding="utf-8") as ph:
                    props = {p["n"]: p for p in json.load(ph)["proposals"]}
            faces = []
            for acc in d.get("accept", []):
                acc = acc if isinstance(acc, dict) else {"n": acc}
                p = props.get(acc["n"])
                if p is None:
                    sys.exit(f"{f}: no proposal #{acc['n']}")
                b = acc.get("box") or [p["x1"], p["y1"], p["x2"], p["y2"]]
                faces.append(face(b, acc.get("marks", []), f))
            for add in d.get("add", []):
                faces.append(face(add["box"], add.get("marks", []), f))
            n += len(faces)
            fh.write(json.dumps({"file": f, "W": W, "H": H, "faces": faces}) + "\n")
    print(f"{n} faces labelled on {len(photos(src))} photos -> {out}")


def face(b, marks, f):
    bad = set(marks) - MARKS
    if bad:
        sys.exit(f"{f}: unknown marks {sorted(bad)} (use {sorted(MARKS)})")
    x1, y1, x2, y2 = [round(float(v)) for v in b]
    if x2 <= x1 or y2 <= y1:
        sys.exit(f"{f}: empty box {b}")
    return {"x1": x1, "y1": y1, "x2": x2, "y2": y2, "marks": sorted(marks)}


def opt(a, k, d):
    return a[a.index(k) + 1] if k in a else d


if __name__ == "__main__":
    cmds = {"proposals": cmd_proposals, "tiles": cmd_tiles, "labels": cmd_labels}
    if len(sys.argv) < 2 or sys.argv[1] not in cmds:
        sys.exit(__doc__)
    cmds[sys.argv[1]](sys.argv[2:])
