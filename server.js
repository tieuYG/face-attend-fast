import * as faceapi from "face-api.js";
import canvas from "canvas";

const { Canvas, Image, ImageData } = canvas;
faceapi.env.monkeyPatch({ Canvas, Image, ImageData });
import express from "express";
import http from "http";
import cors from "cors";
import jwt from "jsonwebtoken";
import multer from "multer";
import path from "path";
import fs from "fs";
import ExcelJS from "exceljs";
import Database from "better-sqlite3";
import { Server } from "socket.io";
import XLSX from "xlsx";
//import path from "path";

const PORT = 3000;
const SECRET = "FACE_ATTEND_FAST_PKB_SECRET";
const __dirname = path.resolve();

/* ================= APP ================= */
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(cors());
app.use(express.json());
app.use(express.static("public"));
app.use("/uploads", express.static("uploads"));

/* ================= FACES STUDENTS ================= */
const FACE_DIR = path.join(__dirname, "faces/students");
fs.mkdirSync(FACE_DIR, { recursive: true });
app.use("/faces", express.static(path.join(__dirname, "faces")));

/* ================= DB ================= */
const dbFile = path.join(__dirname, "attendance.db");
const db = new Database(dbFile);

/* USERS (✅ thêm password) */
db.prepare(
  `
CREATE TABLE IF NOT EXISTS users(
  username TEXT PRIMARY KEY,
  name TEXT,
  class TEXT,
  role TEXT,
  password TEXT,
  locked INTEGER DEFAULT 0
)
`,
).run();

/* FORGOT PASSWORD REQUESTS */
db.prepare(
  `
CREATE TABLE IF NOT EXISTS forgot_requests(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT,
  newPassword TEXT,
  time INTEGER
)
`,
).run();

/* ensure column password if old db */
try {
  db.prepare(`ALTER TABLE users ADD COLUMN password TEXT`).run();
} catch {}

/* DEFAULT ADMIN + TEACHER (✅ có password) */
db.prepare(
  `
INSERT OR IGNORE INTO users(username,name,class,role,password,locked)
VALUES
('admin','Administrator','','admin','123456',0),
('GV_Van','GV Văn','','teacher','123456',0)
`,
).run();

/* SESSIONS */
db.prepare(
  `
CREATE TABLE IF NOT EXISTS sessions(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher TEXT,
  teacherName TEXT,
  class TEXT,
  subject TEXT,
  startTime INTEGER,
  active INTEGER,
  allowAttendance INTEGER DEFAULT 1
)
`,
).run();

try {
  db.prepare(`ALTER TABLE sessions ADD COLUMN teacherName TEXT`).run();
} catch {}
try {
  db.prepare(
    `ALTER TABLE sessions ADD COLUMN allowAttendance INTEGER DEFAULT 1`,
  ).run();
} catch {}

/* ATTENDANCE */
db.prepare(
  `
CREATE TABLE IF NOT EXISTS attendance(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sessionId INTEGER,
  student TEXT,
  time INTEGER,
  image TEXT
)
`,
).run();

/* ================= BACKUP DB ================= */
setInterval(
  () => {
    try {
      fs.copyFileSync(dbFile, path.join(__dirname, "attendance_backup.db"));
      console.log("💾 DB backup");
    } catch {}
  },
  5 * 60 * 1000,
);

/* ================= LOAD STUDENTS FROM EXCEL ================= */
let students = [];

function loadStudentsFromExcel() {
  const filePath = path.join(__dirname, "excel", "students.xlsx");

  const wb = XLSX.readFile(filePath);

  students = [];

  wb.SheetNames.forEach((sheetName) => {
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet);

    rows.forEach((r) => {
      if (!r.username) return;

      students.push({
        username: String(r.username).trim(),
        name: r.name,
        className: r.class,
        password: String(r.password).trim(),
        locked: String(r.locked).toUpperCase() === "TRUE",
      });
    });
  });

  console.log(`✅ Loaded ${students.length} students from ALL sheets`);
}

loadStudentsFromExcel();

/* ================= FACE API INIT ================= */
const MODEL_PATH = path.join(__dirname, "models");
let labeledDescriptors = [];

async function loadFaces() {
  console.log("⏳ Loading face-api models...");
  //await faceapi.nets.ssdMobilenetv1.loadFromDisk(MODEL_PATH);
  await faceapi.nets.tinyFaceDetector.loadFromDisk(MODEL_PATH);
  await faceapi.nets.faceLandmark68Net.loadFromDisk(MODEL_PATH);
  await faceapi.nets.faceRecognitionNet.loadFromDisk(MODEL_PATH);

  const files = fs
    .readdirSync(FACE_DIR)
    .filter((f) => f.toLowerCase().endsWith(".jpg"));

  labeledDescriptors = [];

  for (const file of files) {
    const img = await canvas.loadImage(path.join(FACE_DIR, file));
    const det = await faceapi
      .detectSingleFace(img, new faceapi.TinyFaceDetectorOptions())
      .withFaceLandmarks()
      .withFaceDescriptor();

    if (!det) {
      console.log("❌ No face in", file);
      continue;
    }

    const label = path.basename(file, ".jpg");
    labeledDescriptors.push(
      new faceapi.LabeledFaceDescriptors(label, [det.descriptor]),
    );
    console.log("✅ Loaded face:", label);
  }

  console.log("🎯 Total faces:", labeledDescriptors.length);
}

/* ================= JWT ================= */
function verifyToken(req, res, next) {
  try {
    const h = req.headers.authorization || "";
    const token = h.startsWith("Bearer ")
      ? h.split(" ")[1]
      : h || req.query.token;
    if (!token) return res.sendStatus(401);
    req.user = jwt.verify(token, SECRET);
    next();
  } catch {
    res.sendStatus(403);
  }
}

function requireRole(role) {
  return (req, res, next) => {
    if (req.user.role !== role) return res.sendStatus(403);
    next();
  };
}

/* ================= USERNAME NORMALIZE ================= */
function normalizeUsername(u) {
  if (!u) return "";

  u = String(u).trim().toUpperCase();

  // nếu dạng 123_02 => ép thành 12A3_02
  if (/^\d{3}_\d+$/i.test(u)) {
    u = u.slice(0, 2) + "A" + u.slice(2);
  }

  return u;
}

/* ================= LOGIN (ADMIN / TEACHER / STUDENT) ================= */
app.post("/login", (req, res) => {
  const { role, username, password } = req.body;

  if (!username || !password || !role) {
    return res.status(400).json({ success: false, message: "Thiếu dữ liệu" });
  }

  // 👉 Student: lấy từ Excel
  if (role === "student") {
    const u = normalizeUsername(username);

    console.log("LOGIN:", u, password);
    console.log("SAMPLE:", students.slice(0, 5));

    const user = students.find(
      (s) => s.username === u && s.password === password.trim(),
    );

    if (!user) {
      return res
        .status(401)
        .json({ success: false, message: "Sai tài khoản hoặc mật khẩu" });
    }

    if (user.locked) {
      return res
        .status(403)
        .json({ success: false, message: "Tài khoản đã bị khóa" });
    }

    const token = jwt.sign(
      {
        username: user.username,
        role: "student",
        name: user.name,
        className: user.className,
      },
      SECRET,
      { expiresIn: "7d" },
    );

    return res.json({
      success: true,
      user: {
        username: user.username,
        name: user.name,
        className: user.className,
        role: "student",
      },
      token,
    });
  }

  // 👉 Admin / Teacher: lấy từ DB
  const user = db
    .prepare(
      `
      SELECT username,name,class,role,password,locked
      FROM users WHERE username=? AND role=?
    `,
    )
    .get(username.trim(), role.trim());

  if (!user || user.password !== password.trim()) {
    return res
      .status(401)
      .json({ success: false, message: "Sai tài khoản hoặc mật khẩu" });
  }

  if (user.locked) {
    return res
      .status(403)
      .json({ success: false, message: "Tài khoản đã bị khóa" });
  }

  const token = jwt.sign({ username: user.username, role: user.role }, SECRET, {
    expiresIn: "7d",
  });

  return res.json({
    success: true,
    user: {
      username: user.username,
      name: user.name,
      className: user.class,
      role: user.role,
    },
    token,
  });
});

/* ================= ADMIN RELOAD EXCEL ================= */
app.post("/admin/reload-excel", verifyToken, (req, res) => {
  if (req.user.role !== "admin") return res.sendStatus(403);

  try {
    loadStudentsFromExcel();
    res.json({ success: true, total: students.length });
  } catch (e) {
    console.log("Reload excel error:", e.message);
    res.status(500).json({ success: false });
  }
});

// 📤 Export USERS từ DB ra Excel
app.get(
  "/admin/export-users",
  verifyToken,
  requireRole("admin"),
  (req, res) => {
    try {
      const users = db
        .prepare(
          `SELECT username, name, class, role, locked FROM users ORDER BY role, class, username`,
        )
        .all();

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(users);
      XLSX.utils.book_append_sheet(wb, ws, "Users");

      const dir = path.join(__dirname, "data");
      fs.mkdirSync(dir, { recursive: true });

      const file = path.join(dir, "export_users.xlsx");
      XLSX.writeFile(wb, file);

      res.download(file, "users.xlsx");
    } catch (e) {
      console.log("Export users error:", e.message);
      res.status(500).send("Export users failed");
    }
  },
);

// 📤 Export ATTENDANCE từ DB ra Excel
app.get(
  "/admin/export-attendance",
  verifyToken,
  requireRole("admin"),
  (req, res) => {
    try {
      const rows = db
        .prepare(
          `
          SELECT 
            a.id,
            a.sessionId,
            a.student,
            u.name,
            s.class,
            s.subject,
            a.time,
            a.image
          FROM attendance a
          LEFT JOIN users u ON a.student = u.username
          LEFT JOIN sessions s ON a.sessionId = s.id
          ORDER BY a.time DESC
        `,
        )
        .all();

      const data = rows.map((r) => ({
        id: r.id,
        sessionId: r.sessionId,
        student: r.student,
        name: r.name,
        class: r.class,
        subject: r.subject,
        time: new Date(r.time).toLocaleString(),
        image: r.image,
      }));

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(data);
      XLSX.utils.book_append_sheet(wb, ws, "Attendance");

      const dir = path.join(__dirname, "data");
      fs.mkdirSync(dir, { recursive: true });

      const file = path.join(dir, "export_attendance.xlsx");
      XLSX.writeFile(wb, file);

      res.download(file, "attendance.xlsx");
    } catch (e) {
      console.log("Export attendance error:", e.message);
      res.status(500).send("Export attendance failed");
    }
  },
);

// 📤 Admin export attendance theo LỚP
app.get(
  "/admin/export-attendance/class/:className",
  verifyToken,
  requireRole("admin"),
  (req, res) => {
    try {
      const className = req.params.className;

      const rows = db
        .prepare(
          `
        SELECT 
          s.id as sessionId,
          s.subject,
          s.startTime,
          a.student,
          u.name,
          a.time
        FROM sessions s
        LEFT JOIN attendance a ON a.sessionId = s.id
        LEFT JOIN users u ON u.username = a.student
        WHERE s.class=?
        ORDER BY s.startTime DESC
      `,
        )
        .all(className);

      const data = rows.map((r) => ({
        sessionId: r.sessionId,
        subject: r.subject,
        class: className,
        startTime: new Date(r.startTime).toLocaleString(),
        student: r.student,
        name: r.name,
        time: r.time ? new Date(r.time).toLocaleString() : "",
      }));

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(data);
      XLSX.utils.book_append_sheet(wb, ws, className);

      const dir = path.join(__dirname, "data");
      fs.mkdirSync(dir, { recursive: true });

      const file = path.join(dir, `attendance_class_${className}.xlsx`);
      XLSX.writeFile(wb, file);

      res.download(file);
    } catch (e) {
      console.log(e.message);
      res.status(500).send("Export by class failed");
    }
  },
);

// 📤 Admin export attendance theo BUỔI HỌC (sessionId)
app.get(
  "/admin/export-attendance/session/:id",
  verifyToken,
  requireRole("admin"),
  (req, res) => {
    try {
      const id = req.params.id;

      const rows = db
        .prepare(
          `
        SELECT 
          s.class,
          s.subject,
          s.startTime,
          a.student,
          u.name,
          a.time
        FROM attendance a
        JOIN sessions s ON a.sessionId = s.id
        LEFT JOIN users u ON u.username = a.student
        WHERE s.id=?
      `,
        )
        .all(id);

      if (!rows.length) return res.status(404).send("No data");

      const data = rows.map((r) => ({
        student: r.student,
        name: r.name,
        class: r.class,
        subject: r.subject,
        startTime: new Date(r.startTime).toLocaleString(),
        time: new Date(r.time).toLocaleString(),
      }));

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(data);
      XLSX.utils.book_append_sheet(wb, ws, "Session");

      const dir = path.join(__dirname, "data");
      fs.mkdirSync(dir, { recursive: true });

      const file = path.join(dir, `attendance_session_${id}.xlsx`);
      XLSX.writeFile(wb, file);

      res.download(file);
    } catch (e) {
      console.log(e.message);
      res.status(500).send("Export by session failed");
    }
  },
);
/* ================= ADMIN LIST USERS (FOR ADMIN PAGE) ================= */
app.get("/admin/excel/users", verifyToken, requireRole("admin"), (req, res) => {
  try {
    const rows = db
      .prepare(
        `SELECT username, name, class, role, locked FROM users ORDER BY role, class, username`,
      )
      .all();

    const students = [];
    const teachers = [];
    const admins = [];

    rows.forEach((u) => {
      const item = {
        Username: u.username,
        Name: u.name,
        Class: u.class || "",
        Locked: !!u.locked,
      };

      if (u.role === "student") students.push(item);
      else if (u.role === "teacher") teachers.push(item);
      else if (u.role === "admin") admins.push(item);
    });

    res.json({
      students,
      teachers,
      admins,
    });
  } catch (e) {
    console.log("Admin list users error:", e.message);
    res.status(500).json({ message: "Load users failed" });
  }
});

/* ================= FORGOT PASSWORD (USER) ================= */
app.post("/forgot", (req, res) => {
  const { username, newPassword } = req.body;

  if (!username || !newPassword)
    return res.json({ success: false, message: "Thiếu dữ liệu" });

  const u = db
    .prepare("SELECT username FROM users WHERE username=?")
    .get(username.trim());

  if (!u)
    return res.json({ success: false, message: "Tài khoản không tồn tại" });

  // ❗ kiểm tra đã gửi yêu cầu chưa
  const exist = db
    .prepare("SELECT 1 FROM forgot_requests WHERE username=?")
    .get(username.trim());
  if (exist)
    return res.json({
      success: false,
      message: "Bạn đã gửi yêu cầu rồi, chờ admin duyệt",
    });

  db.prepare(
    `
    INSERT INTO forgot_requests(username,newPassword,time)
    VALUES(?,?,?)
  `,
  ).run(username.trim(), newPassword.trim(), Date.now());

  res.json({
    success: true,
    message: "✅ Đã gửi yêu cầu, chờ admin duyệt",
  });
});

/* ================= ME ================= */
app.get("/me", verifyToken, (req, res) => {
  // ✅ STUDENT: lấy từ TOKEN (Excel)
  if (req.user.role === "student") {
    return res.json({
      username: req.user.username,
      name: req.user.name,
      class: req.user.className,
      role: "student",
    });
  }

  // ✅ ADMIN / TEACHER: lấy từ DB
  const u = db
    .prepare("SELECT username,name,class,role FROM users WHERE username=?")
    .get(req.user.username);

  res.json(u);
});

/* ================= SESSION START ================= */
app.post("/teacher/session/start", verifyToken, (req, res) => {
  if (req.user.role !== "teacher") return res.sendStatus(403);

  db.prepare("UPDATE sessions SET active=0").run();

  const teacher = db
    .prepare("SELECT name FROM users WHERE username=?")
    .get(req.user.username);

  const id = db
    .prepare(
      `
      INSERT INTO sessions(teacher,teacherName,class,subject,startTime,active,allowAttendance)
      VALUES(?,?,?,?,?,1,1)
    `,
    )
    .run(
      req.user.username,
      teacher?.name || req.user.username,
      req.body.class,
      req.body.subject,
      Date.now(),
    ).lastInsertRowid;

  const s = db.prepare("SELECT * FROM sessions WHERE id=?").get(id);
  io.emit("session:open", s);
  res.json({ success: true, session: s });
});

/* ================= SESSION STOP ================= */
app.post("/teacher/session/stop", verifyToken, (req, res) => {
  if (req.user.role !== "teacher") return res.sendStatus(403);
  db.prepare("UPDATE sessions SET active=0").run();
  io.emit("session:close");
  res.json({ success: true });
});

/* ================= TOGGLE ATTENDANCE ================= */
app.post("/teacher/attendance/toggle", verifyToken, (req, res) => {
  if (req.user.role !== "teacher") return res.sendStatus(403);

  const s = db.prepare("SELECT * FROM sessions WHERE active=1").get();
  if (!s) return res.status(400).json({ message: "No active session" });

  const newState = s.allowAttendance ? 0 : 1;

  db.prepare("UPDATE sessions SET allowAttendance=? WHERE id=?").run(
    newState,
    s.id,
  );

  io.emit("attendance:toggle", { allow: newState });
  res.json({ success: true, allow: newState });
});

/* ================= ACTIVE SESSION ================= */
app.get("/api/session/active", verifyToken, (req, res) => {
  const s = db.prepare("SELECT * FROM sessions WHERE active=1").get();
  res.json(s || null);
});

/* ================= UPLOAD IMAGE ================= */
const UP = path.join(__dirname, "uploads/attendance");
/* ================= UPLOAD FACE CARD ================= */
const faceUpload = multer({
  storage: multer.diskStorage({
    destination: (_, __, cb) => cb(null, FACE_DIR),
    filename: (req, file, cb) => {
      const code = String(req.body.code || "").trim();
      if (!code) return cb(new Error("Missing student code"));
      cb(null, code + ".jpg"); // ví dụ: 12A3_01.jpg
    },
  }),
});

fs.mkdirSync(UP, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_, __, cb) => cb(null, UP),
    filename: (_, f, cb) => cb(null, Date.now() + "_" + f.originalname),
  }),
});

/* ================= ADMIN UPLOAD FACE ================= */
app.post(
  "/admin/upload-face",
  verifyToken,
  faceUpload.single("file"),
  async (req, res) => {
    if (req.user.role !== "admin") return res.sendStatus(403);

    await loadFaces(); // ✅ reload lại face descriptors sau khi upload

    res.json({
      success: true,
      url: `/faces/students/${req.body.code}.jpg`,
    });
  },
);

/* ================= ADMIN FORGOT LIST ================= */
app.get("/admin/forgot-requests", verifyToken, (req, res) => {
  if (req.user.role !== "admin") return res.sendStatus(403);

  const rows = db
    .prepare(
      `
      SELECT id, username, newPassword, time
      FROM forgot_requests
      ORDER BY time DESC
    `,
    )
    .all();

  res.json(rows);
});

/* ================= ADMIN FORGOT APPROVE ================= */
app.post("/admin/forgot-approve", verifyToken, (req, res) => {
  if (req.user.role !== "admin") return res.sendStatus(403);

  const { id } = req.body; // id của yêu cầu

  if (!id) return res.json({ success: false, message: "Thiếu id yêu cầu" });

  const row = db
    .prepare(
      `
      SELECT username, newPassword FROM forgot_requests WHERE id=?
    `,
    )
    .get(id);

  if (!row)
    return res.json({ success: false, message: "Không tìm thấy yêu cầu" });

  // 👉 Cập nhật mật khẩu mới cho user
  db.prepare(
    `
    UPDATE users SET password=? WHERE username=?
  `,
  ).run(row.newPassword, row.username);

  // 👉 Xóa yêu cầu sau khi duyệt
  db.prepare(
    `
    DELETE FROM forgot_requests WHERE id=?
  `,
  ).run(id);

  res.json({
    success: true,
    message: "✅ Đã cấp mật khẩu mới",
    username: row.username,
    newPassword: row.newPassword,
  });
});

/* ================= ADMIN CREATE USER ================= */
app.post(
  "/admin/create-user",
  verifyToken,
  requireRole("admin"),
  async (req, res) => {
    const { username, name, password, role, className } = req.body;

    if (!username || !name || !password || !role) {
      return res.json({ success: false, message: "Thiếu dữ liệu!" });
    }

    const exist = db
      .prepare("SELECT 1 FROM users WHERE username=?")
      .get(username.trim());
    if (exist) {
      return res.json({ success: false, message: "User đã tồn tại!" });
    }

    // 👉 Lưu DB
    db.prepare(
      `
    INSERT INTO users(username,name,class,role,password,locked)
    VALUES(?,?,?,?,?,0)
  `,
    ).run(
      normalizeUsername(username),
      name.trim(),
      role === "student" ? String(className || "").trim() : "",
      role.trim(),
      password.trim(),
    );

    // 👉 Nếu là STUDENT thì ghi thêm vào Excel
    if (role === "student") {
      try {
        const excelDir = path.join(__dirname, "excel");
        const excelFile = path.join(excelDir, "students.xlsx");
        fs.mkdirSync(excelDir, { recursive: true });

        const wb = new ExcelJS.Workbook();

        if (fs.existsSync(excelFile)) {
          await wb.xlsx.readFile(excelFile);
        } else {
          const ws = wb.addWorksheet("Students");
          ws.addRow(["Username", "Name", "Class", "Password"]);
        }

        const ws = wb.worksheets[0];
        ws.addRow([
          username.trim(),
          name.trim(),
          String(className || "").trim(),
          password.trim(),
        ]);

        await wb.xlsx.writeFile(excelFile);
      } catch (e) {
        console.log("Excel write error:", e.message);
      }
    }

    res.json({ success: true });
  },
);

/* ================= ADMIN IMPORT USERS FROM EXCEL ================= */
const adminExcelUpload = multer({ dest: "uploads/tmp" });

app.post(
  "/admin/import/excel",
  verifyToken,
  adminExcelUpload.single("file"),
  async (req, res) => {
    if (req.user.role !== "admin") return res.sendStatus(403);
    if (!req.file)
      return res.status(400).json({ success: false, message: "No file" });

    try {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(req.file.path);
      const ws = wb.worksheets[0];

      let count = 0;

      ws.eachRow((row, i) => {
        if (i === 1) return; // bỏ header

        const u = normalizeUsername(row.getCell(1).text); // username
        const n = String(row.getCell(2).value || "").trim(); // name
        const c = String(row.getCell(3).value || "").trim(); // class
        const p = String(row.getCell(4).value || "").trim(); // password
        const l = String(row.getCell(5).value || "").toLowerCase(); // locked

        if (!u || !p) return;

        db.prepare(
          `
          INSERT INTO users(username,name,class,role,password,locked)
          VALUES(?,?,?,?,?,?)
          ON CONFLICT(username) DO UPDATE SET
            name=excluded.name,
            class=excluded.class,
            password=excluded.password,
            locked=excluded.locked
        `,
        ).run(u, n, c, "student", p, l === "true" || l === "1" ? 1 : 0);

        count++;
      });

      fs.unlinkSync(req.file.path);

      res.json({ success: true, inserted: count });
    } catch (e) {
      console.log("Admin import excel error:", e.message);
      res.status(500).json({ success: false, message: "Import failed" });
    }
  },
);

/* ================= ADMIN LIST FACES ================= */
app.get("/admin/faces", verifyToken, (req, res) => {
  if (req.user.role !== "admin") return res.sendStatus(403);

  const files = fs
    .readdirSync(FACE_DIR)
    .filter((f) => f.toLowerCase().endsWith(".jpg"));

  res.json(
    files.map((f) => ({
      code: f.replace(".jpg", ""),
      url: `/faces/students/${f}`,
    })),
  );
});

/* ================= STUDENT ATTEND ================= */
app.post(
  "/api/student/attendance",
  verifyToken,
  upload.single("image"),
  async (req, res) => {
    if (req.user.role !== "student") return res.sendStatus(403);

    const s = db.prepare("SELECT * FROM sessions WHERE active=1").get();
    if (!s) return res.json({ success: false, message: "No session" });
    if (!s.allowAttendance)
      return res.json({ success: false, message: "Attendance closed" });

    const exist = db
      .prepare("SELECT 1 FROM attendance WHERE sessionId=? AND student=?")
      .get(s.id, req.user.username);
    if (exist) return res.json({ success: false, message: "Duplicate" });

    try {
      const imgPath = path.join(UP, req.file.filename);
      const img = await canvas.loadImage(imgPath);

      const det = await faceapi
        .detectSingleFace(img, new faceapi.TinyFaceDetectorOptions())
        .withFaceLandmarks()
        .withFaceDescriptor();

      if (!det)
        return res.json({
          success: false,
          message: "❌ Không phát hiện khuôn mặt",
        });

      if (!labeledDescriptors || labeledDescriptors.length === 0)
        return res.json({
          success: false,
          message: "⚠️ Chưa có dữ liệu khuôn mặt mẫu",
        });
      // ====== SO KHỚP KHUÔN MẶT ======
      const DISTANCE_THRESHOLD = 0.5;

      const matcher = new faceapi.FaceMatcher(
        labeledDescriptors,
        DISTANCE_THRESHOLD,
      );

      const best = matcher.findBestMatch(det.descriptor);
      const distance = best.distance;
      const similarity = Math.round((1 - distance) * 100);

      console.log("Expect:", req.user.username, "Got:", best.label);
      console.log("Face match:", best.label, distance, similarity + "%");

      // ❌ Không cho qua nếu không khớp
      if (
        best.label === "unknown" ||
        best.label !== req.user.username ||
        distance > DISTANCE_THRESHOLD
      ) {
        return res.json({
          success: false,
          message: `❌ Khuôn mặt không khớp (${similarity}%)`,
        });
      }

      // ✅ Nếu khớp thì lưu DB
      db.prepare(
        `
  INSERT INTO attendance(sessionId,student,time,image)
  VALUES(?,?,?,?)
`,
      ).run(s.id, req.user.username, Date.now(), req.file.filename);

      io.emit("attendance:update", {
        student: req.user.username,
        status: "Có mặt",
      });

      res.json({ success: true });
    } catch (e) {
      console.log("Attend error:", e.message);
      res.json({ success: false, message: "Lỗi xử lý ảnh" });
    }
  },
);

/* ================= STUDENT HISTORY ================= */
app.get("/api/student/history", verifyToken, (req, res) => {
  if (req.user.role !== "student") return res.sendStatus(403);

  const rows = db
    .prepare(
      `
      SELECT s.subject, a.time
      FROM attendance a
      JOIN sessions s ON a.sessionId = s.id
      WHERE a.student=?
      ORDER BY a.time DESC
    `,
    )
    .all(req.user.username);

  res.json(
    rows.map((r) => ({
      subject: r.subject,
      time: new Date(r.time).toLocaleString(),
    })),
  );
});

/* ================= TEACHER ATTENDANCE TABLE ================= */
app.get("/teacher/attendance/table", verifyToken, (req, res) => {
  if (req.user.role !== "teacher") return res.sendStatus(403);

  const s = db.prepare("SELECT * FROM sessions WHERE active=1").get();
  if (!s) return res.json([]);

  // 👉 Lấy HS từ Excel đã load
  const classStudents = students.filter((st) => st.className === s.class);

  const rows = db
    .prepare("SELECT student FROM attendance WHERE sessionId=?")
    .all(s.id)
    .map((r) => r.student);

  res.json(
    classStudents.map((st) => ({
      username: st.username,
      name: st.name,
      status: rows.includes(st.username) ? "Có mặt" : "Vắng",
    })),
  );
});

/* ================= TEACHER MANUAL ATTENDANCE ================= */
app.post("/teacher/attendance/manual", verifyToken, (req, res) => {
  if (req.user.role !== "teacher") return res.sendStatus(403);

  const { username: student, status } = req.body;

  const s = db.prepare("SELECT * FROM sessions WHERE active=1").get();
  if (!s)
    return res
      .status(400)
      .json({ success: false, message: "No active session" });

  if (!student || !status) {
    return res.status(400).json({ success: false, message: "Thiếu dữ liệu" });
  }

  const exist = db
    .prepare("SELECT * FROM attendance WHERE sessionId=? AND student=?")
    .get(s.id, student);

  if (status === "Có mặt") {
    if (!exist) {
      db.prepare(
        `
        INSERT INTO attendance(sessionId,student,time,image)
        VALUES(?,?,?,?)
      `,
      ).run(s.id, student, Date.now(), "manual");
    }
  } else if (status === "Vắng") {
    if (exist) {
      db.prepare(
        `
        DELETE FROM attendance WHERE sessionId=? AND student=?
      `,
      ).run(s.id, student);
    }
  }

  io.emit("attendance:update", { student, status });
  res.json({ success: true });
});
/* ================= TEACHER HISTORY ================= */
app.get("/teacher/session/history", verifyToken, (req, res) => {
  if (req.user.role !== "teacher") return res.sendStatus(403);

  const rows = db
    .prepare(
      `
      SELECT id, class, subject, startTime as time
      FROM sessions
      WHERE teacher=?
      ORDER BY startTime DESC
    `,
    )
    .all(req.user.username);

  res.json(rows);
});
app.get("/teacher/export/session/:id", verifyToken, async (req, res) => {
  if (req.user.role !== "teacher") return res.sendStatus(403);

  try {
    const id = req.params.id;

    const rows = db
      .prepare(
        `
      SELECT 
        s.class,
        s.subject,
        s.startTime,
        a.student,
        u.name,
        a.time
      FROM attendance a
      JOIN sessions s ON a.sessionId = s.id
      LEFT JOIN users u ON u.username = a.student
      WHERE s.id=?
    `,
      )
      .all(id);

    if (!rows.length) return res.status(404).send("Không có dữ liệu!");

    const workbook = new ExcelJS.Workbook();
    const ws = workbook.addWorksheet("DiemDanh");

    ws.addRow(["Mã HS", "Họ tên", "Lớp", "Môn", "Thời gian"]);

    rows.forEach((r) => {
      ws.addRow([
        r.student,
        r.name || "",
        r.class,
        r.subject,
        new Date(r.time).toLocaleString(),
      ]);
    });

    res.setHeader(
      "Content-Disposition",
      `attachment; filename=DiemDanh_session_${id}.xlsx`,
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (e) {
    console.log(e.message);
    res.status(500).send("Lỗi export");
  }
});

/* ================= EXPORT EXCEL ================= */
app.get("/teacher/export/excel", verifyToken, async (req, res) => {
  if (req.user.role !== "teacher") return res.sendStatus(403);

  try {
    // 🔎 Lấy phiên đang mở
    const s = db.prepare("SELECT * FROM sessions WHERE active=1").get();
    if (!s) return res.status(400).send("Không có buổi học đang mở!");

    // 🔎 Lấy toàn bộ HS lớp đó từ Excel đã load
    const classStudents = students.filter((st) => st.className === s.class);

    // 🔎 Lấy danh sách HS đã điểm danh trong DB
    const attends = db
      .prepare("SELECT student FROM attendance WHERE sessionId=?")
      .all(s.id)
      .map((r) => r.student);

    const workbook = new ExcelJS.Workbook();
    const ws = workbook.addWorksheet("DiemDanh");

    // Header
    ws.addRow(["STT", "Mã HS", "Họ tên", "Lớp", "Môn", "Trạng thái"]);

    // Data dựa trên DB attendance
    classStudents.forEach((st, i) => {
      const present = attends.includes(st.username);

      const row = ws.addRow([
        i + 1,
        st.username,
        st.name,
        s.class,
        s.subject,
        present ? "Có mặt" : "Vắng",
      ]);

      // Nếu vắng → tô đỏ
      if (!present) {
        row.eachCell((cell) => {
          cell.font = { color: { argb: "FFFF0000" }, bold: true };
        });
      }
    });

    res.setHeader(
      "Content-Disposition",
      `attachment; filename=DiemDanh_${s.class}_${Date.now()}.xlsx`,
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (e) {
    console.log("Export excel error:", e.message);
    res.status(500).send("Lỗi xuất Excel");
  }
});
/* ================= IMPORT EXCEL ================= */
const excelUpload = multer({ dest: "uploads/tmp" });

app.post(
  "/teacher/import/excel",
  verifyToken,
  excelUpload.single("file"),
  async (req, res) => {
    if (req.user.role !== "teacher") return res.sendStatus(403);
    if (!req.file) return res.status(400).send("No file");

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(req.file.path);
    const ws = wb.worksheets[0];

    ws.eachRow((row, i) => {
      if (i === 1) return;
      const u = normalizeUsername(row.getCell(1).text);
      const n = String(row.getCell(2).value || "").trim();
      const c = String(row.getCell(3).value || "").trim();
      const p = String(row.getCell(4).value || "").trim(); // ✅ password
      if (!u) return;

      db.prepare(
        `
        INSERT INTO users(username,name,class,role,password,locked)
        VALUES(?,?,?,?,?,0)
        ON CONFLICT(username) DO UPDATE SET
          name=excluded.name,
          class=excluded.class,
          password=excluded.password
      `,
      ).run(u, n, c, "student", p);
    });

    fs.unlinkSync(req.file.path);
    res.json({ success: true });
  },
);

/* ================= SOCKET AUTH ================= */
io.use((socket, next) => {
  try {
    const t = socket.handshake.auth.token;
    jwt.verify(t, SECRET);
    next();
  } catch {
    next(new Error("Auth error"));
  }
});

/* ================= SOCKET CONNECTION ================= */
io.on("connection", (socket) => {
  console.log("🔌 Client connected");
  try {
    const s = db.prepare("SELECT * FROM sessions WHERE active=1").get();
    if (s) {
      socket.emit("session:open", s);
      socket.emit("attendance:toggle", { allow: s.allowAttendance });
    }
  } catch (e) {
    console.log("Socket init error:", e.message);
  }
});

/* ================= START ================= */
(async () => {
  await loadStudentsFromExcel();
  await loadFaces(); // ✅ load khuôn mặt mẫu

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 Server running on port ${PORT}`);
  });
})();
app.post("/admin/user/lock", verifyToken, requireRole("admin"), (req, res) => {
  const { username, locked } = req.body;

  db.prepare("UPDATE users SET locked=? WHERE username=?").run(
    locked ? 1 : 0,
    username,
  );

  res.json({ success: true });
});
app.get(
  "/admin/student/history/:username",
  verifyToken,
  requireRole("admin"),
  (req, res) => {
    const rows = db
      .prepare(
        `
      SELECT s.subject, a.time, a.image
      FROM attendance a
      JOIN sessions s ON a.sessionId = s.id
      WHERE a.student=?
      ORDER BY a.time DESC
    `,
      )
      .all(req.params.username);

    res.json(
      rows.map((r) => ({
        subject: r.subject,
        time: new Date(r.time).toLocaleString(),
        image: r.image,
      })),
    );
  },
);
