import * as faceapi from "@vladmandic/face-api";
import * as tf from "@tensorflow/tfjs-backend-wasm";
import canvas from "canvas";

const { Canvas, Image, ImageData } = canvas;
faceapi.env.monkeyPatch({ Canvas, Image, ImageData });

export async function loadModels() {
  await tf.setBackend("wasm");
  //await faceapi.nets.ssdMobilenetv1.loadFromDisk("./models");
  await faceapi.nets.faceLandmark68Net.loadFromDisk("./models");
  await faceapi.nets.faceRecognitionNet.loadFromDisk("./models");
  console.log("✅ AI models loaded");
}

export async function getDescriptorFromFile(path) {
  const img = await canvas.loadImage(path);
  const det = await faceapi;
  detectSingleFace(img, new faceapi.TinyFaceDetectorOptions())
    .withFaceLandmarks()
    .withFaceDescriptor();
  return det?.descriptor;
}

export function toPercent(dist) {
  const max = 0.6;
  return Math.max(0, Math.round((1 - dist / max) * 100));
}
