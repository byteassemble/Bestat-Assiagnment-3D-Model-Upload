import { PrismaClient } from '@prisma/client';
import { existsSync } from 'fs';
import { loadGlbAsGroup } from '../three/loadGlb';
import { exportBinarySTL } from '../three/exportStl';
import { publicUriToAbsolute, stlPath, toPublicUri } from '../storage';

export async function processStlJob(prisma: PrismaClient, modelId: string): Promise<string> {
  const model = await prisma.model.findUnique({ where: { id: modelId } });
  if (!model) throw new Error(`Model ${modelId} not found`);

  const glbPath = publicUriToAbsolute(model.fileUri);
  if (!existsSync(glbPath)) throw new Error(`GLB not found on disk: ${glbPath}`);

  const group = loadGlbAsGroup(glbPath);
  const outPath = stlPath(modelId);
  exportBinarySTL(group, outPath);
  return toPublicUri(outPath);
}
