import { writeFileSync } from 'fs';
import * as THREE from 'three';

/** Write a binary STL (80B header, u32 count, then 50B per triangle: normal+3 verts+attr). */
export function exportBinarySTL(root: THREE.Object3D, outputPath: string): void {
  const meshes: THREE.Mesh[] = [];
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) meshes.push(obj as THREE.Mesh);
  });

  let triCount = 0;
  for (const m of meshes) {
    const g = m.geometry as THREE.BufferGeometry;
    if (!g) continue;
    if (g.index) triCount += g.index.count / 3;
    else if (g.attributes.position) triCount += g.attributes.position.count / 3;
  }

  const buf = Buffer.alloc(80 + 4 + triCount * 50);
  buf.write('three-stl-exporter', 0, 'ascii');
  buf.writeUInt32LE(triCount, 80);

  let offset = 84;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (const mesh of meshes) {
    const geom = mesh.geometry as THREE.BufferGeometry;
    if (!geom?.attributes.position) continue;
    const pos = geom.attributes.position;
    const idx = geom.index;
    const matrix = mesh.matrixWorld;
    const count = idx ? idx.count : pos.count;

    for (let i = 0; i < count; i += 3) {
      const i1 = idx ? idx.getX(i) : i;
      const i2 = idx ? idx.getX(i + 1) : i + 1;
      const i3 = idx ? idx.getX(i + 2) : i + 2;
      a.fromBufferAttribute(pos, i1).applyMatrix4(matrix);
      b.fromBufferAttribute(pos, i2).applyMatrix4(matrix);
      c.fromBufferAttribute(pos, i3).applyMatrix4(matrix);
      cb.subVectors(c, b);
      ab.subVectors(a, b);
      normal.crossVectors(cb, ab).normalize();
      if (!isFinite(normal.x)) normal.set(0, 0, 0);

      buf.writeFloatLE(normal.x, offset); buf.writeFloatLE(normal.y, offset + 4); buf.writeFloatLE(normal.z, offset + 8);
      buf.writeFloatLE(a.x, offset + 12); buf.writeFloatLE(a.y, offset + 16); buf.writeFloatLE(a.z, offset + 20);
      buf.writeFloatLE(b.x, offset + 24); buf.writeFloatLE(b.y, offset + 28); buf.writeFloatLE(b.z, offset + 32);
      buf.writeFloatLE(c.x, offset + 36); buf.writeFloatLE(c.y, offset + 40); buf.writeFloatLE(c.z, offset + 44);
      buf.writeUInt16LE(0, offset + 48);
      offset += 50;
    }
  }

  writeFileSync(outputPath, buf);
}
