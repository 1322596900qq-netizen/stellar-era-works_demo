import os
import sys
import json
import struct
import heapq
import time
import copy
import argparse
from concurrent.futures import ProcessPoolExecutor
import numpy as np


def read_glb(path):
    with open(path, 'rb') as f:
        data = f.read()
    magic, version, length = struct.unpack_from('<4sII', data, 0)
    assert magic == b'glTF'
    jlen, jtype = struct.unpack_from('<II', data, 12)
    gltf = json.loads(data[20:20 + jlen].decode('utf-8'))
    blen, btype = struct.unpack_from('<II', data, 20 + jlen)
    bin_buf = data[28 + jlen:28 + jlen + blen]
    return gltf, bin_buf


def read_accessor(gltf, bin_buf, idx):
    acc = gltf['accessors'][idx]
    bv = gltf['bufferViews'][acc['bufferView']]
    off = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    ctype = {
        5120: np.int8, 5121: np.uint8, 5122: np.int16,
        5123: np.uint16, 5125: np.uint32, 5126: np.float32
    }[acc['componentType']]
    comps = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[acc['type']]
    arr = np.frombuffer(bin_buf, dtype=ctype, count=acc['count'] * comps, offset=off).copy()
    return arr.reshape(acc['count'], comps) if comps > 1 else arr


def compute_smooth_or_crease_normals(verts, faces, crease_deg=48.0):
    """Build clean flat/creased normals by splitting vertices where adjacent face normals exceed crease_deg."""
    faces = faces.reshape(-1, 3)
    if len(faces) == 0:
        return np.zeros((0, 3), dtype=np.float32), np.zeros((0, 3), dtype=np.float32), np.zeros((0, 3), dtype=np.uint32)
    v0 = verts[faces[:, 0]]
    v1 = verts[faces[:, 1]]
    v2 = verts[faces[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    lens = np.linalg.norm(fn, axis=1, keepdims=True)
    valid = (lens[:, 0] > 1e-10)
    faces = faces[valid]
    fn = fn[valid] / lens[valid]
    if len(faces) == 0:
        return np.zeros((0, 3), dtype=np.float32), np.zeros((0, 3), dtype=np.float32), np.zeros((0, 3), dtype=np.uint32)

    v_norm = np.zeros_like(verts, dtype=np.float64)
    for k in range(3):
        np.add.at(v_norm, faces[:, k], fn)
    vl = np.linalg.norm(v_norm, axis=1, keepdims=True)
    vl[vl < 1e-10] = 1.0
    v_norm /= vl

    cos_th = np.cos(np.deg2rad(crease_deg))
    out_pos = verts[faces].reshape(-1, 3).astype(np.float32)
    out_nrm = np.empty_like(out_pos, dtype=np.float32)
    for k in range(3):
        vn = v_norm[faces[:, k]]
        dots = np.sum(vn * fn, axis=1)
        use_smooth = dots >= cos_th
        chosen = np.where(use_smooth[:, None], vn, fn)
        out_nrm[k::3] = chosen.astype(np.float32)
    out_idx = np.arange(len(out_pos), dtype=np.uint32).reshape(-1, 3)
    return out_pos, out_nrm, out_idx


def compute_obb(pos):
    """
    Compute Oriented Bounding Box (OBB) via PCA of unique vertices.
    Returns (center, axes_3x3, min_local, max_local, extents_sorted_asc)
    where columns of axes_3x3 are orthonormal axes sorted from thinnest (col 0) to longest (col 2).
    """
    pts = np.unique(np.round(pos.astype(np.float64), 4), axis=0)
    if len(pts) < 4:
        mn = pos.min(axis=0).astype(np.float64)
        mx = pos.max(axis=0).astype(np.float64)
        sz = mx - mn
        order = np.argsort(sz)
        axes = np.eye(3, dtype=np.float64)[:, order]
        if np.linalg.det(axes) < 0:
            axes[:, 2] *= -1.0
        center = 0.5 * (mn + mx)
        loc = (pos.astype(np.float64) - center) @ axes
        lmn, lmx = loc.min(axis=0), loc.max(axis=0)
        return center, axes, lmn, lmx, lmx - lmn

    center = pts.mean(axis=0)
    rel = pts - center
    cov = (rel.T @ rel) / max(1, len(pts))
    _, eigvecs = np.linalg.eigh(cov)
    axes = eigvecs.copy()
    for c in range(3):
        ax = axes[:, c]
        best_i = int(np.argmax(np.abs(ax)))
        if abs(ax[best_i]) > 0.996:
            ax[:] = 0.0
            ax[best_i] = 1.0 if eigvecs[best_i, c] >= 0 else -1.0
    q, _ = np.linalg.qr(axes)
    loc = (pos.astype(np.float64) - center) @ q
    lmn = loc.min(axis=0)
    lmx = loc.max(axis=0)
    ext = lmx - lmn
    order = np.argsort(ext)
    axes = q[:, order]
    if np.linalg.det(axes) < 0:
        axes[:, 2] *= -1.0
    loc = (pos.astype(np.float64) - center) @ axes
    lmn = loc.min(axis=0)
    lmx = loc.max(axis=0)
    ext = lmx - lmn
    return center, axes, lmn, lmx, ext


def qem_simplify(pos, idx, target_faces, flip_cos=0.15):
    """
    Entity-preserving Garland-Heckbert QEM edge collapse with vertex welding,
    boundary preservation, and strict normal-flip rejection (no spike artifacts).
    """
    faces = idx.reshape(-1, 3).astype(np.int64)
    if len(faces) <= target_faces:
        return compute_smooth_or_crease_normals(pos.astype(np.float64), faces)

    rounded = np.round(pos.astype(np.float64), 4)
    _, uniq_idx, inv_idx = np.unique(rounded, axis=0, return_index=True, return_inverse=True)
    verts = pos[uniq_idx].astype(np.float64).copy()
    faces = inv_idx[faces]

    valid = (faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 2] != faces[:, 0])
    faces = faces[valid]
    n_verts = len(verts)
    n_faces = len(faces)
    if n_faces <= target_faces:
        return compute_smooth_or_crease_normals(verts, faces)

    Q = np.zeros((n_verts, 4, 4), dtype=np.float64)
    v_faces = [set() for _ in range(n_verts)]
    edge_face_count = {}

    v0 = verts[faces[:, 0]]
    v1 = verts[faces[:, 1]]
    v2 = verts[faces[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    fl = np.linalg.norm(fn, axis=1)
    face_alive = fl > 1e-12
    fn_unit = np.zeros_like(fn)
    fn_unit[face_alive] = fn[face_alive] / fl[face_alive, None]

    for fi in range(n_faces):
        if not face_alive[fi]:
            continue
        a, b, c = int(faces[fi, 0]), int(faces[fi, 1]), int(faces[fi, 2])
        n = fn_unit[fi]
        d = -np.dot(n, verts[a])
        p = np.array([n[0], n[1], n[2], d], dtype=np.float64)
        kp = np.outer(p, p)
        Q[a] += kp
        Q[b] += kp
        Q[c] += kp
        v_faces[a].add(fi)
        v_faces[b].add(fi)
        v_faces[c].add(fi)
        for u, v in ((a, b), (b, c), (c, a)):
            e = (u, v) if u < v else (v, u)
            edge_face_count[e] = edge_face_count.get(e, 0) + 1

    bbox_diag = float(np.linalg.norm(verts.max(axis=0) - verts.min(axis=0)))
    b_weight = max(1.0, bbox_diag * 0.5)
    for (u, v), cnt in edge_face_count.items():
        if cnt == 1:
            shared = v_faces[u] & v_faces[v]
            if shared:
                fi = next(iter(shared))
                ed = verts[v] - verts[u]
                bn = np.cross(ed, fn_unit[fi])
                bnl = np.linalg.norm(bn)
                if bnl > 1e-10:
                    bn /= bnl
                    bd = -np.dot(bn, verts[u])
                    bp = np.array([bn[0], bn[1], bn[2], bd], dtype=np.float64)
                    kb = np.outer(bp, bp) * b_weight
                    Q[u] += kb
                    Q[v] += kb

    v_alive = np.ones(n_verts, dtype=bool)
    v_version = np.zeros(n_verts, dtype=np.int32)
    neighbors = [set() for _ in range(n_verts)]
    for u, v in edge_face_count.keys():
        neighbors[u].add(v)
        neighbors[v].add(u)

    def eval_edge(u, v):
        qsum = Q[u] + Q[v]
        cands = [verts[u], verts[v], 0.5 * (verts[u] + verts[v])]
        A = qsum[:3, :3]
        if abs(np.linalg.det(A)) > 1e-8:
            try:
                opt = np.linalg.solve(A, -qsum[:3, 3])
                seg_len = np.linalg.norm(verts[v] - verts[u])
                if np.linalg.norm(opt - cands[2]) <= max(seg_len * 1.15, 0.04):
                    cands.append(opt)
            except np.linalg.LinAlgError:
                pass
        best_cost = 1e30
        best_pos = cands[2]
        for pt in cands:
            vh = np.array([pt[0], pt[1], pt[2], 1.0])
            cost = float(vh @ qsum @ vh)
            if cost < best_cost:
                best_cost = cost
                best_pos = pt
        return max(0.0, best_cost), best_pos

    def run_pass(min_dot):
        nonlocal alive_face_count
        heap = []
        for u in range(n_verts):
            if not v_alive[u]:
                continue
            for v in neighbors[u]:
                if u < v and v_alive[v]:
                    cost, bp = eval_edge(u, v)
                    heapq.heappush(heap, (cost, u, v, int(v_version[u]), int(v_version[v]), bp))

        while alive_face_count > target_faces and heap:
            cost, u, v, ver_u, ver_v, new_pos = heapq.heappop(heap)
            if not (v_alive[u] and v_alive[v]):
                continue
            if v_version[u] != ver_u or v_version[v] != ver_v:
                continue
            if v not in neighbors[u]:
                continue

            shared = v_faces[u] & v_faces[v]
            affected = (v_faces[u] | v_faces[v]) - shared
            flip = False
            for fi in affected:
                if not face_alive[fi]:
                    continue
                f = faces[fi]
                p0 = new_pos if (f[0] == u or f[0] == v) else verts[f[0]]
                p1 = new_pos if (f[1] == u or f[1] == v) else verts[f[1]]
                p2 = new_pos if (f[2] == u or f[2] == v) else verts[f[2]]
                nn = np.cross(p1 - p0, p2 - p0)
                nnl = np.linalg.norm(nn)
                if nnl < 1e-12:
                    continue
                if np.dot(nn / nnl, fn_unit[fi]) < min_dot:
                    flip = True
                    break
            if flip:
                continue

            verts[u] = new_pos
            Q[u] = Q[u] + Q[v]
            v_alive[v] = False
            v_version[u] += 1

            for fi in list(shared):
                if face_alive[fi]:
                    face_alive[fi] = False
                    alive_face_count -= 1
                    for k in range(3):
                        vk = int(faces[fi, k])
                        v_faces[vk].discard(fi)

            for fi in list(v_faces[v]):
                if not face_alive[fi]:
                    continue
                for k in range(3):
                    if faces[fi, k] == v:
                        faces[fi, k] = u
                a, b, c = int(faces[fi, 0]), int(faces[fi, 1]), int(faces[fi, 2])
                if a == b or b == c or c == a:
                    face_alive[fi] = False
                    alive_face_count -= 1
                    v_faces[a].discard(fi)
                    v_faces[b].discard(fi)
                    v_faces[c].discard(fi)
                else:
                    v_faces[u].add(fi)
                    nn = np.cross(verts[b] - verts[a], verts[c] - verts[a])
                    nnl = np.linalg.norm(nn)
                    if nnl > 1e-12:
                        fn_unit[fi] = nn / nnl
            v_faces[v].clear()

            neighbors[u].discard(v)
            for nb in list(neighbors[v]):
                neighbors[nb].discard(v)
                if nb != u and v_alive[nb]:
                    neighbors[nb].add(u)
                    neighbors[u].add(nb)
            neighbors[v].clear()

            for nb in neighbors[u]:
                if v_alive[nb]:
                    e0, e1 = (u, nb) if u < nb else (nb, u)
                    c2, bp2 = eval_edge(e0, e1)
                    heapq.heappush(heap, (c2, e0, e1, int(v_version[e0]), int(v_version[e1]), bp2))

    alive_face_count = int(face_alive.sum())
    run_pass(flip_cos)
    # Safe secondary pass with positive normal threshold (prevents spikes/folds!)
    if alive_face_count > max(target_faces + 10, int(target_faces * 1.45)) and flip_cos > 0.05:
        run_pass(0.05)

    final_faces = faces[face_alive]
    if len(final_faces) == 0:
        return compute_smooth_or_crease_normals(pos.astype(np.float64), idx.reshape(-1, 3).astype(np.int64))
    used = np.unique(final_faces)
    remap = np.full(n_verts, -1, dtype=np.int64)
    remap[used] = np.arange(len(used))
    compact_verts = verts[used]
    compact_faces = remap[final_faces]
    return compute_smooth_or_crease_normals(compact_verts, compact_faces)


def build_obb_quad(center, axes, lmn, lmx, face_mode='mid'):
    """
    Build a quad oriented along OBB axes (col 0 = thinnest normal, cols 1,2 = plane).
    face_mode: 'mid' (2 tris), 'pos' (2 tris at lmx[0]), 'neg' (2 tris at lmn[0]), 'double' (4 tris).
    """
    n_vec = axes[:, 0]
    u_vec = axes[:, 1]
    v_vec = axes[:, 2]

    def make_one(t_val, flip=False):
        corners = [
            center + n_vec * t_val + u_vec * lmn[1] + v_vec * lmn[2],
            center + n_vec * t_val + u_vec * lmx[1] + v_vec * lmn[2],
            center + n_vec * t_val + u_vec * lmx[1] + v_vec * lmx[2],
            center + n_vec * t_val + u_vec * lmn[1] + v_vec * lmx[2],
        ]
        pts = np.array(corners, dtype=np.float32)
        cr = np.cross(pts[1] - pts[0], pts[2] - pts[0])
        sgn = 1.0 if float(np.dot(cr, n_vec)) >= 0 else -1.0
        want = -1.0 if flip else 1.0
        if sgn != want:
            q_idx = np.array([[0, 2, 1], [0, 3, 2]], dtype=np.uint32)
        else:
            q_idx = np.array([[0, 1, 2], [0, 2, 3]], dtype=np.uint32)
        nrm = (n_vec * want).astype(np.float32)
        nrms = np.tile(nrm, (4, 1))
        return pts, nrms, q_idx

    if face_mode == 'double':
        pA, nA, iA = make_one(lmx[0], flip=False)
        pB, nB, iB = make_one(lmn[0], flip=True)
        return np.vstack([pA, pB]), np.vstack([nA, nB]), np.vstack([iA, iB + 4])
    elif face_mode == 'pos':
        return make_one(lmx[0], flip=False)
    elif face_mode == 'neg':
        return make_one(lmn[0], flip=True)
    else:
        return make_one(0.5 * (lmn[0] + lmx[0]), flip=False)


def detect_tapered_cone(pos, center, axes, lmn, lmx):
    """
    Detect if an elongated cylindrical/conical mesh tapers sharply to a needle/spire/cone tip
    (e.g. skyscraper spire, antenna mast, conical roof cap).
    Returns (is_cone, apex_at_max_end)
    """
    loc = (pos.astype(np.float64) - center) @ axes
    w = loc[:, 2]
    w0, w1 = lmn[2], lmx[2]
    span = w1 - w0
    if span < 1e-4:
        return False, True
    low_pts = loc[w <= w0 + span * 0.22]
    hi_pts = loc[w >= w1 - span * 0.22]
    if len(low_pts) < 1 or len(hi_pts) < 1:
        return False, True
    r_low = float(np.hypot(low_pts[:, 0].max() - low_pts[:, 0].min(), low_pts[:, 1].max() - low_pts[:, 1].min()))
    r_hi = float(np.hypot(hi_pts[:, 0].max() - hi_pts[:, 0].min(), hi_pts[:, 1].max() - hi_pts[:, 1].min()))
    if r_low > 1e-4 and r_hi < r_low * 0.48:
        return True, True
    if r_hi > 1e-4 and r_low < r_hi * 0.48:
        return True, False
    return False, True


def build_obb_cone(center, axes, lmn, lmx, sides=4, apex_at_max=True):
    """Build a razor-sharp N-sided pyramid/cone spire (4 tris for sides=4, 3 tris for sides=3)."""
    u_vec = axes[:, 0]
    v_vec = axes[:, 1]
    w_vec = axes[:, 2]
    ru = 0.5 * (lmx[0] - lmn[0])
    rv = 0.5 * (lmx[1] - lmn[1])
    cu = 0.5 * (lmx[0] + lmn[0])
    cv = 0.5 * (lmx[1] + lmn[1])
    w_base = lmn[2] if apex_at_max else lmx[2]
    w_apex = lmx[2] if apex_at_max else lmn[2]

    angles = np.linspace(0, 2 * np.pi, sides, endpoint=False) + np.pi / sides
    base_pts = []
    for a in angles:
        ca, sa = np.cos(a) * ru * 1.05, np.sin(a) * rv * 1.05
        base_pts.append(center + u_vec * (cu + ca) + v_vec * (cv + sa) + w_vec * w_base)
    apex_pt = center + u_vec * cu + v_vec * cv + w_vec * w_apex
    verts = np.array(base_pts + [apex_pt], dtype=np.float64)
    faces = []
    for i in range(sides):
        j = (i + 1) % sides
        faces.append([i, j, sides])
    faces = np.array(faces, dtype=np.int64)
    # Check outward normal
    v0, v1, v2 = verts[faces[0, 0]], verts[faces[0, 1]], verts[faces[0, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    out_hint = 0.5 * (base_pts[0] + base_pts[1]) - (center + u_vec * cu + v_vec * cv + w_vec * w_base)
    if np.dot(fn, out_hint) < 0:
        faces = faces[:, [0, 2, 1]]
    return compute_smooth_or_crease_normals(verts, faces, crease_deg=35.0)


def build_obb_prism(center, axes, lmn, lmx, sides=4, cap_top=True, cap_bottom=False):
    """
    Rebuild a slender cylinder/post/column/rod along its longest OBB axis (col 2) as an N-sided prism.
    """
    u_vec = axes[:, 0]
    v_vec = axes[:, 1]
    w_vec = axes[:, 2]
    ru = 0.5 * (lmx[0] - lmn[0])
    rv = 0.5 * (lmx[1] - lmn[1])
    cu = 0.5 * (lmx[0] + lmn[0])
    cv = 0.5 * (lmx[1] + lmn[1])
    w0, w1 = lmn[2], lmx[2]

    if abs(w_vec[1]) > 0.5 and w_vec[1] < 0:
        w_vec = -w_vec
        w0, w1 = -w1, -w0
        u_vec = -u_vec

    r_scale = 1.06 if sides == 4 else (1.14 if sides == 3 else 1.02)
    angles = np.linspace(0, 2 * np.pi, sides, endpoint=False) + np.pi / sides
    ring_b = []
    ring_t = []
    for a in angles:
        ca, sa = np.cos(a) * ru * r_scale, np.sin(a) * rv * r_scale
        base_pt = center + u_vec * (cu + ca) + v_vec * (cv + sa)
        ring_b.append(base_pt + w_vec * w0)
        ring_t.append(base_pt + w_vec * w1)
    verts = np.array(ring_b + ring_t, dtype=np.float64)
    faces = []
    for i in range(sides):
        j = (i + 1) % sides
        b0, b1 = i, j
        t0, t1 = sides + i, sides + j
        faces.append([b0, b1, t1])
        faces.append([b0, t1, t0])
    if cap_top and sides >= 3:
        for i in range(1, sides - 1):
            faces.append([sides, sides + i, sides + i + 1])
    if cap_bottom and sides >= 3:
        for i in range(1, sides - 1):
            faces.append([0, i + 1, i])
    faces = np.array(faces, dtype=np.int64)
    v0, v1, v2 = verts[faces[0, 0]], verts[faces[0, 1]], verts[faces[0, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    mid_side = 0.5 * (ring_b[0] + ring_b[1]) - (center + w_vec * w0 + u_vec * cu + v_vec * cv)
    if np.dot(fn, mid_side) < 0:
        faces = faces[:, [0, 2, 1]]
    return compute_smooth_or_crease_normals(verts, faces, crease_deg=35.0)


def build_obb_crossed_cards(center, axes, lmn, lmx):
    """4-tri crossed X-card (two orthogonal double-sided quads along longest axis col 2)."""
    u_vec = axes[:, 0]
    v_vec = axes[:, 1]
    w_vec = axes[:, 2]
    cu = 0.5 * (lmn[0] + lmx[0])
    cv = 0.5 * (lmn[1] + lmx[1])

    def quad_plane(span_axis, s0, s1, orth_axis, o_mid):
        c0 = center + orth_axis * o_mid + span_axis * s0 + w_vec * lmn[2]
        c1 = center + orth_axis * o_mid + span_axis * s1 + w_vec * lmn[2]
        c2 = center + orth_axis * o_mid + span_axis * s1 + w_vec * lmx[2]
        c3 = center + orth_axis * o_mid + span_axis * s0 + w_vec * lmx[2]
        pts = np.array([c0, c1, c2, c3], dtype=np.float32)
        nrm = orth_axis.astype(np.float32)
        nrms = np.tile(nrm, (4, 1))
        idx = np.array([[0, 1, 2], [0, 2, 3]], dtype=np.uint32)
        return pts, nrms, idx

    pA, nA, iA = quad_plane(u_vec, lmn[0], lmx[0], v_vec, cv)
    pB, nB, iB = quad_plane(v_vec, lmn[1], lmx[1], u_vec, cu)
    return np.vstack([pA, pB]), np.vstack([nA, nB]), np.vstack([iA, iB + 4])


def flatten_horizontal_polygon_slab(pos, idx):
    """
    Flatten a thin horizontal polygonal slab (octagonal floor ring, U-shaped cornice/belt)
    into ONLY its exact top polygon cap (doubleSided=True), preserving 100% of U/octagonal footprint!
    """
    faces = idx.reshape(-1, 3).astype(np.int64)
    verts = pos.astype(np.float64)
    v0, v1, v2 = verts[faces[:, 0]], verts[faces[:, 1]], verts[faces[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    lens = np.linalg.norm(fn, axis=1)
    valid = lens > 1e-10
    ny = np.zeros(len(faces), dtype=np.float64)
    ny[valid] = fn[valid, 1] / lens[valid]

    top_mask = valid & (ny > 0.72)
    if top_mask.sum() < 2:
        return None
    top_faces = faces[top_mask]
    y_top = float(verts[:, 1].max())
    y_mid = 0.5 * (float(verts[:, 1].min()) + y_top)
    y_target = 0.65 * y_top + 0.35 * y_mid

    used = np.unique(top_faces)
    remap = np.full(len(verts), -1, dtype=np.int64)
    remap[used] = np.arange(len(used))
    cv = verts[used].copy()
    cv[:, 1] = y_target
    cf = remap[top_faces]
    return compute_smooth_or_crease_normals(cv, cf, crease_deg=60.0)


def cull_bottom_faces(pos, idx):
    """
    Remove downward-facing bottom triangles (ny < -0.85) lying on the mesh min-Y plane.
    Zero visual loss from above ground; preserves 100% of U-courtyards, walls, octagons, roofs!
    """
    faces = idx.reshape(-1, 3).astype(np.int64)
    verts = pos.astype(np.float64)
    if len(faces) < 4:
        return compute_smooth_or_crease_normals(verts, faces)
    y_min = float(verts[:, 1].min())
    y_span = float(verts[:, 1].max()) - y_min
    if y_span < 1e-4:
        return compute_smooth_or_crease_normals(verts, faces)

    v0, v1, v2 = verts[faces[:, 0]], verts[faces[:, 1]], verts[faces[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    lens = np.linalg.norm(fn, axis=1)
    keep = np.ones(len(faces), dtype=bool)
    tol = max(0.02, y_span * 0.01)
    for fi in range(len(faces)):
        if lens[fi] < 1e-10:
            keep[fi] = False
            continue
        ny = fn[fi, 1] / lens[fi]
        if ny < -0.85:
            ys = verts[faces[fi], 1]
            if float(ys.max()) <= y_min + tol:
                keep[fi] = False
    if keep.sum() < 2:
        return compute_smooth_or_crease_normals(verts, faces)
    kept = faces[keep]
    used = np.unique(kept)
    remap = np.full(len(verts), -1, dtype=np.int64)
    remap[used] = np.arange(len(used))
    return compute_smooth_or_crease_normals(verts[used], remap[kept])


def cull_box_hidden_faces_for_small_prop(pos, idx):
    """
    Keep right-angle architectural silhouette for small rooftop/balcony boxes (12 -> 8 tris:
    removes bottom face + lowest-area side or keeps clean 4-sided top-capped open box).
    At 10 tris (bottom culled) or 8 tris (top + 3 visible walls? No: keep bottom culled = 10 tris
    so 360-deg orbit NEVER sees a missing side wall!).
    """
    return cull_bottom_faces(pos, idx)


def node_local_matrix(nd):
    if 'matrix' in nd:
        return np.array(nd['matrix'], dtype=np.float64).reshape(4, 4, order='F')
    if 'scale' in nd:
        sx, sy, sz = nd['scale']
        S = np.diag([sx, sy, sz, 1.0])
    else:
        S = np.eye(4, dtype=np.float64)
    if 'rotation' in nd:
        qx, qy, qz, qw = nd['rotation']
        R = np.array([
            [1 - 2*(qy*qy + qz*qz), 2*(qx*qy - qz*qw),     2*(qx*qz + qy*qw),     0],
            [2*(qx*qy + qz*qw),     1 - 2*(qx*qx + qz*qz), 2*(qy*qz - qx*qw),     0],
            [2*(qx*qz - qy*qw),     2*(qy*qz + qx*qw),     1 - 2*(qx*qx + qy*qy), 0],
            [0,                     0,                     0,                     1]
        ], dtype=np.float64)
    else:
        R = np.eye(4, dtype=np.float64)
    T = np.eye(4, dtype=np.float64)
    if 'translation' in nd:
        T[:3, 3] = nd['translation']
    return T @ R @ S


def compute_node_world_matrices(gltf):
    nodes = gltf.get('nodes', [])
    n = len(nodes)
    parents = [-1] * n
    for pi, nd in enumerate(nodes):
        for ch in nd.get('children', []):
            parents[ch] = pi
    world = [None] * n

    def get_w(i):
        if world[i] is not None:
            return world[i]
        loc = node_local_matrix(nodes[i])
        if parents[i] >= 0:
            world[i] = get_w(parents[i]) @ loc
        else:
            world[i] = loc
        return world[i]

    for i in range(n):
        get_w(i)
    return world


def write_glb(gltf, bin_chunks, out_path):
    bin_bytes = b''.join(bin_chunks)
    if len(bin_bytes) % 4 != 0:
        bin_bytes += b'\x00' * (4 - len(bin_bytes) % 4)
    gltf['buffers'] = [{'byteLength': len(bin_bytes)}]

    json_bytes = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    if len(json_bytes) % 4 != 0:
        json_bytes += b' ' * (4 - len(json_bytes) % 4)

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
    with open(out_path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total_len))
        f.write(struct.pack('<II', len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack('<II', len(bin_bytes), 0x004E4942))
        f.write(bin_bytes)


def generate_lod_glb(in_path, out_path, level):
    """
    Entity-preserving LOD1 / LOD2 generator (v2.1, built strictly on top of Gemini04):
    - ZERO entity/node deletion across all 84 buildings.
    - Non-convex extruded architectural shells (U-courtyard walls, octagonal towers, station roofs, 14..36 tris):
      100% footprint-preserving bottom-face culling ONLY (ZERO diagonal corner collapse!).
    - OBB (PCA) thin-plate flattening (catches rotated solar panels, sloped roofs, windows, louvers).
    - Exposed-face single-quad window placement at LOD2 (2 tris/window, zero wall burial).
    - Tapered spire/cone detection -> razor-sharp 4-tri pyramid cones (fixes skyscraper spires!).
    - Slender cylinders/posts/columns/rods -> clean 4-sided/3-sided prisms or 4-tri X-cards.
    - Strict positive normal-flip QEM threshold (>= 0.05) -> smooth curved spheres/domes/arches with zero spikes.
    """
    gltf, bin_buf = read_glb(in_path)
    nodes = gltf.get('nodes', [])
    world_mats = compute_node_world_matrices(gltf)

    mesh_to_nodes = {}
    for ni, nd in enumerate(nodes):
        if 'mesh' in nd:
            mesh_to_nodes.setdefault(nd['mesh'], []).append(ni)

    solid_aabbs = []
    mats = gltf.get('materials', [])
    raw_meshes = gltf.get('meshes', [])
    for mi, m in enumerate(raw_meshes):
        n_idxs = mesh_to_nodes.get(mi, [])
        if not n_idxs:
            continue
        for p in m['primitives']:
            pos = read_accessor(gltf, bin_buf, p['attributes']['POSITION'])
            m_idx = p.get('material')
            m_name = mats[m_idx].get('name', '').lower() if m_idx is not None else ''
            pbr = mats[m_idx].get('pbrMetallicRoughness', {}) if m_idx is not None else {}
            alpha = pbr.get('baseColorFactor', [1, 1, 1, 1])[3]
            if 'glass' in m_name or 'neon' in m_name or 'solar' in m_name or alpha < 0.9:
                continue
            _, _, _, _, ext = compute_obb(pos)
            if ext[0] >= 1.2 and ext[1] >= 1.2:
                mn_l, mx_l = pos.min(axis=0), pos.max(axis=0)
                corners = np.array([[x, y, z, 1.0] for x in (mn_l[0], mx_l[0]) for y in (mn_l[1], mx_l[1]) for z in (mn_l[2], mx_l[2])])
                for ni in n_idxs:
                    wc = (corners @ world_mats[ni].T)[:, :3]
                    solid_aabbs.append((wc.min(axis=0), wc.max(axis=0)))

    def point_inside_solid(pt):
        for mn, mx in solid_aabbs:
            if (pt[0] > mn[0] + 0.03 and pt[0] < mx[0] - 0.03 and
                pt[1] > mn[1] + 0.03 and pt[1] < mx[1] - 0.03 and
                pt[2] > mn[2] + 0.03 and pt[2] < mx[2] - 0.03):
                return True
        return False

    new_buffer_views = []
    new_accessors = []
    bin_chunks = []
    cur_off = 0

    def append_buf(arr, target, comp_type, acc_type, with_minmax=False):
        nonlocal cur_off
        raw = arr.tobytes()
        pad = (4 - len(raw) % 4) % 4
        bv_idx = len(new_buffer_views)
        new_buffer_views.append({
            'buffer': 0,
            'byteOffset': cur_off,
            'byteLength': len(raw),
            'target': target
        })
        bin_chunks.append(raw + b'\x00' * pad)
        cur_off += len(raw) + pad

        acc_idx = len(new_accessors)
        acc = {
            'bufferView': bv_idx,
            'componentType': comp_type,
            'count': len(arr),
            'type': acc_type
        }
        if with_minmax and len(arr) > 0:
            acc['min'] = [float(x) for x in arr.min(axis=0)]
            acc['max'] = [float(x) for x in arr.max(axis=0)]
        new_accessors.append(acc)
        return acc_idx

    def pack_prim(prim_template, out_pos, out_nrm, out_idx):
        p_out = copy.deepcopy(prim_template)
        pos_acc = append_buf(out_pos.astype(np.float32), 34962, 5126, 'VEC3', with_minmax=True)
        nrm_acc = append_buf(out_nrm.astype(np.float32), 34962, 5126, 'VEC3', with_minmax=False)
        flat_idx = out_idx.reshape(-1)
        if len(out_pos) < 65535:
            idx_acc = append_buf(flat_idx.astype(np.uint16), 34963, 5123, 'SCALAR')
        else:
            idx_acc = append_buf(flat_idx.astype(np.uint32), 34963, 5125, 'SCALAR')
        p_out['attributes'] = {'POSITION': pos_acc, 'NORMAL': nrm_acc}
        p_out['indices'] = idx_acc
        return p_out

    total_in_tris = 0
    total_out_tris = 0
    extra_meshes = []

    for mi, m in enumerate(raw_meshes):
        n_idxs = mesh_to_nodes.get(mi, [])
        mult = len(n_idxs) if n_idxs else 1

        # LOD2 exposed-face single-quad placement for instanced thin wall windows/plates (2 tris, zero burial!)
        if level == 2 and len(m['primitives']) == 1 and mult >= 2:
            p0 = m['primitives'][0]
            pos0 = read_accessor(gltf, bin_buf, p0['attributes']['POSITION'])
            idx0 = read_accessor(gltf, bin_buf, p0['indices']) if 'indices' in p0 else np.arange(len(pos0), dtype=np.uint32)
            nt0 = len(idx0) // 3
            c0, ax0, lmn0, lmx0, ext0 = compute_obb(pos0)
            if nt0 == 12 and ext0[0] < 0.62 and ext0[0] < ext0[2] * 0.42 and ext0[1] >= ext0[0] * 1.45:
                total_in_tris += nt0 * mult
                if 'material' in p0:
                    mats[p0['material']]['doubleSided'] = True

                n_vec = ax0[:, 0]
                u_mid = 0.5 * (lmn0[1] + lmx0[1])
                v_mid = 0.5 * (lmn0[2] + lmx0[2])
                pt_pos_loc = np.append(c0 + ax0[:, 1] * u_mid + ax0[:, 2] * v_mid + n_vec * (lmx0[0] + 0.04), 1.0)
                pt_neg_loc = np.append(c0 + ax0[:, 1] * u_mid + ax0[:, 2] * v_mid + n_vec * (lmn0[0] - 0.04), 1.0)

                groups = {'mid': [], 'pos': [], 'neg': []}
                for ni in n_idxs:
                    W = world_mats[ni]
                    in_pos = point_inside_solid((W @ pt_pos_loc)[:3])
                    in_neg = point_inside_solid((W @ pt_neg_loc)[:3])
                    if in_pos and not in_neg:
                        groups['neg'].append(ni)
                    elif in_neg and not in_pos:
                        groups['pos'].append(ni)
                    else:
                        groups['mid'].append(ni)

                non_empty = [k for k, v in groups.items() if v]
                first_key = non_empty[0]
                op, on, oi = build_obb_quad(c0, ax0, lmn0, lmx0, face_mode=first_key)
                m['primitives'] = [pack_prim(p0, op, on, oi)]
                total_out_tris += len(oi) * len(groups[first_key])

                for extra_k in non_empty[1:]:
                    ep, en, ei = build_obb_quad(c0, ax0, lmn0, lmx0, face_mode=extra_k)
                    new_mi = len(raw_meshes) + len(extra_meshes)
                    extra_meshes.append({
                        'name': (m.get('name', f'm{mi}') + '_' + extra_k),
                        'primitives': [pack_prim(p0, ep, en, ei)]
                    })
                    for ni in groups[extra_k]:
                        nodes[ni]['mesh'] = new_mi
                    total_out_tris += len(ei) * len(groups[extra_k])
                continue

        new_prims = []
        for p in m['primitives']:
            pos = read_accessor(gltf, bin_buf, p['attributes']['POSITION'])
            if 'indices' in p:
                idx = read_accessor(gltf, bin_buf, p['indices'])
            else:
                idx = np.arange(len(pos), dtype=np.uint32)
            n_tris = len(idx) // 3
            total_in_tris += n_tris * mult

            center, axes, lmn, lmx, ext = compute_obb(pos)
            e0, e1, e2 = float(ext[0]), float(ext[1]), float(ext[2])
            m_idx = p.get('material')
            m_name = mats[m_idx].get('name', '').lower() if m_idx is not None else ''

            is_obb_thin_plate = (n_tris == 12 and e0 < 0.62 and e0 < e2 * 0.42 and e1 >= e0 * 1.45)
            is_obb_slender_rod = (n_tris == 12 and e0 < 0.85 and e1 < 0.95 and e2 >= e1 * 2.0)

            aabb_sz = pos.max(axis=0) - pos.min(axis=0)
            is_thin_horiz_poly = (14 <= n_tris <= 44 and float(aabb_sz[1]) < 0.85 and max(float(aabb_sz[0]), float(aabb_sz[2])) > 2.8)
            is_slender_cyl = (14 <= n_tris <= 64 and e0 < 1.85 and e1 < 1.85 and e1 / max(1e-4, e0) < 1.45 and e2 >= e1 * 1.35)

            if is_obb_thin_plate:
                if m_idx is not None:
                    mats[m_idx]['doubleSided'] = True
                if level == 1:
                    use_single = (e0 < 0.22 and ('solar' in m_name or 'neon' in m_name or 'rail' in m_name or mult < 4))
                    out_pos, out_nrm, out_idx = build_obb_quad(center, axes, lmn, lmx, face_mode=('mid' if use_single else 'double'))
                else:
                    out_pos, out_nrm, out_idx = build_obb_quad(center, axes, lmn, lmx, face_mode='mid')

            elif is_obb_slender_rod:
                if level == 1:
                    if e0 < 0.26 and e1 >= e0 * 2.0:
                        if m_idx is not None:
                            mats[m_idx]['doubleSided'] = True
                        out_pos, out_nrm, out_idx = build_obb_quad(center, axes, lmn, lmx, face_mode='double')
                    else:
                        out_pos, out_nrm, out_idx = build_obb_prism(center, axes, lmn, lmx, sides=3, cap_top=False, cap_bottom=False)
                else:
                    if m_idx is not None:
                        mats[m_idx]['doubleSided'] = True
                    if e0 < 0.28 and e1 >= e0 * 2.0:
                        out_pos, out_nrm, out_idx = build_obb_quad(center, axes, lmn, lmx, face_mode='mid')
                    else:
                        out_pos, out_nrm, out_idx = build_obb_crossed_cards(center, axes, lmn, lmx)

            elif is_slender_cyl:
                is_cone, apex_max = detect_tapered_cone(pos, center, axes, lmn, lmx)
                if is_cone:
                    # Sharp spire/antenna/conical finial -> crisp 4-sided or 3-sided pyramid cone!
                    out_pos, out_nrm, out_idx = build_obb_cone(center, axes, lmn, lmx, sides=(4 if level == 1 else 3), apex_at_max=apex_max)
                elif level == 1:
                    out_pos, out_nrm, out_idx = build_obb_prism(center, axes, lmn, lmx, sides=4, cap_top=True, cap_bottom=False)
                else:
                    if e1 < 0.45:
                        if m_idx is not None:
                            mats[m_idx]['doubleSided'] = True
                        out_pos, out_nrm, out_idx = build_obb_crossed_cards(center, axes, lmn, lmx)
                    else:
                        out_pos, out_nrm, out_idx = build_obb_prism(center, axes, lmn, lmx, sides=3, cap_top=False, cap_bottom=False)

            elif is_thin_horiz_poly:
                # Flatten thin octagonal/U-shaped horizontal floor slabs & rings cleanly into exact top polygon cap!
                # Preserves 100% of U-courtyard & octagonal floor silhouette with ZERO corner collapse!
                flat = flatten_horizontal_polygon_slab(pos, idx)
                if flat is not None and (level == 2 or mult >= 3):
                    if m_idx is not None:
                        mats[m_idx]['doubleSided'] = True
                    out_pos, out_nrm, out_idx = flat
                else:
                    out_pos, out_nrm, out_idx = cull_bottom_faces(pos, idx)

            elif n_tris > 36:
                # Check if high-poly mesh is a tapered spire/cone (>36 tris)
                is_hi_cone = (e0 < 3.5 and e1 < 3.5 and e2 >= e1 * 1.6)
                if is_hi_cone:
                    is_cone, apex_max = detect_tapered_cone(pos, center, axes, lmn, lmx)
                else:
                    is_cone, apex_max = False, True

                if is_cone:
                    out_pos, out_nrm, out_idx = build_obb_cone(center, axes, lmn, lmx, sides=(6 if level == 1 else 4), apex_at_max=apex_max)
                elif level == 1:
                    if n_tris >= 200:
                        tgt = max(20, int(round(n_tris * 0.19)))
                    elif n_tris >= 80:
                        tgt = max(14, int(round(n_tris * 0.28)))
                    else:
                        tgt = max(12, int(round(n_tris * 0.36)))
                    out_pos, out_nrm, out_idx = qem_simplify(pos, idx, tgt, flip_cos=0.14)
                else:
                    if n_tris >= 400:
                        tgt = max(18, min(34, int(round(n_tris * 0.06))))
                    elif n_tris >= 150:
                        tgt = max(14, min(26, int(round(n_tris * 0.09))))
                    else:
                        tgt = max(10, int(round(n_tris * 0.16)))
                    out_pos, out_nrm, out_idx = qem_simplify(pos, idx, tgt, flip_cos=0.06)

            elif 14 <= n_tris <= 36:
                # CRITICAL ARCHITECTURAL PRESERVATION:
                # Non-convex extruded building walls/roofs (U-shaped courtyard walls, octagonal towers, station roofs)
                # MUST NEVER be QEM-collapsed across corners -> bottom-face cull ONLY (100% crisp silhouette!)
                out_pos, out_nrm, out_idx = cull_bottom_faces(pos, idx)

            else:
                # Primary & secondary right-angle architectural boxes (12 tris):
                # Cull only unseen bottom face (12 -> 10 tris) so balconies, winter-gardens, rooms stay crisp right-angles!
                if n_tris == 12:
                    out_pos, out_nrm, out_idx = cull_bottom_faces(pos, idx)
                else:
                    out_pos, out_nrm, out_idx = compute_smooth_or_crease_normals(
                        pos.astype(np.float64), idx.reshape(-1, 3).astype(np.int64)
                    )

            out_tris = len(out_idx)
            total_out_tris += out_tris * mult
            new_prims.append(pack_prim(p, out_pos, out_nrm, out_idx))

        m['primitives'] = new_prims

    if extra_meshes:
        gltf['meshes'].extend(extra_meshes)

    gltf['bufferViews'] = new_buffer_views
    gltf['accessors'] = new_accessors
    gltf['materials'] = mats
    write_glb(gltf, bin_chunks, out_path)
    return total_in_tris, total_out_tris


def _process_one_asset(args):
    lab_root, a = args
    aid = a['id']
    in_p = os.path.join(lab_root, a['files']['lod0'])
    out1 = os.path.join(lab_root, a['files']['lod1'])
    out2 = os.path.join(lab_root, a['files']['lod2'])
    os.makedirs(os.path.dirname(out1), exist_ok=True)
    os.makedirs(os.path.dirname(out2), exist_ok=True)

    f0, f1 = generate_lod_glb(in_p, out1, level=1)
    _, f2 = generate_lod_glb(in_p, out2, level=2)

    g0, _ = read_glb(in_p)
    g1, _ = read_glb(out1)
    g2, _ = read_glb(out2)
    n0 = sum(1 for nd in g0.get('nodes', []) if 'mesh' in nd)
    n1 = sum(1 for nd in g1.get('nodes', []) if 'mesh' in nd)
    n2 = sum(1 for nd in g2.get('nodes', []) if 'mesh' in nd)
    assert n0 == n1 == n2, f'Entity count mismatch on {aid}: {n0}/{n1}/{n2}'
    return aid, int(f0), int(f1), int(f2), int(n0)


def rebuild_all_84(lab_root, workers=None, manifest_rel='data/manifest_industrial_era2.json'):
    manifest_path = os.path.join(lab_root, manifest_rel)
    with open(manifest_path, 'r', encoding='utf-8') as f:
        mf = json.load(f)

    t0 = time.time()
    tasks = [(lab_root, a) for a in mf['assets']]
    max_w = workers or min(8, os.cpu_count() or 4)
    results = {}
    with ProcessPoolExecutor(max_workers=max_w) as ex:
        for aid, f0, f1, f2, n0 in ex.map(_process_one_asset, tasks):
            results[aid] = (f0, f1, f2, n0)

    tot0 = tot1 = tot2 = 0
    under50 = 0
    cat_agg = {}

    for a in mf['assets']:
        f0, f1, f2, n0 = results[a['id']]
        p1 = round((1.0 - f1 / max(1, f0)) * 100.0, 1)
        p2 = round((1.0 - f2 / max(1, f0)) * 100.0, 1)
        if p1 < 50.0:
            under50 += 1

        a['lod']['lod0Tris'] = f0
        a['lod']['lod1Tris'] = f1
        a['lod']['lod2Tris'] = f2
        a['lod']['lod1ReductionPct'] = p1
        a['lod']['lod2ReductionPct'] = p2
        a['lod']['entityNodes'] = n0
        a['lod']['entityRetentionPct'] = 100.0

        tot0 += f0
        tot1 += f1
        tot2 += f2
        c = a['category']
        cat_agg.setdefault(c, [0, 0, 0, 0])
        cat_agg[c][0] += 1
        cat_agg[c][1] += f0
        cat_agg[c][2] += f1
        cat_agg[c][3] += f2

    mf['summary'] = {
        'totalBuildings': len(mf['assets']),
        'lod0TotalTris': int(tot0),
        'lod1TotalTris': int(tot1),
        'lod2TotalTris': int(tot2),
        'lod1ReductionPct': round((1.0 - tot1 / max(1, tot0)) * 100.0, 1),
        'lod2ReductionPct': round((1.0 - tot2 / max(1, tot0)) * 100.0, 1),
        'entityRetentionPct': 100.0,
        'buildingsLod1Ge50': len(mf['assets']) - under50,
        'pipelineVersion': 'v2.1-silhouette-safe-obb-cone-prism-qem'
    }

    with open(manifest_path, 'w', encoding='utf-8') as f:
        json.dump(mf, f, ensure_ascii=False, indent=2)

    dt = time.time() - t0
    print(f'Rebuilt all {len(mf["assets"])} buildings (252 GLBs) in {dt:.2f}s ({max_w} workers)')
    print(f'TOTAL: LOD0={tot0:,} -> LOD1={tot1:,} (-{(1-tot1/tot0)*100:.1f}%) -> LOD2={tot2:,} (-{(1-tot2/tot0)*100:.1f}%)')
    print(f'Entity retention: 100.0% (0 nodes deleted) | Buildings with LOD1 >= 50%: {len(mf["assets"]) - under50} / {len(mf["assets"])}')
    print('\nPer-category:')
    for c, (cnt, l0, l1, l2) in sorted(cat_agg.items()):
        print(f'  {c:16s} ({cnt:2d}): L0={l0:6,} -> L1={l1:6,} (-{(1-l1/l0)*100:4.1f}%) -> L2={l2:6,} (-{(1-l2/l0)*100:4.1f}%)')
    if under50 > 0:
        print('\nBuildings with LOD1 < 50%:')
        for a in sorted(mf['assets'], key=lambda x: x['lod']['lod1ReductionPct']):
            if a['lod']['lod1ReductionPct'] < 50.0:
                L = a['lod']
                print(f"  {a['id']:28s} L0={L['lod0Tris']:5d} -> L1={L['lod1Tris']:5d} (-{L['lod1ReductionPct']:4.1f}%) -> L2={L['lod2Tris']:5d} (-{L['lod2ReductionPct']:4.1f}%)")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Entity-preserving LOD0->LOD1/LOD2 generator (v2.1)')
    parser.add_argument('--all', action='store_true', help='Batch rebuild all assets and update manifest')
    parser.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))), help='Lab root directory')
    parser.add_argument('--manifest', default='data/manifest_modern_new31.json', help='Relative manifest path')
    parser.add_argument('--workers', type=int, default=None, help='Parallel worker count')
    args = parser.parse_args()
    rebuild_all_84(args.root, workers=args.workers, manifest_rel=args.manifest)
