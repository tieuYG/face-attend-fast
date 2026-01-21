<script>
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const btn = document.getElementById("btn");
const result = document.getElementById("result");
const logBox = document.getElementById("logBox");
const logImg = document.getElementById("logImg");
const percentEl = document.getElementById("percent");

const mhsInput = document.getElementById("mhs");
const subjectSel = document.getElementById("subject");

/* ===== Voice nữ tiếng Việt ===== */
function speak(text) {
  const ut = new SpeechSynthesisUtterance(text);
  ut.lang = "vi-VN";
  ut.rate = 1;
  ut.pitch = 1.1;
  speechSynthesis.speak(ut);
}

/* ===== Camera ===== */
async function startCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user" },
      audio: false,
    });
    video.srcObject = stream;
  } catch (e) {
    alert("❌ Không bật được camera: " + e);
  }
}
startCamera();

/* ===== Capture → Blob ===== */
function captureBlob() {
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(video, 0, 0);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.9);
  });
}

/* ===== MAIN ===== */
btn.addEventListener("click", async () => {
  const student_id = mhsInput.value.trim();
  const subject = subjectSel.value;

  if (!student_id || !subject) {
    alert("Nhập MHS và chọn môn!");
    return;
  }

  speak("Vui lòng nhìn thẳng vào camera để điểm danh");

  result.innerText = "⏳ Đang gửi ảnh lên server...";
  logBox.style.display = "none";

  const blob = await captureBlob();

  const fd = new FormData();
  fd.append("student_id", student_id);
  fd.append("class_name", "12A1");     // ⚠️ sửa theo lớp thật
  fd.append("subject", subject);
  fd.append("teacher", "GV01");        // ⚠️ sửa theo mã GV
  fd.append("file", blob, "face.jpg");

  try {
    const res = await fetch("http://127.0.0.1:8000/face/attendance", {
      method: "POST",
      body: fd,
    });

    const data = await res.json();

    if (data.success) {
      result.innerText = "✅ Điểm danh thành công!";
      speak("Điểm danh thành công");

      percentEl.innerText = "🎯 OK";
      logImg.src = URL.createObjectURL(blob);
      logBox.style.display = "block";
    } else {
      result.innerText = "❌ " + data.message;
      speak(data.message || "Điểm danh thất bại");
    }
  } catch (e) {
    console.error(e);
    result.innerText = "❌ Lỗi kết nối server";
    speak("Không kết nối được máy chủ");
  }
});
</script>
