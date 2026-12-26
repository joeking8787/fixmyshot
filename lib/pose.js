// The body tracker used to measure a photo: Google's MediaPipe Pose Landmarker, run in the page. The photo never leaves the
// device. The runtime is kept in this repository; the model (about 9 MB) is fetched from Google's model store the first time.
const base = new URL('./vendor/mediapipe/', import.meta.url);
export const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task';
let loading = null;

/** Load (once) the pose model for still pictures. GPU first, CPU if that fails. A failed load can be tried again. */
export function loadPoseModel(onStatus = () => {}) {
  if (!loading) loading = (async () => {
    onStatus('Loading the body tracker (first time only)…');
    const { PoseLandmarker } = await import(new URL('vision_bundle.mjs', base).href);
    const fileset = { wasmLoaderPath: new URL('wasm/vision_wasm_internal.js', base).href, wasmBinaryPath: new URL('wasm/vision_wasm_internal.wasm', base).href };
    const res = await fetch(MODEL_URL); if (!res.ok) throw new Error('model download failed: ' + res.status);
    const model = new Uint8Array(await res.arrayBuffer());
    const opts = delegate => ({ baseOptions: { modelAssetBuffer: model.slice(), delegate }, runningMode: 'IMAGE', numPoses: 1, minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4 });
    try { return await PoseLandmarker.createFromOptions(fileset, opts('GPU')); }
    catch (e) { console.warn('GPU not available for the body tracker, using the CPU', e); return PoseLandmarker.createFromOptions(fileset, opts('CPU')); }
  })().catch(e => { loading = null; throw e; });
  return loading;
}
