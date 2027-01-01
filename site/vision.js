let loading;
async function load() {
  if (!window.faceapi)
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "./assets/face-api.js";
      script.onload = resolve;
      script.onerror = () =>
        reject(Error("Face engine unavailable. Reload with a connection."));
      document.head.append(script);
    });
  const api = window.faceapi;
  await api.tf.ready();
  await Promise.all(
    [
      api.nets.tinyFaceDetector,
      api.nets.ssdMobilenetv1,
      api.nets.faceLandmark68Net,
      api.nets.faceRecognitionNet,
    ].map((n) => n.loadFromUri("./assets/models")),
  );
  return api;
}
export function ready() {
  return (loading ??= load().catch((e) => {
    loading = null;
    throw e;
  }));
}
// A normal observation that should reset the current streak without stopping the camera.
export class ScanHint extends Error {}

async function locate(api, canvas, ssd) {
  const options = ssd
    ? new api.SsdMobilenetv1Options({ minConfidence: 0.45, maxResults: 3 })
    : new api.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.45 });
  return api.detectAllFaces(canvas, options).withFaceLandmarks();
}

export async function descriptor(video, secondPass = false) {
  const api = await ready();
  const w = video.videoWidth,
    h = video.videoHeight;
  if (!w || !h || video.readyState < 2)
    throw new ScanHint("Waiting for camera…");
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 800 / Math.max(w, h));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  let crop;
  try {
    // SSD uses a tighter bounding box. It cross-checks the middle observation
    // and can rescue missed detections when Tiny does not locate a face.
    let ssd = secondPass;
    let found = await locate(api, canvas, ssd);
    if (!found.length) {
      ssd = !ssd;
      found = await locate(api, canvas, ssd);
    }
    if (!found.length) throw new ScanHint("Center one face in the frame");
    if (found.length !== 1) throw new ScanHint("One person at a time");
    const { box, score } = found[0].detection;
    const minSize = Math.max(
      70,
      Math.min(canvas.width, canvas.height) * (ssd ? 0.17 : 0.24),
    );
    if (score < 0.6 || box.width < minSize)
      throw new ScanHint("Move a little closer");
    const lm = found[0].landmarks;
    const left = lm.getLeftEye()[0],
      right = lm.getRightEye()[3];
    if (
      !left ||
      !right ||
      Math.abs(right.y - left.y) > 0.58 * (right.x - left.x)
    )
      throw new ScanHint("Look straight at the camera");
    // Align the single accepted face exactly as the original embedding model does.
    // Extra people never reach the recognition network.
    const aligned = lm.align(null, { useDlibAlignment: true });
    [crop] = await api.extractFaces(canvas, [aligned]);
    const vector = Array.from(
      await api.nets.faceRecognitionNet.computeFaceDescriptor(crop),
    );
    if (vector.length !== 128 || !vector.every(Number.isFinite))
      throw new ScanHint("Hold still for a moment");
    return vector;
  } finally {
    if (crop) crop.width = crop.height = 0;
    canvas.width = canvas.height = 0;
  }
}

// One inference at a time. Wait for a fresh presented frame, including on
// browsers that only expose the playback clock. Cancel on close or camera flip.
export function watchFrames(video, signal, read) {
  let timer,
    callback,
    previous = -1;
  const schedule = () => {
    if (signal.aborted) return;
    if (video.requestVideoFrameCallback)
      callback = video.requestVideoFrameCallback((_, info) =>
        step(info.mediaTime),
      );
    else step(video.currentTime);
  };
  async function step(time) {
    if (signal.aborted) return;
    let delay = 100;
    if (time > previous && video.readyState >= 2 && !video.paused) {
      previous = time;
      delay = await read(time);
    }
    if (!signal.aborted) timer = setTimeout(schedule, delay);
  }
  signal.addEventListener(
    "abort",
    () => {
      clearTimeout(timer);
      if (callback !== undefined) video.cancelVideoFrameCallback(callback);
    },
    { once: true },
  );
  schedule();
}
