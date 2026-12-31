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
export async function descriptor(video) {
  const api = await ready();
  const w = video.videoWidth,
    h = video.videoHeight;
  if (!w || !h || video.readyState < 2)
    throw Error("Wait for the live picture, then try again.");
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 800 / Math.max(w, h));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
  try {
    const found = await api
      .detectAllFaces(
        canvas,
        new api.TinyFaceDetectorOptions({
          inputSize: 416,
          scoreThreshold: 0.45,
        }),
      )
      .withFaceLandmarks()
      .withFaceDescriptors();
    if (!found.length)
      throw Error("No face detected. Face the camera in brighter light.");
    if (found.length !== 1)
      throw Error("More than one face. Only one person should be in view.");
    const { box, score } = found[0].detection;
    if (score < 0.6 || box.width < Math.min(canvas.width, canvas.height) * 0.24)
      throw Error("Move closer and center your face.");
    const vector = Array.from(found[0].descriptor);
    if (vector.length !== 128 || !vector.every(Number.isFinite))
      throw Error("Unclear scan. Try again.");
    return vector;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
