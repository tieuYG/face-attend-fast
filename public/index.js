import express from "express";
import http from "http";
import { Server } from "socket.io";
import cors from "cors";
import fs from "fs";
import xlsx from "xlsx";

import { verifyToken } from "./auth.js";
import { startSession, stopSession, getActiveSessions } from "./sessions.js";
import { saveAttendance, getAttendanceByClass } from "./attendance.js";

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(cors());
app.use(express.json());
app.use(express.static("public"));

io.on("connection", (socket) => {
  socket.on("session:update", () => {
    io.emit("session:update");
  });
});

/* ===== ĐỌC USER TỪ EXCEL ===== */
function readUsers() {
  const wb = xlsx.readFile("./data/users.xlsx");
  const ws = wb.Sheets[wb.SheetNames[0]];
  return xlsx.utils.sheet_to_json(ws);
}

/* ===== LOGIN ===== */
app.post("/login", (req, res) => {
  const { role, username, password } = req.body;
  console.log("LOGIN:", role, username, password);

  if (!role || !username || !password) {
    return res.status(400).json({ success: false, msg: "Thiếu dữ liệu" });
  }

  const users = readUsers();

  const user = users.find(
    (u) =>
      String(u.role).trim() === String(role).trim() &&
      String(u.username).trim() === String(username).trim()
  );

  if (!user) {
    return res
      .status(401)
      .json({ success: false, msg: "Không tìm thấy tài khoản" });
  }

  if (String(user.password).trim() !== String(password).trim()) {
    return res.status(401).json({ success: false, msg: "Sai mật khẩu" });
  }

  return res.json({
    success: true,
    token: "demo-token",
    name: user.name || "",
  });
});

/* ===== SESSION ===== */
app.get("/api/active-sessions", getActiveSessions);

app.post("/api/teacher/start", verifyToken, (req, res) => {
  startSession(req.body, res, io);
});

app.post("/api/teacher/stop", verifyToken, (req, res) => {
  stopSession(req.body, res, io);
});

/* ===== ATTENDANCE ===== */
app.post("/api/attendance", saveAttendance);
app.get("/api/attendance/:className", getAttendanceByClass);

server.listen(5000, () =>
  console.log("✅ Server running at http://localhost:5000")
);
