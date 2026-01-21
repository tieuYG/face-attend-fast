// face.js
const faceapi = require("@vladmandic/face-api");
const tf = require("@tensorflow/tfjs-backend-wasm");
const canvas = require("canvas");
const path = require("path");

const { Canvas, Image, ImageData, loadImage } = canvas;

// Patch canvas cho face-api
faceapi.env.monkeyPatch({ Canvas, Image, ImageData });

let modelsLoaded = false;

/* ===== LOAD MODELS ===== */
async function loadModels() {
  if (modelsLoaded) return;

  // set backend wasm
  await tf.setBackend("wasm");
  await tf.ready();

  const modelPath = path.join(__dirname, "models");

  //await faceapi.nets.ssdMobilenetv1.loadFromDisk(modelPath);
  await faceapi.nets.faceLandmark68Net.loadFromDisk(modelPath);
  await faceapi.nets.faceRecognitionNet.loadFromDisk(modelPath);

  modelsLoaded = true;
  console.log("✅ AI models loaded from", modelPath);
}

/* ===== GET FACE DESCRIPTOR FROM IMAGE PATH ===== */
async function getDescriptor(imgPath) {
  try {
    if (!modelsLoaded) await loadModels();

    const img = await loadImage(imgPath);

    const det = await faceapi;
    detectSingleFace(img, new faceapi.TinyFaceDetectorOptions())
      .withFaceLandmarks()
      .withFaceDescriptor();

    if (!det) return null;

    return det.descriptor;
  } catch (e) {
    console.error("❌ getDescriptor error:", e);
    return null;
  }
}

/* ===== DISTANCE → PERCENT ===== */
function toPercent(dist) {
  const MAX_DIST = 0.6; // càng nhỏ càng khắt khe
  if (typeof dist !== "number") return 0;

  const p = (1 - dist / MAX_DIST) * 100;
  return Math.max(0, Math.min(100, Math.round(p)));
}

module.exports = {
  loadModels,
  getDescriptor,
  toPercent,
};
