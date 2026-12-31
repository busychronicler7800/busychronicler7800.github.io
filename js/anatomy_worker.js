// =========================================================
// anatomic boy WEB WORKER — OFF-THREAD SDF ATLAS +
// TAUBIN/LAPLACIAN SMOOTHING + CONTOUR-ROW POINT SAMPLER
// =========================================================
"use strict";

function edt1d(f, n, v, z, out) {
  let k = 0;
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (k > 0 && s <= z[k]) {
      k--;
      s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dx = q - v[k];
    out[q] = dx * dx + f[v[k]];
  }
}

function edt2d(grid, size, f, d1, v, z) {
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) f[y] = grid[y * size + x];
    edt1d(f, size, v, z, d1);
    for (let y = 0; y < size; y++) grid[y * size + x] = d1[y];
  }
  for (let y = 0; y < size; y++) {
    const rowOff = y * size;
    for (let x = 0; x < size; x++) f[x] = grid[rowOff + x];
    edt1d(f, size, v, z, d1);
    for (let x = 0; x < size; x++) grid[rowOff + x] = d1[x];
  }
}

function boxBlurPass(src, dst, size, radius, horizontal) {
  const win = radius * 2 + 1;
  const inv = 1 / win;
  if (horizontal) {
    for (let y = 0; y < size; y++) {
      const off = y * size;
      let sum = src[off] * (radius + 1);
      for (let x = 1; x <= radius; x++) sum += src[off + (x < size ? x : size - 1)];
      for (let x = 0; x < size; x++) {
        dst[off + x] = sum * inv;
        const addIdx = x + radius + 1;
        const remIdx = x - radius;
        sum += src[off + (addIdx < size ? addIdx : size - 1)] - src[off + (remIdx >= 0 ? remIdx : 0)];
      }
    }
  } else {
    for (let x = 0; x < size; x++) {
      let sum = src[x] * (radius + 1);
      for (let y = 1; y <= radius; y++) sum += src[(y < size ? y : size - 1) * size + x];
      for (let y = 0; y < size; y++) {
        dst[y * size + x] = sum * inv;
        const addY = y + radius + 1;
        const remY = y - radius;
        sum += src[(addY < size ? addY : size - 1) * size + x] - src[(remY >= 0 ? remY : 0) * size + x];
      }
    }
  }
}

function gaussianBlur2d(src, dst, tmp, size, radius, _sigma) {
  // O(N) 2-pass separable sliding-window box blur approximates Gaussian ~8x faster
  const r = Math.max(1, Math.round(radius * 0.72));
  boxBlurPass(src, tmp, size, r, true);
  boxBlurPass(tmp, dst, size, r, false);
  boxBlurPass(dst, tmp, size, r, true);
  boxBlurPass(tmp, dst, size, r, false);
}

function buildSdfAtlasFromAlphas(glyphAlphas, charsCount, cellSize, gridSize) {
  const atlasDim = gridSize * cellSize;
  const atlasData = new Uint8Array(atlasDim * atlasDim * 4);
  const cellPx = cellSize * cellSize;

  const alphaBuf = new Float32Array(cellPx);
  const outerGrid = new Float32Array(cellPx);
  const innerGrid = new Float32Array(cellPx);
  const blurTmp = new Float32Array(cellPx);
  const softInk = new Float32Array(cellPx);
  const farMass = new Float32Array(cellPx);
  const edtF = new Float32Array(cellSize);
  const edtD1 = new Float32Array(cellSize);
  const edtV = new Int32Array(cellSize);
  const edtZ = new Float32Array(cellSize + 1);

  const INF = 1e10;
  const spread = cellSize * 0.12;
  const blurRadius = cellSize >= 128 ? 8 : 6;
  const blurSigma = cellSize >= 128 ? 4.2 : 3.2;

  for (let i = 1; i < charsCount; i++) {
    const glyphOff = i * cellPx;
    let sumAlpha = 0;
    for (let k = 0; k < cellPx; k++) {
      const a = glyphAlphas[glyphOff + k] / 255;
      alphaBuf[k] = a;
      sumAlpha += a;
      if (a >= 1.0) {
        outerGrid[k] = 0;
        innerGrid[k] = INF;
      } else if (a <= 0.0) {
        outerGrid[k] = INF;
        innerGrid[k] = 0;
      } else {
        const dOutSub = Math.max(0, 0.5 - a);
        const dInSub = Math.max(0, a - 0.5);
        outerGrid[k] = dOutSub * dOutSub;
        innerGrid[k] = dInSub * dInSub;
      }
    }

    edt2d(outerGrid, cellSize, edtF, edtD1, edtV, edtZ);
    edt2d(innerGrid, cellSize, edtF, edtD1, edtV, edtZ);
    gaussianBlur2d(alphaBuf, farMass, blurTmp, cellSize, blurRadius, blurSigma);

    const avgInk = sumAlpha / cellPx;
    const inkComp = Math.max(0.84, Math.min(1.22, Math.sqrt(0.18 / Math.max(avgInk, 0.045))));
    const inkByte = Math.round(Math.max(0, Math.min(1, inkComp / 1.5)) * 255);

    const col = i % gridSize;
    const row = Math.floor(i / gridSize);
    const baseX = col * cellSize;
    const baseY = row * cellSize;

    for (let y = 0; y < cellSize; y++) {
      const atlasRowOff = (baseY + y) * atlasDim + baseX;
      const cellRowOff = y * cellSize;
      for (let x = 0; x < cellSize; x++) {
        const k = cellRowOff + x;
        const dOut = outerGrid[k] < 1e9 ? Math.sqrt(outerGrid[k]) : spread * 2;
        const dIn = innerGrid[k] < 1e9 ? Math.sqrt(innerGrid[k]) : spread * 2;
        const sdfNorm = Math.max(0, Math.min(1, 0.5 + (dIn - dOut) / (2 * spread)));

        const outIdx = (atlasRowOff + x) * 4;
        atlasData[outIdx] = Math.round(sdfNorm * 255);
        atlasData[outIdx + 1] = glyphAlphas[glyphOff + k];
        atlasData[outIdx + 2] = Math.round(Math.min(1, farMass[k] * 1.55) * 255);
        atlasData[outIdx + 3] = inkByte;
      }
    }
  }

  return { atlasData, atlasDim };
}

function extractMeshWorldDataRaw(rawMesh, headCenter) {
  const worldPos = rawMesh.positions;
  const worldNorm = rawMesh.normals;
  const indices = rawMesh.indices;
  const vertCount = worldPos ? Math.floor(worldPos.length / 3) : 0;
  const triCount = indices ? Math.floor(indices.length / 3) : Math.floor(vertCount / 3);
  const worldAo = new Float32Array(vertCount);
  worldAo.fill(1.0);

  if (!worldPos || vertCount === 0 || triCount === 0) {
    return { worldPos: null, worldNorm: null, worldAo: null, indices, vertCount: 0, triCount: 0 };
  }

  // Weld UV-seam vertices by quantized world position so smoothing spans seam boundaries
  const weldId = new Int32Array(vertCount);
  const keyMap = new Map();
  let uCount = 0;
  const uTemp = [];
  for (let i = 0; i < vertCount; i++) {
    const px = worldPos[i * 3];
    const py = worldPos[i * 3 + 1];
    const pz = worldPos[i * 3 + 2];
    const key = `${Math.round(px * 10000)}|${Math.round(py * 10000)}|${Math.round(pz * 10000)}`;
    let id = keyMap.get(key);
    if (id === undefined) {
      id = uCount++;
      keyMap.set(key, id);
      uTemp.push(px, py, pz);
    }
    weldId[i] = id;
  }

  const uPos = Float32Array.from(uTemp);
  const uPosNext = new Float32Array(uCount * 3);
  const adj = Array.from({ length: uCount }, () => []);
  const addEdge = (a, b) => {
    if (a === b) return;
    const listA = adj[a];
    if (!listA.includes(b)) listA.push(b);
    const listB = adj[b];
    if (!listB.includes(a)) listB.push(a);
  };

  for (let t = 0; t < triCount; t++) {
    const i0 = indices ? indices[t * 3] : t * 3;
    const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
    const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;
    const w0 = weldId[i0], w1 = weldId[i1], w2 = weldId[i2];
    addEdge(w0, w1);
    addEdge(w1, w2);
    addEdge(w2, w0);
  }

  const runPosStep = (factor) => {
    for (let u = 0; u < uCount; u++) {
      const nb = adj[u];
      const b = u * 3;
      if (nb.length < 2) {
        uPosNext[b] = uPos[b];
        uPosNext[b + 1] = uPos[b + 1];
        uPosNext[b + 2] = uPos[b + 2];
        continue;
      }
      let sx = 0, sy = 0, sz = 0;
      for (let k = 0; k < nb.length; k++) {
        const j = nb[k] * 3;
        sx += uPos[j];
        sy += uPos[j + 1];
        sz += uPos[j + 2];
      }
      const inv = 1 / nb.length;
      uPosNext[b] = uPos[b] + factor * (sx * inv - uPos[b]);
      uPosNext[b + 1] = uPos[b + 1] + factor * (sy * inv - uPos[b + 1]);
      uPosNext[b + 2] = uPos[b + 2] + factor * (sz * inv - uPos[b + 2]);
    }
    uPos.set(uPosNext);
  };

  const taubinPasses = 0;
  for (let pass = 0; pass < taubinPasses; pass++) {
    runPosStep(0.34);
    runPosStep(-0.32);
  }

  // Recompute area-weighted normals from smoothed triangles across welded vertices
  const uNorm = new Float32Array(uCount * 3);
  for (let t = 0; t < triCount; t++) {
    const i0 = indices ? indices[t * 3] : t * 3;
    const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
    const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;
    const w0 = weldId[i0], w1 = weldId[i1], w2 = weldId[i2];
    const b0 = w0 * 3, b1 = w1 * 3, b2 = w2 * 3;
    const e1x = uPos[b1] - uPos[b0], e1y = uPos[b1 + 1] - uPos[b0 + 1], e1z = uPos[b1 + 2] - uPos[b0 + 2];
    const e2x = uPos[b2] - uPos[b0], e2y = uPos[b2 + 1] - uPos[b0 + 1], e2z = uPos[b2 + 2] - uPos[b0 + 2];
    const fx = e1y * e2z - e1z * e2y;
    const fy = e1z * e2x - e1x * e2z;
    const fz = e1x * e2y - e1y * e2x;
    uNorm[b0] += fx; uNorm[b0 + 1] += fy; uNorm[b0 + 2] += fz;
    uNorm[b1] += fx; uNorm[b1 + 1] += fy; uNorm[b1 + 2] += fz;
    uNorm[b2] += fx; uNorm[b2 + 1] += fy; uNorm[b2 + 2] += fz;
  }
  for (let u = 0; u < uCount; u++) {
    const b = u * 3;
    const len = Math.hypot(uNorm[b], uNorm[b + 1], uNorm[b + 2]);
    if (len > 1e-8) {
      uNorm[b] /= len; uNorm[b + 1] /= len; uNorm[b + 2] /= len;
    }
  }

  if (rawMesh.isMouth) {
    for (let u = 0; u < uCount; u++) {
      const b = u * 3;
      const fwd = Math.max(0, uNorm[b + 2]);
      uPos[b + 2] -= 0.0008 * fwd;
    }
  }

  for (let i = 0; i < vertCount; i++) {
    const b = weldId[i] * 3;
    worldPos[i * 3] = uPos[b];
    worldPos[i * 3 + 1] = uPos[b + 1];
    worldPos[i * 3 + 2] = uPos[b + 2];
  }

  const uNormNext = new Float32Array(uCount * 3);
  const normPasses = rawMesh.isHead ? 5 : 2;
  for (let pass = 0; pass < normPasses; pass++) {
    for (let u = 0; u < uCount; u++) {
      const nb = adj[u];
      const b = u * 3;
      if (nb.length === 0) {
        uNormNext[b] = uNorm[b]; uNormNext[b + 1] = uNorm[b + 1]; uNormNext[b + 2] = uNorm[b + 2];
        continue;
      }
      let nx = 0, ny = 0, nz = 0;
      for (let k = 0; k < nb.length; k++) {
        const j = nb[k] * 3;
        nx += uNorm[j]; ny += uNorm[j + 1]; nz += uNorm[j + 2];
      }
      const inv = 1 / nb.length;
      const mx = uNorm[b] * 0.45 + (nx * inv) * 0.55;
      const my = uNorm[b + 1] * 0.45 + (ny * inv) * 0.55;
      const mz = uNorm[b + 2] * 0.45 + (nz * inv) * 0.55;
      const ml = Math.hypot(mx, my, mz);
      if (ml > 1e-8) {
        uNormNext[b] = mx / ml; uNormNext[b + 1] = my / ml; uNormNext[b + 2] = mz / ml;
      } else {
        uNormNext[b] = uNorm[b]; uNormNext[b + 1] = uNorm[b + 1]; uNormNext[b + 2] = uNorm[b + 2];
      }
    }
    uNorm.set(uNormNext);
  }

  if (rawMesh.isHead && headCenter) {
    const cx = headCenter[0];
    const cy = headCenter[1];
    const cz = headCenter[2];
    const blend = rawMesh.isFacialMuscle ? 0.28 : 0.16;
    for (let u = 0; u < uCount; u++) {
      const b = u * 3;
      const rx = (uPos[b] - cx) / 0.88;
      const ry = (uPos[b + 1] - cy) / 1.18;
      const rz = (uPos[b + 2] - cz) / 0.96;
      const rLen = Math.hypot(rx, ry, rz);
      if (rLen > 1e-6) {
        const bx = rx / rLen;
        const by = ry / rLen;
        const bz = rz / rLen;
        const hx = uNorm[b] * (1 - blend) + bx * blend;
        const hy = uNorm[b + 1] * (1 - blend) + by * blend;
        const hz = uNorm[b + 2] * (1 - blend) + bz * blend;
        const hLen = Math.hypot(hx, hy, hz);
        if (hLen > 1e-8) {
          uNorm[b] = hx / hLen;
          uNorm[b + 1] = hy / hLen;
          uNorm[b + 2] = hz / hLen;
        }
      }
    }
  }

  const uAo = new Float32Array(uCount);
  for (let u = 0; u < uCount; u++) {
    const nb = adj[u];
    const b = u * 3;
    if (nb.length === 0) {
      uAo[u] = 1.0;
      continue;
    }
    let sx = 0, sy = 0, sz = 0;
    for (let k = 0; k < nb.length; k++) {
      const j = nb[k] * 3;
      sx += uPos[j];
      sy += uPos[j + 1];
      sz += uPos[j + 2];
    }
    const inv = 1 / nb.length;
    const dx = sx * inv - uPos[b];
    const dy = sy * inv - uPos[b + 1];
    const dz = sz * inv - uPos[b + 2];
    const concav = dx * uNorm[b] + dy * uNorm[b + 1] + dz * uNorm[b + 2];
    uAo[u] = Math.max(0.70, Math.min(1.08, 1.0 - concav * 105.0));
  }

  for (let i = 0; i < vertCount; i++) {
    const uid = weldId[i];
    const b = uid * 3;
    const len = Math.hypot(uNorm[b], uNorm[b + 1], uNorm[b + 2]);
    if (len > 1e-8) {
      worldNorm[i * 3] = uNorm[b];
      worldNorm[i * 3 + 1] = uNorm[b + 1];
      worldNorm[i * 3 + 2] = uNorm[b + 2];
    }
    worldAo[i] = uAo[uid];
  }

  return { worldPos, worldNorm, worldAo, indices, vertCount, triCount };
}

function sampleMeshContourRowsRaw(rawMesh, surfData, mobile, globalGrid) {
  const { worldPos, worldNorm, worldAo, indices, vertCount, triCount } = surfData;
  if (!worldPos || vertCount === 0 || triCount === 0) return [];
  if (rawMesh.suppressGlyphs) return [];

  const sizeScale = rawMesh.sizeScale || 1.0;
  const stepRow = (mobile ? 0.00245 : 0.00172) * sizeScale;
  const stepCol = (mobile ? 0.00220 : 0.00156) * sizeScale;
  const normalOffset = 0.00024;
  const minGap = stepCol * 0.80;
  const minGapSq = minGap * minGap;
  const effectiveGlobalGrid = rawMesh.isBone ? null : globalGrid;
  const globalGap = stepCol * 0.32;
  const globalGapSq = globalGap * globalGap;

  const vertColors = rawMesh.vertColorsU8;
  const fallbackRgb = rawMesh.fallbackRgb || [194, 72, 63];

  const getVert = (idx) => {
    const c3 = idx * 3;
    return {
      x: worldPos[c3],
      y: worldPos[c3 + 1],
      z: worldPos[c3 + 2],
      nx: worldNorm[c3],
      ny: worldNorm[c3 + 1],
      nz: worldNorm[c3 + 2],
      ao: worldAo ? worldAo[idx] : 1.0,
      r: vertColors ? vertColors[c3] / 255 : fallbackRgb[0] / 255,
      g: vertColors ? vertColors[c3 + 1] / 255 : fallbackRgb[1] / 255,
      b: vertColors ? vertColors[c3 + 2] / 255 : fallbackRgb[2] / 255,
    };
  };

  const intersectEdgeAxis = (pA, pB, planeVal, axis) => {
    const a = pA[axis] <= pB[axis] ? pA : pB;
    const b = pA[axis] <= pB[axis] ? pB : pA;
    const d = b[axis] - a[axis];
    if (d < 1e-8) return null;
    if (planeVal < a[axis] - 1e-7 || planeVal > b[axis] + 1e-7) return null;
    const t = Math.max(0, Math.min(1, (planeVal - a[axis]) / d));
    return {
      x: axis === "x" ? planeVal : a.x + (b.x - a.x) * t,
      y: axis === "y" ? planeVal : a.y + (b.y - a.y) * t,
      z: axis === "z" ? planeVal : a.z + (b.z - a.z) * t,
      nx: a.nx + (b.nx - a.nx) * t,
      ny: a.ny + (b.ny - a.ny) * t,
      nz: a.nz + (b.nz - a.nz) * t,
      ao: a.ao + (b.ao - a.ao) * t,
      r: a.r + (b.r - a.r) * t,
      g: a.g + (b.g - a.g) * t,
      b: a.b + (b.b - a.b) * t,
    };
  };

  const rowSegments = new Map();
  const capRowSegments = new Map();

  for (let t = 0; t < triCount; t++) {
    const i0 = indices ? indices[t * 3] : t * 3;
    const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
    const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;
    const A = getVert(i0);
    const B = getVert(i1);
    const C = getVert(i2);

    const e1x = B.x - A.x, e1y = B.y - A.y, e1z = B.z - A.z;
    const e2x = C.x - A.x, e2y = C.y - A.y, e2z = C.z - A.z;
    const cx = e1y * e2z - e1z * e2y;
    const cy = e1z * e2x - e1x * e2z;
    const cz = e1x * e2y - e1y * e2x;
    const area2 = Math.hypot(cx, cy, cz);
    const triNy = area2 > 1e-8 ? Math.abs(cy) / area2 : 0;

    if (triNy > 0.72) {
      const minZ = Math.min(A.z, B.z, C.z);
      const maxZ = Math.max(A.z, B.z, C.z);
      const rzMin = Math.ceil(minZ / stepRow);
      const rzMax = Math.floor(maxZ / stepRow);
      for (let rz = rzMin; rz <= rzMax; rz++) {
        const planeZ = rz * stepRow;
        const hits = [];
        const hAB = intersectEdgeAxis(A, B, planeZ, "z");
        const hBC = intersectEdgeAxis(B, C, planeZ, "z");
        const hCA = intersectEdgeAxis(C, A, planeZ, "z");
        if (hAB) hits.push(hAB);
        if (hBC) hits.push(hBC);
        if (hCA) hits.push(hCA);
        if (hits.length < 2) continue;

        let P0 = hits[0];
        let P1 = hits[1];
        if (hits.length > 2) {
          let bestD2 = -1;
          for (let a = 0; a < hits.length; a++) {
            for (let b = a + 1; b < hits.length; b++) {
              const d2 = (hits[a].x - hits[b].x) ** 2 + (hits[a].y - hits[b].y) ** 2;
              if (d2 > bestD2) {
                bestD2 = d2;
                P0 = hits[a];
                P1 = hits[b];
              }
            }
          }
        }
        const segLen = Math.hypot(P1.x - P0.x, P1.y - P0.y);
        if (segLen < 1e-6) continue;
        if (P1.x < P0.x) {
          const tmp = P0;
          P0 = P1;
          P1 = tmp;
        }
        let list = capRowSegments.get(rz);
        if (!list) {
          list = [];
          capRowSegments.set(rz, list);
        }
        list.push({ p0: P0, p1: P1, len: segLen });
      }
      continue;
    }

    const minY = Math.min(A.y, B.y, C.y);
    const maxY = Math.max(A.y, B.y, C.y);
    const rMin = Math.ceil(minY / stepRow);
    const rMax = Math.floor(maxY / stepRow);

    for (let r = rMin; r <= rMax; r++) {
      const planeY = r * stepRow;
      const hits = [];
      const hAB = intersectEdgeAxis(A, B, planeY, "y");
      const hBC = intersectEdgeAxis(B, C, planeY, "y");
      const hCA = intersectEdgeAxis(C, A, planeY, "y");
      if (hAB) hits.push(hAB);
      if (hBC) hits.push(hBC);
      if (hCA) hits.push(hCA);
      if (hits.length < 2) continue;

      let P0 = hits[0];
      let P1 = hits[1];
      if (hits.length > 2) {
        let bestD2 = -1;
        for (let a = 0; a < hits.length; a++) {
          for (let b = a + 1; b < hits.length; b++) {
            const d2 = (hits[a].x - hits[b].x) ** 2 + (hits[a].z - hits[b].z) ** 2;
            if (d2 > bestD2) {
              bestD2 = d2;
              P0 = hits[a];
              P1 = hits[b];
            }
          }
        }
      }

      const segLen = Math.hypot(P1.x - P0.x, P1.z - P0.z);
      if (segLen < 1e-6) continue;

      const avgNx = (P0.nx + P1.nx) * 0.5;
      const avgNz = (P0.nz + P1.nz) * 0.5;
      const dotRight = (P1.x - P0.x) * avgNz + (P1.z - P0.z) * -avgNx;
      if (dotRight < 0) {
        const tmp = P0;
        P0 = P1;
        P1 = tmp;
      }

      let list = rowSegments.get(r);
      if (!list) {
        list = [];
        rowSegments.set(r, list);
      }
      list.push({ p0: P0, p1: P1, len: segLen });
    }
  }

  const occupiedGrid = new Map();
  const points = [];

  const hasNearbyPoint = (gridMap, ox, oy, oz, gapSize, gapSq) => {
    const gx = Math.round(ox / gapSize);
    const gy = Math.round(oy / gapSize);
    const gz = Math.round(oz / gapSize);
    for (let dx = -1; dx <= 1; dx++) {
      const kx = (gx + dx + 4096) * 67108864;
      for (let dy = -1; dy <= 1; dy++) {
        const kxy = kx + (gy + dy + 4096) * 8192;
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = gridMap.get(kxy + (gz + dz + 4096));
          if (!bucket) continue;
          for (let k = 0; k < bucket.length; k += 3) {
            const qx = bucket[k] - ox;
            const qy = bucket[k + 1] - oy;
            const qz = bucket[k + 2] - oz;
            if (qx * qx + qy * qy + qz * qz < gapSq) return true;
          }
        }
      }
    }
    return false;
  };

  const insertIntoGrid = (gridMap, ox, oy, oz, gapSize) => {
    const gx = Math.round(ox / gapSize);
    const gy = Math.round(oy / gapSize);
    const gz = Math.round(oz / gapSize);
    const centerKey = (gx + 4096) * 67108864 + (gy + 4096) * 8192 + (gz + 4096);
    let centerBucket = gridMap.get(centerKey);
    if (!centerBucket) {
      centerBucket = [];
      gridMap.set(centerKey, centerBucket);
    }
    centerBucket.push(ox, oy, oz);
  };

  const pushPoint = (p, colIdx) => {
    const nl = Math.hypot(p.nx, p.ny, p.nz);
    if (nl < 1e-6) return false;
    const ux = p.nx / nl;
    const uy = p.ny / nl;
    const uz = p.nz / nl;
    const ox = p.x + ux * normalOffset;
    const oy = p.y + uy * normalOffset;
    const oz = p.z + uz * normalOffset;

    if (hasNearbyPoint(occupiedGrid, ox, oy, oz, minGap, minGapSq)) return false;
    if (effectiveGlobalGrid && hasNearbyPoint(effectiveGlobalGrid, ox, oy, oz, globalGap, globalGapSq)) {
      return false;
    }

    insertIntoGrid(occupiedGrid, ox, oy, oz, minGap);
    if (effectiveGlobalGrid) {
      insertIntoGrid(effectiveGlobalGrid, ox, oy, oz, globalGap);
    }

    points.push(
      ox,
      oy,
      oz,
      ux,
      uy,
      uz,
      p.ao !== undefined ? p.ao : 1.0,
      p.r,
      p.g,
      p.b,
      colIdx || 0
    );
    return true;
  };

  const stitchAndSampleRows = (segMap, keyFn, sortDesc = true) => {
    const sortedKeys = Array.from(segMap.keys()).sort((a, b) => (sortDesc ? b - a : a - b));
    for (let sIdx = 0; sIdx < sortedKeys.length; sIdx++) {
      const r = sortedKeys[sIdx];
      const segs = segMap.get(r);
      const nSeg = segs.length;
      if (nSeg === 0) continue;

      const outAdj = new Map();
      const inSet = new Set();
      for (let i = 0; i < nSeg; i++) {
        const sk = keyFn(segs[i].p0);
        const ek = keyFn(segs[i].p1);
        let arr = outAdj.get(sk);
        if (!arr) {
          arr = [];
          outAdj.set(sk, arr);
        }
        arr.push(i);
        inSet.add(ek);
      }

      const used = new Uint8Array(nSeg);
      const chains = [];

      const traceFrom = (startIdx) => {
        const chain = [];
        let cur = startIdx;
        while (cur !== -1 && !used[cur]) {
          used[cur] = 1;
          chain.push(segs[cur]);
          const ek = keyFn(segs[cur].p1);
          const nextList = outAdj.get(ek);
          let nextIdx = -1;
          if (nextList) {
            for (let j = 0; j < nextList.length; j++) {
              if (!used[nextList[j]]) {
                nextIdx = nextList[j];
                break;
              }
            }
          }
          cur = nextIdx;
        }
        if (chain.length > 0) chains.push(chain);
      };

      for (let i = 0; i < nSeg; i++) {
        if (!used[i] && !inSet.has(keyFn(segs[i].p0))) traceFrom(i);
      }
      for (let i = 0; i < nSeg; i++) {
        if (!used[i]) traceFrom(i);
      }

      let colCursor = (((r * 3) % 19) + 19) % 19;
      const rowPhase = ((((r * 0.381966011) % 1) + 1) % 1) * stepCol;
      for (let c = 0; c < chains.length; c++) {
        const chain = chains[c];
        let totalLen = 0;
        for (let k = 0; k < chain.length; k++) totalLen += chain[k].len;
        if (totalLen < stepCol * 1.45) continue;

        let segIdx = 0;
        let segStartDist = 0;
        const startD = rowPhase <= totalLen ? rowPhase : totalLen * 0.5;

        for (let d = startD; d <= totalLen + 1e-6; d += stepCol) {
          const targetD = Math.min(d, totalLen);
          while (segIdx < chain.length - 1 && segStartDist + chain[segIdx].len < targetD) {
            segStartDist += chain[segIdx].len;
            segIdx++;
          }
          const seg = chain[segIdx];
          const tLocal = seg.len > 1e-7 ? Math.max(0, Math.min(1, (targetD - segStartDist) / seg.len)) : 0;
          const a = seg.p0;
          const b = seg.p1;
          pushPoint(
            {
              x: a.x + (b.x - a.x) * tLocal,
              y: a.y + (b.y - a.y) * tLocal,
              z: a.z + (b.z - a.z) * tLocal,
              nx: a.nx + (b.nx - a.nx) * tLocal,
              ny: a.ny + (b.ny - a.ny) * tLocal,
              nz: a.nz + (b.nz - a.nz) * tLocal,
              ao: a.ao + (b.ao - a.ao) * tLocal,
              r: a.r + (b.r - a.r) * tLocal,
              g: a.g + (b.g - a.g) * tLocal,
              b: a.b + (b.b - a.b) * tLocal,
            },
            colCursor++
          );
        }
      }
    }
  };

  const ptKeyXZ = (p) => (Math.round(p.x * 2000) + 16384) * 32768 + (Math.round(p.z * 2000) + 16384);
  const ptKeyXY = (p) => (Math.round(p.x * 2000) + 16384) * 32768 + (Math.round(p.y * 2000) + 16384);

  stitchAndSampleRows(rowSegments, ptKeyXZ, true);
  stitchAndSampleRows(capRowSegments, ptKeyXY, false);

  if (points.length < 8 * 11) {
    const fallbackPts = [];
    for (let i = 0; i < vertCount; i++) {
      fallbackPts.push(getVert(i));
    }
    fallbackPts.sort((a, b) => (Math.abs(b.y - a.y) > stepRow ? b.y - a.y : a.x - b.x));
    for (let i = 0; i < fallbackPts.length; i++) {
      pushPoint(fallbackPts[i], i);
    }
  }

  return points;
}

self.onmessage = function (ev) {
  const data = ev.data || {};
  const { jobId, mobile, headCenter, cellSize, gridSize, charsCount, glyphAlphas, meshes } = data;

  try {
    const _t0 = performance.now();
    // 1. Off-thread 4-channel Multi-Scale SDF + Gaussian LOD Atlas
    const { atlasData, atlasDim } = buildSdfAtlasFromAlphas(glyphAlphas, charsCount, cellSize, gridSize);
    const _tAtlas = performance.now();
    self.postMessage({ type: "progress", jobId, pct: 52 });

    // 2. Priority-ordered geometry smoothing + contour-row sampling
    const globalGrid = new Map();
    const sortedOrder = meshes
      .map((m, idx) => ({ m, idx }))
      .sort((a, b) => a.m.priority - b.m.priority);

    const surfList = new Array(meshes.length);
    const sampledFlat = new Array(meshes.length);
    let totalTris = 0;
    let totalPoints = 0;
    let _extractMs = 0;
    let _sampleMs = 0;
    const totalMeshes = Math.max(1, sortedOrder.length);

    for (let s = 0; s < sortedOrder.length; s++) {
      const { m, idx } = sortedOrder[s];
      const _te0 = performance.now();
      const surf = extractMeshWorldDataRaw(m, headCenter);
      const _te1 = performance.now();
      _extractMs += _te1 - _te0;
      surfList[idx] = surf;
      totalTris += surf.triCount;

      const pts = sampleMeshContourRowsRaw(m, surf, mobile, m.isBone ? null : globalGrid);
      _sampleMs += performance.now() - _te1;
      sampledFlat[idx] = pts;
      totalPoints += Math.floor(pts.length / 11);

      if ((s & 7) === 7 || s === sortedOrder.length - 1) {
        const pct = 52 + ((s + 1) / totalMeshes) * 34;
        self.postMessage({ type: "progress", jobId, pct });
      }
    }
    const _tPack0 = performance.now();
    self.postMessage({ type: "progress", jobId, pct: 89 });

    // Mobile WKWebView stability guard: keep total points safely below GPU OOM ceiling while preserving uniform density
    const MAX_MOBILE_POINTS = 420000;
    const stride = mobile && totalPoints > MAX_MOBILE_POINTS ? Math.ceil(totalPoints / MAX_MOBILE_POINTS) : 1;
    if (stride > 1) {
      let cappedTotal = 0;
      for (let idx = 0; idx < sampledFlat.length; idx++) {
        const src = sampledFlat[idx];
        const count = Math.floor(src.length / 11);
        if (count <= 12) {
          cappedTotal += count;
          continue;
        }
        const kept = [];
        for (let i = 0; i < count; i += stride) {
          const base = i * 11;
          for (let k = 0; k < 11; k++) kept.push(src[base + k]);
        }
        sampledFlat[idx] = kept;
        cappedTotal += Math.floor(kept.length / 11);
      }
      totalPoints = cappedTotal;
    }

    // 3. Compact Typed-Array Packing (VRAM + IndexedDB friendly)
    const safePts = Math.max(1, totalPoints);
    const safeTris = Math.max(1, totalTris);

    const positions = new Float32Array(safePts * 3);
    const normalsI8 = new Int8Array(safePts * 3);
    const colorsU8 = new Uint8Array(safePts * 3);
    const charIdxU16 = new Uint16Array(safePts * 3);
    const meshMetaU8 = new Uint8Array(safePts * 4);
    const aoU8 = new Uint8Array(safePts);
    const flowColU16 = new Uint16Array(safePts);

    const occPositions = new Float32Array(safeTris * 9);
    const occNormalsI8 = new Int8Array(safeTris * 9);
    const occMeshIdsU16 = new Uint16Array(safeTris * 3);

    const pointOffsets = new Uint32Array(meshes.length);
    const pointCounts = new Uint32Array(meshes.length);

    let ptCursor = 0;
    let occTriCursor = 0;

    for (let mIdx = 0; mIdx < meshes.length; mIdx++) {
      const m = meshes[mIdx];
      const sd = surfList[mIdx];
      if (sd && sd.worldPos && sd.triCount > 0) {
        const { worldPos, worldNorm, indices, triCount } = sd;
        for (let t = 0; t < triCount; t++) {
          const i0 = indices ? indices[t * 3] : t * 3;
          const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
          const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;

          const pBase = occTriCursor * 9;
          occPositions[pBase] = worldPos[i0 * 3];
          occPositions[pBase + 1] = worldPos[i0 * 3 + 1];
          occPositions[pBase + 2] = worldPos[i0 * 3 + 2];
          occPositions[pBase + 3] = worldPos[i1 * 3];
          occPositions[pBase + 4] = worldPos[i1 * 3 + 1];
          occPositions[pBase + 5] = worldPos[i1 * 3 + 2];
          occPositions[pBase + 6] = worldPos[i2 * 3];
          occPositions[pBase + 7] = worldPos[i2 * 3 + 1];
          occPositions[pBase + 8] = worldPos[i2 * 3 + 2];

          if (worldNorm) {
            occNormalsI8[pBase] = Math.round(Math.max(-1, Math.min(1, worldNorm[i0 * 3])) * 127);
            occNormalsI8[pBase + 1] = Math.round(Math.max(-1, Math.min(1, worldNorm[i0 * 3 + 1])) * 127);
            occNormalsI8[pBase + 2] = Math.round(Math.max(-1, Math.min(1, worldNorm[i0 * 3 + 2])) * 127);
            occNormalsI8[pBase + 3] = Math.round(Math.max(-1, Math.min(1, worldNorm[i1 * 3])) * 127);
            occNormalsI8[pBase + 4] = Math.round(Math.max(-1, Math.min(1, worldNorm[i1 * 3 + 1])) * 127);
            occNormalsI8[pBase + 5] = Math.round(Math.max(-1, Math.min(1, worldNorm[i1 * 3 + 2])) * 127);
            occNormalsI8[pBase + 6] = Math.round(Math.max(-1, Math.min(1, worldNorm[i2 * 3])) * 127);
            occNormalsI8[pBase + 7] = Math.round(Math.max(-1, Math.min(1, worldNorm[i2 * 3 + 1])) * 127);
            occNormalsI8[pBase + 8] = Math.round(Math.max(-1, Math.min(1, worldNorm[i2 * 3 + 2])) * 127);
          } else {
            occNormalsI8[pBase + 1] = 127;
            occNormalsI8[pBase + 4] = 127;
            occNormalsI8[pBase + 7] = 127;
          }

          const idBase = occTriCursor * 3;
          occMeshIdsU16[idBase] = mIdx;
          occMeshIdsU16[idBase + 1] = mIdx;
          occMeshIdsU16[idBase + 2] = mIdx;
          occTriCursor++;
        }
      }
      surfList[mIdx] = null;

      const pts = sampledFlat[mIdx] || [];
      const ptCount = Math.floor(pts.length / 11);
      pointOffsets[mIdx] = ptCursor;
      pointCounts[mIdx] = ptCount;

      const isBoneByte = m.isBone ? 255 : 0;
      const toneByte = Math.round(Math.max(0, Math.min(1, m.toneScale !== undefined ? m.toneScale : 1.0)) * 255);
      const sizeByte = Math.round(Math.max(0, Math.min(1, m.sizeScale !== undefined ? m.sizeScale : 1.0)) * 255);
      const sanitizeIdxArr = (src) => {
        if (!Array.isArray(src)) return [1];
        const clean = src.filter((v) => typeof v === "number" && v > 0);
        return clean.length ? clean : [1];
      };
      const koArr = sanitizeIdxArr(m.koIdx);
      const hanjaArr = sanitizeIdxArr(m.hanjaIdx);
      const engArr = sanitizeIdxArr(m.engIdx);

      for (let i = 0; i < ptCount; i++) {
        const sOff = i * 11;
        const gIdx = ptCursor + i;
        const i3 = gIdx * 3;

        positions[i3] = pts[sOff];
        positions[i3 + 1] = pts[sOff + 1];
        positions[i3 + 2] = pts[sOff + 2];

        normalsI8[i3] = Math.round(Math.max(-1, Math.min(1, pts[sOff + 3])) * 127);
        normalsI8[i3 + 1] = Math.round(Math.max(-1, Math.min(1, pts[sOff + 4])) * 127);
        normalsI8[i3 + 2] = Math.round(Math.max(-1, Math.min(1, pts[sOff + 5])) * 127);

        aoU8[gIdx] = Math.round(Math.max(0, Math.min(1, pts[sOff + 6] / 1.5)) * 255);

        colorsU8[i3] = Math.round(Math.max(0, Math.min(1, pts[sOff + 7])) * 255);
        colorsU8[i3 + 1] = Math.round(Math.max(0, Math.min(1, pts[sOff + 8])) * 255);
        colorsU8[i3 + 2] = Math.round(Math.max(0, Math.min(1, pts[sOff + 9])) * 255);

        const colIdx = pts[sOff + 10] | 0;
        charIdxU16[i3] = koArr[colIdx % koArr.length];
        charIdxU16[i3 + 1] = hanjaArr[colIdx % hanjaArr.length];
        charIdxU16[i3 + 2] = engArr[colIdx % engArr.length];
        flowColU16[gIdx] = colIdx & 65535;

        const i4 = gIdx * 4;
        meshMetaU8[i4] = mIdx & 255;
        meshMetaU8[i4 + 1] = isBoneByte;
        meshMetaU8[i4 + 2] = toneByte;
        meshMetaU8[i4 + 3] = sizeByte;
      }
      ptCursor += ptCount;
      sampledFlat[mIdx] = null;
    }

    const finalPositions = ptCursor === safePts ? positions : positions.slice(0, ptCursor * 3);
    const finalNormalsI8 = ptCursor === safePts ? normalsI8 : normalsI8.slice(0, ptCursor * 3);
    const finalColorsU8 = ptCursor === safePts ? colorsU8 : colorsU8.slice(0, ptCursor * 3);
    const finalCharIdxU16 = ptCursor === safePts ? charIdxU16 : charIdxU16.slice(0, ptCursor * 3);
    const finalMeshMetaU8 = ptCursor === safePts ? meshMetaU8 : meshMetaU8.slice(0, ptCursor * 4);
    const finalAoU8 = ptCursor === safePts ? aoU8 : aoU8.slice(0, ptCursor);
    const finalFlowColU16 = ptCursor === safePts ? flowColU16 : flowColU16.slice(0, ptCursor);

    const finalOccPos = occTriCursor === safeTris ? occPositions : occPositions.slice(0, occTriCursor * 9);
    const finalOccNorm = occTriCursor === safeTris ? occNormalsI8 : occNormalsI8.slice(0, occTriCursor * 9);
    const finalOccIds = occTriCursor === safeTris ? occMeshIdsU16 : occMeshIdsU16.slice(0, occTriCursor * 3);

    const _tEnd = performance.now();
    self.postMessage(
      {
        jobId,
        timings: {
          atlasMs: Math.round(_tAtlas - _t0),
          extractMs: Math.round(_extractMs),
          sampleMs: Math.round(_sampleMs),
          packMs: Math.round(_tEnd - _tPack0),
          totalMs: Math.round(_tEnd - _t0),
        },
        atlasDim,
        atlasData,
        totalPoints: ptCursor,
        totalTris: occTriCursor,
        positions: finalPositions,
        normalsI8: finalNormalsI8,
        colorsU8: finalColorsU8,
        charIdxU16: finalCharIdxU16,
        meshMetaU8: finalMeshMetaU8,
        aoU8: finalAoU8,
        flowColU16: finalFlowColU16,
        occPositions: finalOccPos,
        occNormalsI8: finalOccNorm,
        occMeshIdsU16: finalOccIds,
        pointOffsets,
        pointCounts,
      },
      [
        atlasData.buffer,
        finalPositions.buffer,
        finalNormalsI8.buffer,
        finalColorsU8.buffer,
        finalCharIdxU16.buffer,
        finalMeshMetaU8.buffer,
        finalAoU8.buffer,
        finalFlowColU16.buffer,
        finalOccPos.buffer,
        finalOccNorm.buffer,
        finalOccIds.buffer,
        pointOffsets.buffer,
        pointCounts.buffer,
      ]
    );
  } catch (err) {
    self.postMessage({ jobId, error: String(err && err.message ? err.message : err) });
  }
};
