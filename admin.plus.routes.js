import ExcelJS from "exceljs";
import fs from "fs";
import path from "path";

/* ================= INIT PLUS ================= */

export function initAdminPlus(app, db, verifyToken) {
  /* ========== TABLES ========== */

  db.prepare(
    `
    CREATE TABLE IF NOT EXISTS audit(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      time TEXT,
      actor TEXT,
      action TEXT,
      target TEXT,
      detail TEXT
    )
  `
  ).run();

  db.prepare(
    `
    CREATE TABLE IF NOT EXISTS attendance_logs(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      time TEXT,
      class TEXT,
      subject TEXT,
      student TEXT,
      sessionId INTEGER
    )
  `
  ).run();

  /* ========== HELPERS ========== */

  function audit(actor, action, target = "", detail = "") {
    db.prepare(
      "INSERT INTO audit(time,actor,action,target,detail) VALUES(?,?,?,?,?)"
    ).run(new Date().toISOString(), actor, action, target, detail);
  }

  function isAdmin(req, res, next) {
    if (req.user?.role !== "admin")
      return res.status(403).json({ message: "No permission" });
    next();
  }

  function isTeacher(req, res, next) {
    if (!["teacher", "admin"].includes(req.user?.role))
      return res.status(403).json({ message: "No permission" });
    next();
  }

  /* ================= 🔐 ROLE PERMISSION CRUD ================= */

  // admin change role
  app.post("/admin/set-role", verifyToken, isAdmin, (req, res) => {
    const { username, role } = req.body;
    if (!username || !role) return res.json({ success: false });

    db.prepare("UPDATE users SET role=? WHERE username=?").run(role, username);
    audit(req.user.username, "SET_ROLE", username, role);
    res.json({ success: true });
  });

  // teacher CRUD students
  app.post("/teacher/create-student", verifyToken, isTeacher, (req, res) => {
    const { username, name, class: cls, password } = req.body;
    if (!username || !name || !cls || !password)
      return res.json({ success: false });

    db.prepare(
      `
      INSERT INTO users(username,name,class,role,password,locked)
      VALUES(?,?,?,?,?,0)
    `
    ).run(username, name, cls, "student", password);

    audit(req.user.username, "CREATE_STUDENT", username, cls);
    res.json({ success: true });
  });

  /* ================= 📊 ATTENDANCE LOG BY CLASS/SUBJECT ================= */

  // hook: call this after attendance insert
  function logAttendance({ time, className, subject, student, sessionId }) {
    db.prepare(
      `
      INSERT INTO attendance_logs(time,class,subject,student,sessionId)
      VALUES(?,?,?,?,?)
    `
    ).run(time, className, subject, student, sessionId);
  }

  // expose helper for server
  app.locals.logAttendance = logAttendance;

  app.get("/admin/attendance/logs", verifyToken, isAdmin, (req, res) => {
    const rows = db
      .prepare(
        `
        SELECT time,class,subject,student
        FROM attendance_logs
        ORDER BY id DESC LIMIT 500
      `
      )
      .all();
    res.json(rows);
  });

  /* ================= 📥 EXPORT LOGS EXCEL ================= */

  app.get(
    "/admin/export/logs-excel",
    verifyToken,
    isAdmin,
    async (req, res) => {
      const rows = db
        .prepare("SELECT time,user,action FROM logs ORDER BY id DESC")
        .all();

      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Admin Logs");

      ws.addRow(["Thời gian", "User", "Hành động"]);
      rows.forEach((r) => ws.addRow([r.time, r.user, r.action]));

      res.setHeader(
        "Content-Disposition",
        `attachment; filename="admin_logs.xlsx"`
      );
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );
      await wb.xlsx.write(res);
      res.end();
    }
  );

  /* ================= 🧾 AUDIT TRAIL ================= */

  app.get("/admin/audit", verifyToken, isAdmin, (req, res) => {
    const rows = db
      .prepare(
        `
        SELECT time,actor,action,target,detail
        FROM audit ORDER BY id DESC LIMIT 300
      `
      )
      .all();
    res.json(rows);
  });

  /* ================= 🗃 AUTO BACKUP DB ================= */

  const DB_FILE = path.join(process.cwd(), "attendance.db");
  const BACKUP_DIR = path.join(process.cwd(), "backups");
  fs.mkdirSync(BACKUP_DIR, { recursive: true });

  setInterval(() => {
    try {
      const name =
        "backup_" + new Date().toISOString().replace(/[:.]/g, "-") + ".db";
      fs.copyFileSync(DB_FILE, path.join(BACKUP_DIR, name));
      console.log("🗃 DB backup:", name);
    } catch (e) {
      console.log("Backup error:", e.message);
    }
  }, 1000 * 60 * 10); // mỗi 10 phút

  console.log("✅ Admin plus routes loaded");
}
