import { generateLetterAssembly } from '../cad/pipeline';
import type { CorporeoParams, DetectedLetter, GeneratedLetterResult } from '../types/corporeo';

export interface WorkerGenerateRequest {
  requestId: number;
  letter: DetectedLetter;
  params: CorporeoParams;
  hasOpenContoursInDxf: boolean;
}

export interface WorkerGenerateResponse {
  requestId: number;
  result?: GeneratedLetterResult;
  error?: string;
}

self.onmessage = async (event: MessageEvent<WorkerGenerateRequest>) => {
  const { requestId, letter, params, hasOpenContoursInDxf } = event.data;
  try {
    const result = await generateLetterAssembly(letter, params, hasOpenContoursInDxf);

    // Collect transferable ArrayBuffers for zero-copy transfer back to main thread
    const transferables: Transferable[] = [];
    const collectMeshBuffers = (m: GeneratedLetterResult['bodyMesh']) => {
      if (!m) return;
      if (m.positions.byteLength > 0) transferables.push(m.positions.buffer);
      if (m.indices.byteLength > 0) transferables.push(m.indices.buffer);
      if (m.normals.byteLength > 0) transferables.push(m.normals.buffer);
    };
    collectMeshBuffers(result.bodyMesh);
    collectMeshBuffers(result.bodyExportMesh);
    collectMeshBuffers(result.baseMesh);
    collectMeshBuffers(result.baseExportMesh);
    collectMeshBuffers(result.acrylicMesh);
    collectMeshBuffers(result.retainerMesh);
    collectMeshBuffers(result.retainerExportMesh);
    collectMeshBuffers(result.screwHardwareMesh);
    collectMeshBuffers(result.snapTabsHighlightMesh);
    collectMeshBuffers(result.snapHousingsHighlightMesh);
    collectMeshBuffers(result.acrylicRetainersHighlightMesh);
    collectMeshBuffers(result.guideHighlightMesh);
    collectMeshBuffers(result.releaseHighlightMesh);
    collectMeshBuffers(result.sealHighlightMesh);

    const response: WorkerGenerateResponse = { requestId, result };
    (self as unknown as Worker).postMessage(response, transferables);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const response: WorkerGenerateResponse = { requestId, error: message };
    (self as unknown as Worker).postMessage(response);
  }
};
