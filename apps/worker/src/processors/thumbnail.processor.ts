import { createWriteStream } from 'fs';
import { PNG } from 'pngjs';
import * as THREE from 'three';
import { PrismaClient } from '@prisma/client';
import { loadGlbAsGroup } from '../three/loadGlb';
import { publicUriToAbsolute, thumbnailPath, toPublicUri } from '../storage';

const WIDTH = 512;
const HEIGHT = 512;

/** CPU rasterizer (z-buffer + shading) → PNG thumbnail from fixed iso camera. No GL. */
function renderThumbnail(root: THREE.Object3D, outPath: string): Promise<void> {
  root.updateMatrixWorld(true);

  // World-space AABB.
  const bbox = new THREE.Box3();
  let any = false;
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    const geomBox = new THREE.Box3().setFromBufferAttribute(
      m.geometry.attributes.position as THREE.BufferAttribute,
    );
    geomBox.applyMatrix4(m.matrixWorld);
    bbox.union(geomBox);
    any = true;
  });
  if (!any) bbox.set(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));

  const center = bbox.getCenter(new THREE.Vector3());
  const size = bbox.getSize(new THREE.Vector3());
  const radius = Math.max(size.x, size.y, size.z) || 1;

  // Camera dir (1,1,1) → center.
  const camDir = new THREE.Vector3(1, 1, 1).normalize();
  const camPos = center.clone().addScaledVector(camDir, radius * 3);
  const view = new THREE.Matrix4().lookAt(camPos, center, new THREE.Vector3(0, 1, 0));
  view.setPosition(camPos);
  const viewInv = view.clone().invert();

  // Ortho projection fit to radius*margin.
  const halfExtent = radius * 1.1;

  const png = new PNG({ width: WIDTH, height: HEIGHT });
  // Background.
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = 245;     // R
    png.data[i + 1] = 247; // G
    png.data[i + 2] = 250; // B
    png.data[i + 3] = 255; // A
  }
  const zbuf = new Float32Array(WIDTH * HEIGHT).fill(Infinity);

  // 2 directional + ambient.
  const keyLight = new THREE.Vector3(0.5, 1, 0.7).normalize();
  const fillLight = new THREE.Vector3(-0.6, 0.3, -0.4).normalize();
  const ambient = 0.35;

  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const triNormal = new THREE.Vector3();

  function project(v: THREE.Vector3, out: { x: number; y: number; z: number }) {
    const local = v.clone().applyMatrix4(viewInv);
    // Camera space: origin, looks -Z.
    out.x = ((local.x / halfExtent) * 0.5 + 0.5) * WIDTH;
    out.y = (1 - ((local.y / halfExtent) * 0.5 + 0.5)) * HEIGHT;
    out.z = -local.z; // depth
  }

  const pA = { x: 0, y: 0, z: 0 };
  const pB = { x: 0, y: 0, z: 0 };
  const pC = { x: 0, y: 0, z: 0 };

  // Per-mesh fallback palette.
  const palette: Array<[number, number, number]> = [
    [0.85, 0.34, 0.36],
    [0.36, 0.65, 0.86],
    [0.55, 0.78, 0.43],
    [0.94, 0.76, 0.32],
    [0.69, 0.49, 0.85],
    [0.40, 0.78, 0.74],
    [0.92, 0.55, 0.30],
    [0.55, 0.55, 0.62],
  ];
  let meshIndex = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geom = mesh.geometry as THREE.BufferGeometry;
    const pos = geom.attributes.position;
    const colorAttr = geom.attributes.color as THREE.BufferAttribute | undefined;
    const idx = geom.index;
    if (!pos) return;
    const triCount = idx ? idx.count / 3 : pos.count / 3;
    const matrix = mesh.matrixWorld;

    const baseColor = (mesh.userData?.baseColor as [number, number, number, number] | undefined) ?? null;
    let meshR: number;
    let meshG: number;
    let meshB: number;
    if (baseColor && (baseColor[0] !== 1 || baseColor[1] !== 1 || baseColor[2] !== 1)) {
      meshR = baseColor[0];
      meshG = baseColor[1];
      meshB = baseColor[2];
    } else if (colorAttr) {
      // Vertex colors override; mesh tint = white.
      meshR = 1;
      meshG = 1;
      meshB = 1;
    } else {
      const fallback = palette[meshIndex % palette.length];
      meshR = fallback[0];
      meshG = fallback[1];
      meshB = fallback[2];
    }
    meshIndex++;

    for (let t = 0; t < triCount; t++) {
      const i1 = idx ? idx.getX(t * 3) : t * 3;
      const i2 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i3 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      va.fromBufferAttribute(pos, i1).applyMatrix4(matrix);
      vb.fromBufferAttribute(pos, i2).applyMatrix4(matrix);
      vc.fromBufferAttribute(pos, i3).applyMatrix4(matrix);

      ab.subVectors(vb, va);
      ac.subVectors(vc, va);
      triNormal.crossVectors(ab, ac).normalize();
      const keyN = Math.max(0, triNormal.dot(keyLight));
      const fillN = Math.max(0, triNormal.dot(fillLight));
      const shade = Math.min(1, ambient + 0.85 * keyN + 0.25 * fillN);

      let cAr = meshR, cAg = meshG, cAb = meshB;
      let cBr = meshR, cBg = meshG, cBb = meshB;
      let cCr = meshR, cCg = meshG, cCb = meshB;
      if (colorAttr) {
        cAr = colorAttr.getX(i1); cAg = colorAttr.getY(i1); cAb = colorAttr.getZ(i1);
        cBr = colorAttr.getX(i2); cBg = colorAttr.getY(i2); cBb = colorAttr.getZ(i2);
        cCr = colorAttr.getX(i3); cCg = colorAttr.getY(i3); cCb = colorAttr.getZ(i3);
      }

      project(va, pA);
      project(vb, pB);
      project(vc, pC);
      rasterizeTriangle(
        png.data, zbuf,
        pA, pB, pC,
        cAr, cAg, cAb,
        cBr, cBg, cBb,
        cCr, cCg, cCb,
        shade,
      );
    }
  });

  return new Promise<void>((resolve, reject) => {
    const out = createWriteStream(outPath);
    png.pack().pipe(out);
    out.on('finish', () => resolve());
    out.on('error', reject);
  });
}

function rasterizeTriangle(
  data: Buffer,
  zbuf: Float32Array,
  p0: { x: number; y: number; z: number },
  p1: { x: number; y: number; z: number },
  p2: { x: number; y: number; z: number },
  c0r: number, c0g: number, c0b: number,
  c1r: number, c1g: number, c1b: number,
  c2r: number, c2g: number, c2b: number,
  shade: number,
) {
  const minX = Math.max(0, Math.floor(Math.min(p0.x, p1.x, p2.x)));
  const maxX = Math.min(WIDTH - 1, Math.ceil(Math.max(p0.x, p1.x, p2.x)));
  const minY = Math.max(0, Math.floor(Math.min(p0.y, p1.y, p2.y)));
  const maxY = Math.min(HEIGHT - 1, Math.ceil(Math.max(p0.y, p1.y, p2.y)));
  if (maxX < minX || maxY < minY) return;

  const denom = (p1.y - p2.y) * (p0.x - p2.x) + (p2.x - p1.x) * (p0.y - p2.y);
  if (Math.abs(denom) < 1e-8) return;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const w0 = ((p1.y - p2.y) * (x - p2.x) + (p2.x - p1.x) * (y - p2.y)) / denom;
      const w1 = ((p2.y - p0.y) * (x - p2.x) + (p0.x - p2.x) * (y - p2.y)) / denom;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const z = w0 * p0.z + w1 * p1.z + w2 * p2.z;
      const idx = y * WIDTH + x;
      if (z < zbuf[idx]) {
        zbuf[idx] = z;
        // Barycentric color + sRGB gamma.
        const r = (w0 * c0r + w1 * c1r + w2 * c2r) * shade;
        const g = (w0 * c0g + w1 * c1g + w2 * c2g) * shade;
        const b = (w0 * c0b + w1 * c1b + w2 * c2b) * shade;
        const di = idx * 4;
        data[di] = Math.max(0, Math.min(255, Math.round(Math.pow(r, 1 / 2.2) * 255)));
        data[di + 1] = Math.max(0, Math.min(255, Math.round(Math.pow(g, 1 / 2.2) * 255)));
        data[di + 2] = Math.max(0, Math.min(255, Math.round(Math.pow(b, 1 / 2.2) * 255)));
        data[di + 3] = 255;
      }
    }
  }
}

export async function processThumbnailJob(prisma: PrismaClient, modelId: string): Promise<string> {
  const model = await prisma.model.findUnique({ where: { id: modelId } });
  if (!model) throw new Error(`Model ${modelId} not found`);
  const glbPath = publicUriToAbsolute(model.fileUri);
  const outPath = thumbnailPath(modelId);

  if ((process.env.THUMBNAIL_RENDERER ?? '').toLowerCase() === 'puppeteer') {
    // require (not dynamic import) so ts-node dev resolves .ts and node prod resolves .js.
    const { renderThumbnailWithPuppeteer } = require('./thumbnail.puppeteer') as typeof import('./thumbnail.puppeteer');
    await renderThumbnailWithPuppeteer(glbPath, outPath);
    return toPublicUri(outPath);
  }

  const group = loadGlbAsGroup(glbPath);
  await renderThumbnail(group, outPath);
  return toPublicUri(outPath);
}
