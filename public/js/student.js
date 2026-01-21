// ================== AUTH ==================
const token = localStorage.getItem("token");
if (!token) location.href = "login.html";

const socket = io(API, { auth: { token } });

// ================== ELEMENT ==================
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const statusText = document.getElementById("statusText");
const mhsEl = document.getElementById("mhs");
const nameEl = document.getElementById("name");
const classEl = document.getElementById("class");
const userInfo = document.getElementById("userInfo");

// ================== STATE ==================
let stream = null;
let sessionActive = false;
let currentSession = null;
let recognizing = false;

// ================== API HELPER ==================
async function api(url, opt = {}) {
  const res = await fetch(url, {
    ...opt,
    headers: {
      Authorization: "Bearer " + token,
      ...(opt.headers || {}),
    },
  });
  if (!res.ok) return null;
  return res.json();
}

// ================== LOAD STUDENT INFO (FROM EXCEL) ==================
async function loadStudentInfoFromExcel() {
  const s = await api("/api/student/me");

  // username trong excel = mã HS
  mhsEl.innerText = s.username;
  nameEl.innerText = s.name;
  classEl.innerText = s.class;

  // tên trên header
  userInfo.innerText = s.name;
}

// ================== CAMERA ==================
async function startCamera() {
  if (stream) return;

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: "user", // camera trước cho HS
        width: { ideal: 640 },
        height: { ideal: 480 },
      },
      audio: false,
    });

    video.srcObject = stream;
    await video.play(); // rất quan trọng cho iOS
  } catch (e) {
    alert("❌ Không mở được camera: " + e.message);
  }
}

function stopCamera() {
  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }
}

// ================== LOAD SESSION ==================
async function loadSession() {
  const s = await api("/student/session/active");
  currentSession = s;
  sessionActive = !!s;

  updateUI();

  if (sessionActive) {
    // ⛔ Không auto bật camera ở đây (iOS sẽ chặn)
    //if (!recognizing) recognizeLoop();
  } else {
    stopCamera();
  }
}
// ================== UI ==================
function updateUI() {
  statusText.innerText = sessionActive
    ? `🟢 Đang điểm danh: ${currentSession.subject}`
    : "🔴 Chưa mở phiên";
}

// ================== FACE CAPTURE ==================
async function recognizeLoop() {
  recognizing = true;

  while (sessionActive) {
    await new Promise((r) => setTimeout(r, 3000));

    if (!video.videoWidth) continue;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);

    const imgBase64 = canvas.toDataURL("image/jpeg");

    // ===== GỬI ẢNH LÊN SERVER =====
    const res = await api("/student/attend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image: imgBase64,
      }),
    });

    // ❌ đã điểm danh → dừng luôn
    if (res?.status === "DUPLICATE") {
      alert("⚠️ Bạn đã điểm danh rồi!");
      break;
    }

    // ✅ điểm danh thành công
    if (res?.status === "OK") {
      alert("✅ Điểm danh thành công!");
      break;
    }
  }

  recognizing = false;
}

// ================== REALTIME SOCKET ==================
socket.on("session:update", () => {
  loadSession();
});

// ================== INIT ==================
loadStudentInfoFromExcel();
loadSession();
document.body.addEventListener(
  "click",
  async () => {
    if (sessionActive && !stream) {
      await startCamera();
      if (!recognizing) recognizeLoop();
    }
  },
  { once: true }
);
