// =========================================================
// <anatomical boy> WEB WORKER — OFF-THREAD 4-CHANNEL SDF ATLAS
// + TAUBIN / LAPLACIAN SCULPTURAL SMOOTHING + MERGED MESH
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

function gaussianBlur2d(src, dst, tmp, size, radius, sigma) {
  const kLen = radius * 2 + 1;
  const kernel = new Float32Array(kLen);
  let kSum = 0;
  const twoSig2 = 2 * sigma * sigma;
  for (let i = -radius; i <= radius; i++) {
    const w = Math.exp(-(i * i) / twoSig2);
    kernel[i + radius] = w;
    kSum += w;
  }
  for (let i = 0; i < kLen; i++) kernel[i] /= kSum;

  for (let y = 0; y < size; y++) {
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        const sx = x + k < 0 ? 0 : x + k >= size ? size - 1 : x + k;
        acc += src[rowOff + sx] * kernel[k + radius];
      }
      tmp[rowOff + x] = acc;
    }
  }
  for (let y = 0; y < size; y++) {
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        const sy = y + k < 0 ? 0 : y + k >= size ? size - 1 : y + k;
        acc += tmp[sy * size + x] * kernel[k + radius];
      }
      dst[rowOff + x] = acc;
    }
  }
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
    gaussianBlur2d(alphaBuf, softInk, blurTmp, cellSize, 3, 1.6);
    gaussianBlur2d(alphaBuf, farMass, blurTmp, cellSize, 7, 3.5);

    const avgInk = sumAlpha / cellPx;
    const avgInkByte = Math.round(Math.max(0.25, Math.min(1.0, avgInk * 3.2)) * 255);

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
        atlasData[outIdx + 1] = Math.round(Math.min(1, softInk[k] * 1.18) * 255);
        atlasData[outIdx + 2] = Math.round(Math.min(1, farMass[k] * 1.55) * 255);
        atlasData[outIdx + 3] = avgInkByte;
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

  const taubinPasses = rawMesh.isHead ? 4 : 2;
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
      uPos[b + 2] -= 0.0018 * fwd;
    }
  }

  for (let i = 0; i < vertCount; i++) {
    const b = weldId[i] * 3;
    worldPos[i * 3] = uPos[b];
    worldPos[i * 3 + 1] = uPos[b + 1];
    worldPos[i * 3 + 2] = uPos[b + 2];
  }

  const uNormNext = new Float32Array(uCount * 3);
  const normPasses = rawMesh.isHead ? 8 : 3;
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
    const blend = rawMesh.isFacialMuscle ? 0.48 : 0.28;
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

self.onmessage = function (ev) {
  const data = ev.data || {};
  const { jobId, headCenter, cellSize, gridSize, charsCount, glyphAlphas, meshes } = data;

  try {
    // 1. Off-thread 4-channel Multi-Scale SDF + Optical Ink Mass Atlas
    const { atlasData, atlasDim } = buildSdfAtlasFromAlphas(glyphAlphas, charsCount, cellSize, gridSize);

    // 2. Smooth each visible anatomical mesh with Taubin/Laplacian/AO & count triangles
    const surfList = new Array(meshes.length);
    let totalTris = 0;

    for (let mIdx = 0; mIdx < meshes.length; mIdx++) {
      const m = meshes[mIdx];
      if (m.suppressGlyphs) {
        surfList[mIdx] = null;
        continue;
      }
      const surf = extractMeshWorldDataRaw(m, headCenter);
      surfList[mIdx] = surf;
      totalTris += surf.triCount;
    }

    // 3. Pack single merged solid-surface triangle geometry with compact attributes
    const safeTris = Math.max(1, totalTris);
    const positions = new Float32Array(safeTris * 9);
    const normalsI8 = new Int8Array(safeTris * 9);
    const colorsU8 = new Uint8Array(safeTris * 9);
    const meshMetaU8 = new Uint8Array(safeTris * 12);
    const aoU8 = new Uint8Array(safeTris * 3);

    let triCursor = 0;

    for (let mIdx = 0; mIdx < meshes.length; mIdx++) {
      const m = meshes[mIdx];
      const sd = surfList[mIdx];
      if (!sd || !sd.worldPos || sd.triCount === 0) continue;

      const { worldPos, worldNorm, worldAo, indices, triCount } = sd;
      const vertColors = m.vertColorsU8;
      const fallbackRgb = m.fallbackRgb || [194, 72, 63];
      const isBoneByte = m.isBone ? 255 : 0;
      const toneByte = Math.round(Math.max(0, Math.min(1, m.toneScale !== undefined ? m.toneScale : 1.0)) * 255);
      const isHeadByte = m.isHead ? 255 : 0;

      for (let t = 0; t < triCount; t++) {
        const i0 = indices ? indices[t * 3] : t * 3;
        const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
        const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;

        const vIdx = [i0, i1, i2];
        const pBase = triCursor * 9;
        const mBase = triCursor * 12;
        const aBase = triCursor * 3;

        for (let k = 0; k < 3; k++) {
          const vi = vIdx[k];
          const v3 = vi * 3;
          const p3 = pBase + k * 3;
          const m4 = mBase + k * 4;

          positions[p3] = worldPos[v3];
          positions[p3 + 1] = worldPos[v3 + 1];
          positions[p3 + 2] = worldPos[v3 + 2];

          if (worldNorm) {
            normalsI8[p3] = Math.round(Math.max(-1, Math.min(1, worldNorm[v3])) * 127);
            normalsI8[p3 + 1] = Math.round(Math.max(-1, Math.min(1, worldNorm[v3 + 1])) * 127);
            normalsI8[p3 + 2] = Math.round(Math.max(-1, Math.min(1, worldNorm[v3 + 2])) * 127);
          } else {
            normalsI8[p3 + 1] = 127;
          }

          colorsU8[p3] = vertColors ? vertColors[v3] : fallbackRgb[0];
          colorsU8[p3 + 1] = vertColors ? vertColors[v3 + 1] : fallbackRgb[1];
          colorsU8[p3 + 2] = vertColors ? vertColors[v3 + 2] : fallbackRgb[2];

          meshMetaU8[m4] = mIdx & 255;
          meshMetaU8[m4 + 1] = isBoneByte;
          meshMetaU8[m4 + 2] = toneByte;
          meshMetaU8[m4 + 3] = isHeadByte;

          const aoVal = worldAo ? worldAo[vi] : 1.0;
          aoU8[aBase + k] = Math.round(Math.max(0, Math.min(1, aoVal / 1.5)) * 255);
        }

        triCursor++;
      }
      surfList[mIdx] = null;
    }

    const finalPos = triCursor === safeTris ? positions : positions.slice(0, triCursor * 9);
    const finalNorm = triCursor === safeTris ? normalsI8 : normalsI8.slice(0, triCursor * 9);
    const finalCol = triCursor === safeTris ? colorsU8 : colorsU8.slice(0, triCursor * 9);
    const finalMeta = triCursor === safeTris ? meshMetaU8 : meshMetaU8.slice(0, triCursor * 12);
    const finalAo = triCursor === safeTris ? aoU8 : aoU8.slice(0, triCursor * 3);

    self.postMessage(
      {
        jobId,
        atlasDim,
        atlasData,
        totalTris: triCursor,
        positions: finalPos,
        normalsI8: finalNorm,
        colorsU8: finalCol,
        meshMetaU8: finalMeta,
        aoU8: finalAo,
      },
      [
        atlasData.buffer,
        finalPos.buffer,
        finalNorm.buffer,
        finalCol.buffer,
        finalMeta.buffer,
        finalAo.buffer,
      ]
    );
  } catch (err) {
    self.postMessage({ jobId, error: String(err && err.message ? err.message : err) });
  }
};
