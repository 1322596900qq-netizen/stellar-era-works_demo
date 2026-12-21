import os
import json
import struct
import heapq
import time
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

    # Simple, fast flat-vs-smooth per-vertex normal:
    # Average face normals per vertex; if dot(avg, fn) < cos(crease), use flat normal for that corner.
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


def qem_simplify(pos, idx, target_faces):
    """
    Entity-preserving Garland-Heckbert QEM edge collapse with vertex welding,
    boundary preservation, and normal-flip rejection.
    """
    faces = idx.reshape(-1, 3).astype(np.int64)
    if len(faces) <= target_faces:
        return compute_smooth_or_crease_normals(pos.astype(np.float64), faces)

    # 1. Weld coincident vertices
    rounded = np.round(pos.astype(np.float64), 4)
    _, uniq_idx, inv_idx = np.unique(rounded, axis=0, return_index=True, return_inverse=True)
    verts = pos[uniq_idx].astype(np.float64).copy()
    faces = inv_idx[faces]

    # Remove degenerate faces
    valid = (faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 2] != faces[:, 0])
    faces = faces[valid]
    n_verts = len(verts)
    n_faces = len(faces)
    if n_faces <= target_faces:
        return compute_smooth_or_crease_normals(verts, faces)

    # 2. Compute face planes & vertex quadrics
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

    # Boundary edge preservation penalty (keeps open arches/domes/pipes from shrinking)
    bbox_diag = float(np.linalg.norm(verts.max(axis=0) - verts.min(axis=0)))
    b_weight = max(1.0, bbox_diag * 0.5)
    for (u, v), cnt in edge_face_count.items():
        if cnt == 1:
            # Find the single face sharing (u, v)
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

    # 3. Union-Find / vertex redirect + priority queue of edge collapses
    v_alive = np.ones(n_verts, dtype=bool)
    v_version = np.zeros(n_verts, dtype=np.int32)
    neighbors = [set() for _ in range(n_verts)]
    for u, v in edge_face_count.keys():
        neighbors[u].add(v)
        neighbors[v].add(u)

    def eval_edge(u, v):
        qsum = Q[u] + Q[v]
        # Test endpoints and midpoint; also try solving linear system if well-conditioned
        cands = [verts[u], verts[v], 0.5 * (verts[u] + verts[v])]
        A = qsum[:3, :3]
        if abs(np.linalg.det(A)) > 1e-8:
            try:
                opt = np.linalg.solve(A, -qsum[:3, 3])
                # Only accept opt if reasonably close to edge segment
                seg_len = np.linalg.norm(verts[v] - verts[u])
                if np.linalg.norm(opt - cands[2]) <= max(seg_len * 1.2, 0.05):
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

    heap = []
    for u, v in edge_face_count.keys():
        cost, bp = eval_edge(u, v)
        heapq.heappush(heap, (cost, u, v, 0, 0, bp))

    alive_face_count = int(face_alive.sum())

    while alive_face_count > target_faces and heap:
        cost, u, v, ver_u, ver_v, new_pos = heapq.heappop(heap)
        if not (v_alive[u] and v_alive[v]):
            continue
        if v_version[u] != ver_u or v_version[v] != ver_v:
            continue
        if v not in neighbors[u]:
            continue

        # Normal flip check on faces adjacent to u or v (excluding shared faces)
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
            if np.dot(nn / nnl, fn_unit[fi]) < 0.15:
                flip = True
                break
        if flip:
            continue

        # Perform collapse: merge v into u
        verts[u] = new_pos
        Q[u] = Q[u] + Q[v]
        v_alive[v] = False
        v_version[u] += 1

        # Kill shared faces
        for fi in list(shared):
            if face_alive[fi]:
                face_alive[fi] = False
                alive_face_count -= 1
                for k in range(3):
                    vk = int(faces[fi, k])
                    v_faces[vk].discard(fi)

        # Redirect v's remaining faces to u
        for fi in list(v_faces[v]):
            if not face_alive[fi]:
                continue
            for k in range(3):
                if faces[fi, k] == v:
                    faces[fi, k] = u
            # Check degeneracy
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

        # Update adjacency
        neighbors[u].discard(v)
        for nb in list(neighbors[v]):
            neighbors[nb].discard(v)
            if nb != u and v_alive[nb]:
                neighbors[nb].add(u)
                neighbors[u].add(nb)
        neighbors[v].clear()

        # Re-evaluate incident edges of u
        vu = int(v_version[u])
        for nb in neighbors[u]:
            if v_alive[nb]:
                e0, e1 = (u, nb) if u < nb else (nb, u)
                c2, bp2 = eval_edge(e0, e1)
                heapq.heappush(heap, (c2, e0, e1, int(v_version[e0]), int(v_version[e1]), bp2))

    final_faces = faces[face_alive]
    # Compact vertices
    used = np.unique(final_faces)
    remap = np.full(n_verts, -1, dtype=np.int64)
    remap[used] = np.arange(len(used))
    compact_verts = verts[used]
    compact_faces = remap[final_faces]
    return compute_smooth_or_crease_normals(compact_verts, compact_faces)


def flatten_thin_box(pos, double_card=True):
    """
    Flatten a 12-tri thin box (window, railing, trim) along its thinnest axis into:
    - double_card=True (LOD1): 4-tri double-sided card at min/max faces (-66.7% tris, exact visual match!)
    - double_card=False (LOD2): 2-tri midplane quad with doubleSided material (-83.3% tris, 100% windows kept!)
    """
    mn = pos.min(axis=0).astype(np.float32)
    mx = pos.max(axis=0).astype(np.float32)
    sz = mx - mn
    thin_axis = int(np.argmin(sz))
    other = [a for a in (0, 1, 2) if a != thin_axis]
    a1, a2 = other[0], other[1]

    def make_quad(val, flip=False):
        pts = []
        for u, v in ((mn[a1], mn[a2]), (mx[a1], mn[a2]), (mx[a1], mx[a2]), (mn[a1], mx[a2])):
            p = [0.0, 0.0, 0.0]
            p[thin_axis] = float(val)
            p[a1] = float(u)
            p[a2] = float(v)
            pts.append(p)
        pts = np.array(pts, dtype=np.float32)
        n = np.zeros(3, dtype=np.float32)
        # Check winding
        cr = np.cross(pts[1] - pts[0], pts[2] - pts[0])
        sgn = 1.0 if cr[thin_axis] >= 0 else -1.0
        want = -1.0 if flip else 1.0
        if sgn != want:
            q_idx = np.array([[0, 2, 1], [0, 3, 2]], dtype=np.uint32)
        else:
            q_idx = np.array([[0, 1, 2], [0, 2, 3]], dtype=np.uint32)
        n[thin_axis] = want
        nrms = np.tile(n, (4, 1))
        return pts, nrms, q_idx

    if double_card:
        pA, nA, iA = make_quad(mx[thin_axis], flip=False)
        pB, nB, iB = make_quad(mn[thin_axis], flip=True)
        out_pos = np.vstack([pA, pB])
        out_nrm = np.vstack([nA, nB])
        out_idx = np.vstack([iA, iB + 4])
        return out_pos, out_nrm, out_idx
    else:
        mid = 0.5 * (mn[thin_axis] + mx[thin_axis])
        return make_quad(mid, flip=False)


def write_glb(gltf, bin_chunks, out_path):
    # Pack bin_buf aligned to 4 bytes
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
    gltf, bin_buf = read_glb(in_path)
    # Count node instances per mesh for accurate total-triangle reporting
    inst_count = {}
    for nd in gltf.get('nodes', []):
        if 'mesh' in nd:
            inst_count[nd['mesh']] = inst_count.get(nd['mesh'], 0) + 1

    mats = gltf.get('materials', [])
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

    total_in_tris = 0
    total_out_tris = 0

    for mi, m in enumerate(gltf.get('meshes', [])):
        mult = inst_count.get(mi, 1)
        for p in m['primitives']:
            pos = read_accessor(gltf, bin_buf, p['attributes']['POSITION'])
            if 'indices' in p:
                idx = read_accessor(gltf, bin_buf, p['indices'])
            else:
                idx = np.arange(len(pos), dtype=np.uint32)
            n_tris = len(idx) // 3
            total_in_tris += n_tris * mult

            mn, mx = pos.min(axis=0), pos.max(axis=0)
            sz = mx - mn
            min_dim = float(sz.min())
            max_dim = float(sz.max())
            is_thin_box = (n_tris == 12 and min_dim < 0.45 and min_dim < max_dim * 0.35)

            if is_thin_box:
                if 'material' in p:
                    mats[p['material']]['doubleSided'] = True
                if level == 1:
                    out_pos, out_nrm, out_idx = flatten_thin_box(pos, double_card=True)
                else:
                    # Keep both outer faces (4 tris, -66.7%) if mesh is instanced heavily on walls (prevents wall burial on rotated instances)
                    # or 2-tri card if single/non-wall thin prop
                    out_pos, out_nrm, out_idx = flatten_thin_box(pos, double_card=(mult >= 8))
            elif n_tris > 32:
                if level == 1:
                    if n_tris >= 200:
                        tgt = max(24, int(round(n_tris * 0.22)))
                    else:
                        tgt = max(16, int(round(n_tris * 0.36)))
                else:
                    if n_tris >= 200:
                        tgt = max(16, int(round(n_tris * 0.08)))
                    else:
                        tgt = max(12, int(round(n_tris * 0.18)))
                out_pos, out_nrm, out_idx = qem_simplify(pos, idx, tgt)
            else:
                # Keep structural boxes / U-shaped walls / roofs 100% intact
                out_pos, out_nrm, out_idx = compute_smooth_or_crease_normals(
                    pos.astype(np.float64), idx.reshape(-1, 3).astype(np.int64)
                )

            out_tris = len(out_idx)
            total_out_tris += out_tris * mult

            pos_acc = append_buf(out_pos.astype(np.float32), 34962, 5126, 'VEC3', with_minmax=True)
            nrm_acc = append_buf(out_nrm.astype(np.float32), 34962, 5126, 'VEC3', with_minmax=False)
            flat_idx = out_idx.reshape(-1)
            if len(out_pos) < 65535:
                idx_acc = append_buf(flat_idx.astype(np.uint16), 34963, 5123, 'SCALAR')
            else:
                idx_acc = append_buf(flat_idx.astype(np.uint32), 34963, 5125, 'SCALAR')

            p['attributes'] = {'POSITION': pos_acc, 'NORMAL': nrm_acc}
            p['indices'] = idx_acc

    gltf['bufferViews'] = new_buffer_views
    gltf['accessors'] = new_accessors
    gltf['materials'] = mats
    write_glb(gltf, bin_chunks, out_path)
    return total_in_tris, total_out_tris


if __name__ == '__main__':
    targets = [
        'cbd_supertall_twist',
        'com_high_mall',
        'res_mid_courtyard_u',
        'ind_oil_refinery',
        'ind_agri_silo',
    ]
    os.makedirs('lod_pipeline_test/out_glb', exist_ok=True)
    report = {}
    t0 = time.time()
    for aid in targets:
        in_p = f'lod_pipeline_test/raw_glb/{aid}.glb'
        out1 = f'lod_pipeline_test/out_glb/{aid}_lod1.glb'
        out2 = f'lod_pipeline_test/out_glb/{aid}_lod2.glb'
        f0, f1 = generate_lod_glb(in_p, out1, level=1)
        _, f2 = generate_lod_glb(in_p, out2, level=2)
        p1 = (1 - f1 / f0) * 100
        p2 = (1 - f2 / f0) * 100
        print(f"{aid:24s} | LOD0={f0:5,} -> LOD1={f1:5,} (-{p1:5.1f}%) -> LOD2={f2:5,} (-{p2:5.1f}%)")
        report[aid] = {'l0': f0, 'l1': f1, 'l2': f2, 'p1': round(p1, 1), 'p2': round(p2, 1)}
    print(f"Done in {time.time() - t0:.2f}s")
    with open('lod_pipeline_test/report.json', 'w', encoding='utf-8') as f:
        json.dump(report, f, indent=2)
