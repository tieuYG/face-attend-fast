// ================= AUTH =================
const token = localStorage.getItem("token");
if (!token) location.href = "login.html";

const socket = io(API, { auth: { token } });

// ================= ELEMENT =================
const toggleBtn = document.getElementById("toggleBtn");
const statusText = document.getElementById("statusText");
const subjectInp = document.getElementById("subjectInp");
const classSel = document.getElementById("classSel");
const downloadBtn = document.getElementById("downloadBtn"); // nút tải Excel

// ================= STATE =================
let sessionActive = false;
let currentSession = null;

// ================= API HELPER =================
async function api(url, opt = {}) {
  const res = await fetch(url, {
    ...opt,
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
  });
  if (!res.ok) return null;
  return res.json();
}

// ================= LOAD SESSION =================
async function loadSession() {
  try {
    const s = await api("/teacher/session/active");

    if (s && s.active) {
      currentSession = s;
      sessionActive = true;
    } else {
      currentSession = null;
      sessionActive = false;
    }

    updateUI();
  } catch (e) {
    console.error("❌ Load session error", e);
  }
}

// ================= UPDATE UI =================
function updateUI() {
  statusText.innerText = sessionActive ? "🟢 ĐANG BẬT" : "🔴 ĐANG TẮT";
  statusText.className = sessionActive ? "status-on" : "status-off";

  toggleBtn.innerText = sessionActive ? "⏹ Tắt phiên" : "▶ Bật phiên";

  subjectInp.disabled = sessionActive;
  classSel.disabled = sessionActive;

  // chỉ cho tải Excel khi phiên đang bật hoặc đã từng bật
  downloadBtn.disabled = !currentSession;
}

// ================= TOGGLE SESSION =================
toggleBtn.addEventListener("click", async () => {
  const className = classSel.value;
  const subject = subjectInp.value.trim();

  // ===== START SESSION =====
  if (!sessionActive) {
    if (!subject) {
      alert("⚠️ Vui lòng nhập môn học");
      return;
    }

    const res = await api("/teacher/session/start", {
      method: "POST",
      body: JSON.stringify({
        class: className,
        subject: subject,
      }),
    });

    if (!res?.success) {
      alert("❌ Không bật được phiên điểm danh");
      return;
    }

    sessionActive = true;
    currentSession = res.session || {
      class: className,
      subject,
    };

    alert("✅ Đã bật phiên điểm danh");
  }
  // ===== STOP SESSION =====
  else {
    const res = await api("/teacher/session/stop", {
      method: "POST",
    });

    if (!res?.success) {
      alert("❌ Không tắt được phiên");
      return;
    }

    sessionActive = false;
    alert("⏹ Đã tắt phiên điểm danh");
  }

  socket.emit("session:update");
  loadSession();
});

// ================= DOWNLOAD EXCEL =================
downloadBtn.addEventListener("click", () => {
  if (!currentSession) {
    alert("⚠️ Chưa có dữ liệu để tải");
    return;
  }

  const { subject, class: className, date } = currentSession;

  // backend trả file Excel theo query
  const url = `/teacher/attendance/excel?subject=${encodeURIComponent(
    subject
  )}&class=${encodeURIComponent(className)}`;

  window.open(url, "_blank");
});

// ================= REALTIME =================
socket.on("session:update", () => {
  loadSession();
});

// ================= INIT =================
loadSession();
