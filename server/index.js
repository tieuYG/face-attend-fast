import express from "express";
import http from "http";
import { Server } from "socket.io";
import cors from "cors";
import fs from "fs";
import jwt from "jsonwebtoken";

import { verifyToken } from "./auth.js";
import { startSession, stopSession, getActiveSessions } from "./sessions.js";
import { saveAttendance, getAttendanceByClass } from "./attendance.js";

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" },
});

const PORT = 5000;
const SECRET = "FAF_PKB_SECRET";
const USERS_FILE = "./data/users.json";

app.use(cors());
app.use(express.json());
app.use(express.static("public"));

/* ================= SOCKET ================= */
io.on("connection", (socket) => {
  console.log("🔌 Socket connected");
  socket.on("session:update", () => {
    io.emit("session:update");
  });
});

/* ================= USERS HELPER ================= */
function loadUsers() {
  if (!fs.existsSync(USERS_FILE)) return [];
  return JSON.parse(fs.readFileSync(USERS_FILE, "utf8"));
}

/* ================= LOGIN ================= */
app.post("/login", (req, res) => {
  const { role, username, password } = req.body;

  if (!role || !username || !password) {
    return res.json({ success: false, message: "Thiếu thông tin" });
  }

  const users = loadUsers();

  const user = users.find((u) => u.username === username && u.role === role);

  if (!user) {
    return res.json({ success: false, message: "Sai tài khoản" });
  }

  // ✅ CHECK PASSWORD
  if (user.password !== password) {
    return res.json({ success: false, message: "Sai mật khẩu" });
  }

  const token = jwt.sign(
    { username: user.username, role: user.role, name: user.name },
    SECRET,
    { expiresIn: "1d" }
  );

  res.json({ success: true, token });
});

/* ================= ME ================= */
app.get("/me", verifyToken, (req, res) => {
  res.json(req.user);
});

/* ================= SESSION ================= */
app.get("/api/active-sessions", getActiveSessions);

app.post("/api/teacher/start", verifyToken, (req, res) => {
  startSession(req.body, res, io);
});

app.post("/api/teacher/stop", verifyToken, (req, res) => {
  stopSession(req.body, res, io);
});

/* ================= ATTENDANCE ================= */
app.post("/api/attendance", saveAttendance);
app.get("/api/attendance/:className", getAttendanceByClass);

/* ================= START ================= */
server.listen(PORT, () => {
  console.log(`✅ Server running at http://localhost:${PORT}`);
});
