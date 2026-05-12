import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'fs';
import { join } from 'path';
import { loadGlbAsGroup } from '../src/three/loadGlb';
import { exportBinarySTL } from '../src/three/exportStl';

const TMP = join(__dirname, '.tmp');

/** Minimal 1-triangle GLB. */
function buildTriangleGlb(): Buffer {
  const positions = new Float32Array([
    0, 0, 0,
    1, 0, 0,
    0, 1, 0,
  ]);
  const indices = new Uint16Array([0, 1, 2]);

  const posBytes = Buffer.from(positions.buffer);
  const idxBytes = Buffer.from(indices.buffer);
  // 4-byte align
  const idxPadded = idxBytes.length % 4 === 0
    ? idxBytes
    : Buffer.concat([idxBytes, Buffer.alloc(4 - (idxBytes.length % 4))]);
  const bin = Buffer.concat([posBytes, idxPadded]);

  const json = {
    asset: { version: '2.0' },
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBytes.length },
      { buffer: 0, byteOffset: posBytes.length, byteLength: idxBytes.length },
    ],
    buffers: [{ byteLength: bin.length }],
  };
  const jsonStr = JSON.stringify(json);
  const jsonPad = (4 - (jsonStr.length % 4)) % 4;
  const jsonBuf = Buffer.from(jsonStr + ' '.repeat(jsonPad), 'utf8');

  const total = 12 + 8 + jsonBuf.length + 8 + bin.length;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonBuf.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonBuf.copy(out, 20);
  out.writeUInt32LE(bin.length, 20 + jsonBuf.length);
  out.writeUInt32LE(0x004e4942, 24 + jsonBuf.length);
  bin.copy(out, 28 + jsonBuf.length);
  return out;
}

describe('STL conversion', () => {
  beforeAll(() => mkdirSync(TMP, { recursive: true }));
  afterAll(() => { if (existsSync(TMP)) rmSync(TMP, { recursive: true, force: true }); });

  it('loads a GLB triangle and writes a binary STL', () => {
    const glbPath = join(TMP, 'tri.glb');
    const stlPath = join(TMP, 'tri.stl');
    writeFileSync(glbPath, buildTriangleGlb());

    const group = loadGlbAsGroup(glbPath);
    exportBinarySTL(group, stlPath);

    const stl = readFileSync(stlPath);
    // 80 + 4 + 50 = 134
    expect(stl.length).toBeGreaterThanOrEqual(134);
    expect(stl.readUInt32LE(80)).toBe(1);
  });
});
