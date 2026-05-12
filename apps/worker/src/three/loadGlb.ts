import { readFileSync } from 'fs';
import * as THREE from 'three';

/** Minimal GLB parser → THREE.Group of triangle meshes. Avoids GLTFLoader (browser deps). */

interface GLTFAccessor {
  bufferView: number;
  componentType: number;
  count: number;
  type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4' | 'MAT4';
  byteOffset?: number;
}
interface GLTFBufferView {
  buffer: number;
  byteLength: number;
  byteOffset?: number;
}
interface GLTFPrimitive {
  attributes: Record<string, number>;
  indices?: number;
  mode?: number; // 4 = TRIANGLES (default)
  material?: number;
}
interface GLTFMesh { primitives: GLTFPrimitive[] }
interface GLTFNode {
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: [number, number, number];
  rotation?: [number, number, number, number];
  scale?: [number, number, number];
}
interface GLTFScene { nodes?: number[] }
interface GLTFMaterial {
  pbrMetallicRoughness?: {
    baseColorFactor?: [number, number, number, number];
  };
}
interface GLTF {
  accessors: GLTFAccessor[];
  bufferViews: GLTFBufferView[];
  meshes: GLTFMesh[];
  nodes?: GLTFNode[];
  scenes?: GLTFScene[];
  scene?: number;
  materials?: GLTFMaterial[];
}

const COMPONENT_BYTES: Record<number, number> = {
  5120: 1, // BYTE
  5121: 1, // UNSIGNED_BYTE
  5122: 2, // SHORT
  5123: 2, // UNSIGNED_SHORT
  5125: 4, // UNSIGNED_INT
  5126: 4, // FLOAT
};
const TYPE_COMPONENTS: Record<string, number> = {
  SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16,
};

function readTypedArray(
  binary: Buffer,
  bufferViews: GLTFBufferView[],
  accessor: GLTFAccessor,
): Float32Array | Uint32Array | Uint16Array | Uint8Array {
  const view = bufferViews[accessor.bufferView];
  const offset = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const components = TYPE_COMPONENTS[accessor.type];
  const compBytes = COMPONENT_BYTES[accessor.componentType];
  if (!components || !compBytes) {
    throw new Error(`Unsupported accessor: type=${accessor.type} ct=${accessor.componentType}`);
  }
  const length = accessor.count * components;
  const ab = binary.buffer.slice(
    binary.byteOffset + offset,
    binary.byteOffset + offset + length * compBytes,
  );
  switch (accessor.componentType) {
    case 5126: return new Float32Array(ab);
    case 5125: return new Uint32Array(ab);
    case 5123: return new Uint16Array(ab);
    case 5121: return new Uint8Array(ab);
    default: throw new Error(`Unhandled componentType ${accessor.componentType}`);
  }
}

export function loadGlbAsGroup(path: string): THREE.Group {
  const data = readFileSync(path);
  if (data.readUInt32LE(0) !== 0x46546c67) throw new Error('Not a GLB file');
  if (data.readUInt32LE(4) !== 2) throw new Error('Unsupported GLB version');

  let cursor = 12;
  let json: GLTF | null = null;
  let binary: Buffer | null = null;
  while (cursor < data.length) {
    const chunkLen = data.readUInt32LE(cursor);
    const chunkType = data.readUInt32LE(cursor + 4);
    const chunkData = data.subarray(cursor + 8, cursor + 8 + chunkLen);
    if (chunkType === 0x4e4f534a /* JSON */) {
      json = JSON.parse(chunkData.toString('utf8')) as GLTF;
    } else if (chunkType === 0x004e4942 /* BIN */) {
      binary = chunkData;
    }
    cursor += 8 + chunkLen;
  }
  if (!json) throw new Error('GLB missing JSON chunk');
  if (!binary) throw new Error('GLB missing BIN chunk');

  const group = new THREE.Group();
  const sceneIdx = json.scene ?? 0;
  const scene = json.scenes?.[sceneIdx];
  const roots = scene?.nodes ?? (json.nodes ? json.nodes.map((_, i) => i) : []);

  const visitNode = (nodeIdx: number, parentMatrix: THREE.Matrix4) => {
    const node = json!.nodes![nodeIdx];
    const local = new THREE.Matrix4();
    if (node.matrix) {
      local.fromArray(node.matrix);
    } else {
      const t = node.translation ?? [0, 0, 0];
      const r = node.rotation ?? [0, 0, 0, 1];
      const s = node.scale ?? [1, 1, 1];
      local.compose(
        new THREE.Vector3(t[0], t[1], t[2]),
        new THREE.Quaternion(r[0], r[1], r[2], r[3]),
        new THREE.Vector3(s[0], s[1], s[2]),
      );
    }
    const world = new THREE.Matrix4().multiplyMatrices(parentMatrix, local);

    if (node.mesh !== undefined) {
      const mesh = json!.meshes[node.mesh];
      for (const prim of mesh.primitives) {
        if (prim.mode !== undefined && prim.mode !== 4) continue; // only triangles
        const posAcc = prim.attributes.POSITION;
        if (posAcc === undefined) continue;
        const positions = readTypedArray(binary!, json!.bufferViews, json!.accessors[posAcc]) as Float32Array;

        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));

        if (prim.attributes.NORMAL !== undefined) {
          const normals = readTypedArray(binary!, json!.bufferViews, json!.accessors[prim.attributes.NORMAL]) as Float32Array;
          geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
        }
        if (prim.attributes.COLOR_0 !== undefined) {
          const acc = json!.accessors[prim.attributes.COLOR_0];
          const raw = readTypedArray(binary!, json!.bufferViews, acc);
          const itemSize = acc.type === 'VEC4' ? 4 : 3;
          // Normalize to Float32 [0..1].
          let floatColors: Float32Array;
          if (raw instanceof Float32Array) {
            floatColors = raw;
          } else if (raw instanceof Uint16Array) {
            floatColors = new Float32Array(raw.length);
            for (let i = 0; i < raw.length; i++) floatColors[i] = raw[i] / 65535;
          } else if (raw instanceof Uint8Array) {
            floatColors = new Float32Array(raw.length);
            for (let i = 0; i < raw.length; i++) floatColors[i] = raw[i] / 255;
          } else {
            floatColors = new Float32Array(raw.length);
            for (let i = 0; i < raw.length; i++) floatColors[i] = (raw as Uint32Array)[i];
          }
          geom.setAttribute('color', new THREE.BufferAttribute(floatColors, itemSize));
        }
        if (prim.indices !== undefined) {
          const indices = readTypedArray(binary!, json!.bufferViews, json!.accessors[prim.indices]);
          const indexAttr =
            indices instanceof Uint32Array
              ? new THREE.BufferAttribute(indices, 1)
              : new THREE.BufferAttribute(new Uint32Array(indices), 1);
          geom.setIndex(indexAttr);
        }
        if (!geom.attributes.normal) geom.computeVertexNormals();

        const m = new THREE.Mesh(geom);
        // baseColorFactor (default white).
        let baseColor: [number, number, number, number] = [1, 1, 1, 1];
        if (prim.material !== undefined && json!.materials) {
          const factor = json!.materials[prim.material]?.pbrMetallicRoughness?.baseColorFactor;
          if (factor && factor.length >= 3) {
            baseColor = [factor[0], factor[1], factor[2], factor[3] ?? 1];
          }
        }
        m.userData.baseColor = baseColor;
        m.applyMatrix4(world);
        group.add(m);
      }
    }

    if (node.children) for (const child of node.children) visitNode(child, world);
  };

  const identity = new THREE.Matrix4();
  for (const r of roots) visitNode(r, identity);

  return group;
}
