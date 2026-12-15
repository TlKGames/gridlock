"""Rapid-transit car (the L): a stainless body with a rounded roof, a window band between two pairs
of doors each side, end windows, a livery stripe, roof equipment, and two bogies with their wheels
and gear underneath. Symmetric end to end (it runs both ways). dims: the game's length/width/height."""
import kit
import materials as M
import parts


def build(vid, st, dims, col):
    L, W, H = dims["length"], dims["width"], dims["height"]
    floor = st.get("floor", 1.05)
    hw = W / 2
    # Loft just the roof. Its flat underside closes the car above the windows.
    end, top = L / 2, H - 0.5
    sec = [(-hw, top), (-hw + 0.22, H - 0.15), (-0.7, H), (0.7, H), (hw - 0.22, H - 0.15), (hw, top)]
    rings = [[(x, y, z) for y, z in sec] for x in (-end, end)]
    v, f = kit.loft(rings, cap0=True, cap1=True, closed=True)
    out = [kit.recalc(kit.mesh("roof", v, f, col, M.get("stainless"), smooth=True, sharp=35))]

    def box(name, x0, x1, y0, y1, z0, z1, mat, layer=None):
        obj = kit.box(name, x0, x1, y0, y1, z0, z1, col, M.get(mat))
        if layer:
            obj["anim"] = layer
        out.append(obj)

    deck = floor + 0.08
    box("floor", -end, end, -hw, hw, floor, deck, "cabin_dark")
    # Keep the tread in the cabin layer, out of the exterior's snow shader.
    box("tread", -end + 0.07, end - 0.07, -hw + 0.07, hw - 0.07, deck, deck + 0.02, "cabin_cloth", "cabin")
    box("ceiling", -end, end, -hw + 0.08, hw - 0.08, top - 0.04, top, "headliner")

    # Build each wall in its own horizontal coordinate. One outward-facing pane per
    # opening: cabinGlass draws the same surface from both sides while riding.
    def wall(side, sign, spans, sill):
        depth = hw if side else end
        outer = sign * depth
        lo, hi = sorted((outer, sign * (depth - 0.08)))

        def panel(a, b, low, high, mat):
            bounds = (a, b, lo, hi) if side else (lo, hi, a, b)
            box("wall", *bounds, low, high, mat)

        for a, b, kind in spans:
            if kind == "post":
                panel(a, b, deck, top, "stainless")
                continue
            door = kind == "door"
            trim = "grille" if door else "stainless"
            low = sill + (0.1 if door else 0)
            high = H - 0.75
            panel(a, b, deck, low, trim)
            panel(a, b, high, top, trim)
            border = 0.07 if door else 0.03
            panel(a, a + border, low, high, "trim")
            panel(b - border, b, low, high, "trim")
            u = sign * (depth - 0.04)
            verts = [(t, u, z) if side else (u, t, z) for t, z in
                     [(a + border, low), (b - border, low), (b - border, high), (a + border, high)]]
            if sign == (1 if side else -1):
                verts.reverse()
            out.append(kit.mesh("pane", verts, [(0, 1, 2, 3)], col, M.get("glass")))

    door = L * 0.28
    inner, outer = door - 0.7, door + 0.7
    spans = [(-end + 0.08, -end + 0.6, "post"), (-end + 0.6, -outer - 0.15, "window")]
    for d in (-door, door):
        spans.extend([(d - 0.85, d - 0.7, "post"), (d - 0.7, d, "door"),
                      (d, d + 0.7, "door"), (d + 0.7, d + 0.85, "post")])
    edges = [-inner + 0.15, -1.1, 1.1, inner - 0.15]
    spans.extend((a, b, "window") for a, b in zip(edges, edges[1:]))
    spans.extend([(outer + 0.15, end - 0.6, "window"), (end - 0.6, end - 0.08, "post")])
    for sd in (1, -1):
        wall(True, sd, spans, floor + 1)
        wall(False, sd, [(-hw, -hw + 0.35, "post"), (-hw + 0.35, -0.4, "window"),
                         (-0.4, 0.4, "door"), (0.4, hw - 0.35, "window"), (hw - 0.35, hw, "post")], floor + 1.15)

        y0, y1 = sorted((sd * (hw - 0.11), sd * (hw - 0.08)))
        box("ledge", -inner, inner, y0, y1, floor + 0.93, floor + 1, "trim", "interior")
        for d in (-door, door):
            box("door_seam", d - 0.02, d + 0.02, y0, y1, deck, top - 0.04, "cabin_metal", "interior")
            y = sd * (hw - 0.19)
            box("threshold", d - 0.7, d + 0.7, y - 0.05, y + 0.05, deck + 0.02, deck + 0.03, "yellow", "interior")

        # Four pairs of window seats match passengerEye in seatLayout.ts.
        y = sd * (hw - 0.42) * 0.9
        for row in range(4):
            x = (1.5 - row) * 1.1
            box("base", x - 0.12, x + 0.29, y - 0.2, y + 0.2, deck, deck + 0.34, "cabin_metal", "cabin")
            box("seat", x - 0.16, x + 0.42, y - 0.32, y + 0.32, deck + 0.34, deck + 0.46, "cabin_transit", "cabin")
            box("back", x - 0.26, x - 0.16, y - 0.32, y + 0.32, deck + 0.34, deck + 1.06, "cabin_transit", "cabin")
            box("grip", x - 0.27, x - 0.15, y - 0.27, y + 0.27, deck + 1.06, deck + 1.10, "cabin_metal", "interior")

        y = sd * 0.61
        box("light", -end + 0.3, end - 0.3, y - 0.1, y + 0.1, top - 0.07, top - 0.04, "white", "interior")
        box("rail", -inner, inner, y - 0.022, y + 0.022, top - 0.28, top - 0.24, "yellow", "cabin")
        for x in (-inner + 0.03, inner - 0.03):
            box("pole", x - 0.022, x + 0.022, y - 0.022, y + 0.022, deck, top - 0.07, "yellow", "cabin")
        y0, y1 = sorted((sd * hw, sd * (hw + 0.02)))
        # The livery stripe below the windows, and the sill.
        out.append(kit.box("stripe", -L / 2, L / 2, y0, y1 + 0.004, floor + 0.55, floor + 0.78, col, M.get("navy")))
        out.append(kit.box("sill", -L / 2, L / 2, y0, y1, floor - 0.05, floor + 0.12, col, M.get("trim")))
    for e in (1, -1):
        x0, x1 = sorted((e * (L / 2 + 0.005), e * (L / 2 + 0.02)))
        for sd in (1, -1):
            out.append(kit.box("head", x0, x1 + 0.01, sd * (hw - 0.55) - 0.15, sd * (hw - 0.55) + 0.15, floor + 0.35, floor + 0.55, col, M.get("head")))
        out.append(kit.box("coupler", e * L / 2 - (0.3 if e < 0 else 0), e * L / 2 + (0.3 if e > 0 else 0), -0.15, 0.15, floor - 0.45, floor - 0.2, col, M.get("underbody")))
        out.append(kit.box("anticlimber", x0 - e * 0.02, x1 + e * 0.06, -hw + 0.2, hw - 0.2, floor - 0.15, floor + 0.05, col, M.get("steel")))
    # Roof: air conditioning pods along the middle.
    for x in (-L * 0.3, 0.0, L * 0.3):
        out.append(kit.box("ac", x - 1.1, x + 1.1, -0.7, 0.7, H - 0.02, H + 0.3, col, M.get("steel"), bev=0.06))
    # Underneath: two bogies (frame, four wheels), and the equipment boxes between them.
    r = 0.42
    for bx in (-L / 2 + 2.6, L / 2 - 2.6):
        out.append(kit.box("bogie", bx - 1.4, bx + 1.4, -hw + 0.55, hw - 0.55, r - 0.15, r + 0.25, col, M.get("underbody")))
        for wx in (bx - 1.05, bx + 1.05):
            for sd in (1, -1):
                out += parts.wheel("wheel", wx, sd * 0.72, r, 0.14, col, rim="rim_dark", spokes=0, side=sd)
    out.append(kit.box("frame", -L / 2 + 0.2, L / 2 - 0.2, -hw + 0.3, hw - 0.3, floor - 0.3, floor, col, M.get("underbody")))
    for x in (-L * 0.15, L * 0.15):
        out.append(kit.box("gear", x - 1.2, x + 1.2, -hw + 0.6, hw - 0.6, floor - 0.75, floor - 0.3, col, M.get("trim")))
    return out
