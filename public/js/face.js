const video = document.getElementById("video");
const canvas = document.getElementById("overlay");
const status = document.getElementById("status");

const token = localStorage.getItem("token");
const user = JSON.parse(localStorage.getItem("user") || "{}");

let labeledDescriptors = [];
let sent = false;
let intervalId = null;

let passedBlink = false;

// ===== BLINK UTILS =====
function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function eyeAspectRatio(eye) {
  const A = dist(eye[1], eye[5]);
  const B = dist(eye[2], eye[4]);
  const C = dist(eye[0], eye[3]);
  return (A + B) / (2.0 * C);
}

function isBlinking(landmarks) {
  const leftEye = landmarks.getLeftEye();
  const rightEye = landmarks.getRightEye();
  const ear = (eyeAspectRatio(leftEye) + eyeAspectRatio(rightEye)) / 2.0;
  return ear < 0.2; // ngưỡng nháy mắt
}

/* ===== LOAD MODEL ===== */
async function loadModels() {
  const MODEL_URL = "/models";
  await Promise.all([
    faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
    faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
    faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
  ]);
  console.log("✅ Models loaded");
}

/* ===== CAMERA ===== */
async function startCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({ video: true });
  video.srcObject = stream;
  await video.play();
}

/* ===== LOAD FACE DATA (ẢNH MẪU HS) ===== */
async function loadStudentFace() {
  const img = await faceapi.fetchImage(`/faces/${user.MHS}.jpg`);

  const detection = await faceapi
    .detectSingleFace(img, new faceapi.TinyFaceDetectorOptions())
    .withFaceLandmarks()
    .withFaceDescriptor();

  if (!detection) throw new Error("Không phát hiện được khuôn mặt mẫu");

  labeledDescriptors = [
    new faceapi.LabeledFaceDescriptors(user.MHS, [detection.descriptor]),
  ];
}

/* ===== CAPTURE IMAGE ===== */
function captureImage() {
  const c = document.createElement("canvas");
  c.width = video.videoWidth;
  c.height = video.videoHeight;
  const ctx = c.getContext("2d");
  ctx.drawImage(video, 0, 0);
  return c.toDataURL("image/jpeg", 0.9);
}

/* ===== LẤY SESSION HIỆN TẠI ===== */
async function getSession() {
  const res = await fetch("/teacher/session/active", {
    headers: { Authorization: "Bearer " + token },
  });
  if (!res.ok) return null;
  return res.json();
}

/* ===== ĐIỂM DANH ===== */
async function startAttendance() {
  status.innerText = "⏳ Đang khởi tạo...";
  sent = false;
passedBlink = false;
eyeClosed = false;


  try {
    await loadModels();
    await startCamera();
    await loadStudentFace();
  } catch (e) {
    console.error(e);
    status.innerText = "❌ Lỗi khởi tạo camera hoặc model";
    return;
  }

  const displaySize = {
    width: video.videoWidth,
    height: video.videoHeight,
  };
  canvas.width = displaySize.width;
  canvas.height = displaySize.height;
  faceapi.matchDimensions(canvas, displaySize);

  const matcher = new faceapi.FaceMatcher(labeledDescriptors, 0.5);

  status.innerText = "🔍 Đang xác thực khuôn mặt...";

  if (intervalId) clearInterval(intervalId);

  intervalId = setInterval(async () => {
  if (sent) return;

  const detections = await faceapi
    .detectAllFaces(video, new faceapi.TinyFaceDetectorOptions())
    .withFaceLandmarks()
    .withFaceDescriptors();

  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (detections.length === 0) {
    status.innerText = "❌ Không phát hiện khuôn mặt";
    return;
  }

  const resized = faceapi.resizeResults(detections, displaySize);
  faceapi.draw.drawDetections(canvas, resized);

  const landmarks = detections[0].landmarks;

  // ===== LIVENESS: NHÁY MẮT =====
  if (!passedBlink) {
    const leftEye = landmarks.getLeftEye();
    const rightEye = landmarks.getRightEye();
    const ear =
      (eyeAspectRatio(leftEye) + eyeAspectRatio(rightEye)) / 2.0;

    if (ear < 0.2) {
      eyeClosed = true;
      status.innerText = "👁️ Đang nhắm mắt...";
      return;
    }

    if (ear > 0.25 && eyeClosed) {
      passedBlink = true;
      eyeClosed = false;
      status.innerText = "✅ Đã nháy mắt! Đang nhận diện...";
    } else {
      status.innerText = "👉 Vui lòng nháy mắt để xác minh";
      return;
    }
  }

  // ===== SO KHỚP KHUÔN MẶT =====
  const result = matcher.findBestMatch(detections[0].descriptor);

  if (result.label === "unknown") {
    status.innerText = "❌ Không khớp khuôn mặt";
    return;
  }

  // ===== OK HẾT =====
  status.innerText = "✅ Xác thực thành công – Đang gửi điểm danh...";
  sent = true;

  const session = await getSession();
  if (!session || !session.active) {
    status.innerText = "⛔ Chưa có phiên điểm danh";
    sent = false;
    return;
  }

  const image = captureImage();

  try {
    const res = await fetch("/attendance/face", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        MHS: user.MHS,
        class: user.class,
        image,
      }),
    });

    const data = await res.json();

    if (data.success) {
      status.innerText = "🎉 Điểm danh thành công!";
      clearInterval(intervalId);
    } else {
      status.innerText = "❌ Điểm danh thất bại";
      sent = false;
    }
  } catch (e) {
    console.error(e);
    status.innerText = "⚠️ Lỗi gửi server";
    sent = false;
  }
}, 1500);


    // ===== MATCH OK =====
    status.innerText = "✅ Nhận diện thành công – Đang gửi điểm danh...";
    sent = true;

    const session = await getSession();
    if (!session || !session.active) {
      status.innerText = "⛔ Chưa có phiên điểm danh";
      sent = false;
      return;
    }

    const image = captureImage();

    try {
      const res = await fetch("/attendance/face", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          MHS: user.MHS,
          class: user.class,
          image,
        }),
      });

      const data = await res.json();

      if (data.success) {
        status.innerText = "🎉 Điểm danh thành công!";
        clearInterval(intervalId);
      } else {
        status.innerText = "❌ Điểm danh thất bại";
        sent = false;
      }
    } catch (e) {
      console.error(e);
      status.innerText = "⚠️ Lỗi gửi server";
      sent = false;
    }
  }, 1500);
}
