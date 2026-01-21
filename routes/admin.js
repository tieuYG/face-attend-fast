import express from "express";
import fs from "fs";
import path from "path";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import multer from "multer";
import ExcelJS from "exceljs";
import AdmZip from "adm-zip";
import { authAdmin, SECRET_KEY } from "../middleware/auth.js";

const router = express.Router();

/* =================== HELPERS =================== */
const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : []);
const write = (f, d) => fs.writeFileSync(f, JSON.stringify(d, null, 2));

const USERS = "data/users.json";
const REQ = "data/requests.json";
const FRAUD = "data/fraud.json";

/* =================== FACE UPLOAD CONFIG =================== */
const FACE_ROOT = "faces/students";

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const { MHS } = req.body;
    if (!MHS) return cb(new Error("Thiếu MHS"));

    const dir = path.join(FACE_ROOT, MHS);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const name = Date.now() + ext;
    cb(null, name);
  },
});

const up = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith("image/")) {
      return cb(new Error("Chỉ cho phép ảnh"));
    }
    cb(null, true);
  },
});

/* =================== AUTH =================== */
// 🔐 admin login
router.post("/login", (req, res) => {
  const { username, password } = req.body;
  const users = read(USERS).filter((u) => u.role === "admin");
  const u = users.find((x) => x.username === username);

  if (!u || !bcrypt.compareSync(password, u.password))
    return res.json({ success: false, message: "Sai tài khoản" });

  const token = jwt.sign({ username, role: "admin" }, SECRET_KEY, {
    expiresIn: "8h",
  });

  res.json({ success: true, token });
});

/* =================== STATS =================== */
// 📊 stats
router.get("/stats", authAdmin, (req, res) => {
  const u = read(USERS);
  const f = read(FRAUD);
  res.json({
    students: u.filter((x) => x.role === "student").length,
    teachers: u.filter((x) => x.role === "teacher").length,
    today: 0,
    fraud: f.length,
  });
});

/* =================== USERS CRUD =================== */
// 👥 users
router.get("/users", authAdmin, (req, res) => {
  res.json(read(USERS).filter((u) => u.role !== "admin"));
});

router.post("/users", authAdmin, async (req, res) => {
  const users = read(USERS);
  const { role, username, password } = req.body;

  if (users.find((u) => u.username === username))
    return res.json({ message: "Đã tồn tại" });

  users.push({
    role,
    username,
    password: await bcrypt.hash(password, 10),
  });

  write(USERS, users);
  res.json({ message: "Đã thêm user" });
});

router.delete("/users", authAdmin, (req, res) => {
  let users = read(USERS);
  users = users.filter(
    (u) => !(u.role === req.body.role && u.username === req.body.username)
  );
  write(USERS, users);
  res.json({ success: true });
});

/* =================== FACE UPLOAD =================== */
// 🧠 upload face mẫu khuôn mặt theo MHS
router.post("/faces", authAdmin, up.single("file"), (req, res) => {
  try {
    const { MHS } = req.body;
    if (!MHS || !req.file) {
      return res.json({ success: false, message: "Thiếu MHS hoặc file" });
    }

    const filePath = `/faces/students/${MHS}/${req.file.filename}`;

    res.json({
      success: true,
      message: "Upload thành công",
      path: filePath,
    });
  } catch (e) {
    res.json({ success: false, message: e.message });
  }
});

/* =================== REQUESTS =================== */
// 📨 requests
router.get("/requests", authAdmin, (req, res) => res.json(read(REQ)));

router.post("/requests/approve", authAdmin, async (req, res) => {
  const reqs = read(REQ);
  const r = reqs.splice(req.body.index, 1)[0];
  let users = read(USERS);

  if (r.type === "forgot") {
    const pass = Math.random().toString(36).slice(-8);
    const u = users.find((u) => u.username === r.username && u.role === r.role);
    if (u) u.password = await bcrypt.hash(pass, 10);
    write(USERS, users);
    write(REQ, reqs);
    return res.json({ success: true, message: "Mật khẩu mới: " + pass });
  }

  write(REQ, reqs);
  res.json({ success: true });
});

/* =================== BACKUP =================== */
// 💾 backup zip
router.get("/backup", authAdmin, (req, res) => {
  const zip = new AdmZip();
  zip.addLocalFolder("data");
  zip.addLocalFolder("faces");
  zip.writeZip("backup.zip");
  res.json({ message: "Đã backup backup.zip" });
});

/* =================== EXPORT EXCEL =================== */
// 📊 export excel
router.get("/export", authAdmin, async (req, res) => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Users");

  ws.columns = [
    { header: "Role", key: "role" },
    { header: "Username", key: "username" },
  ];

  read(USERS).forEach((u) => ws.addRow(u));

  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
  res.setHeader("Content-Disposition", "attachment; filename=users.xlsx");

  await wb.xlsx.write(res);
  res.end();
});

/* =================== FRAUD LOGS =================== */
// ⚠️ fraud logs
router.get("/logs", authAdmin, (req, res) => res.json(read(FRAUD)));

export default router;
