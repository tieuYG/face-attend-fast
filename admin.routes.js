import fs from "fs";
import path from "path";
import multer from "multer";
import bcrypt from "bcrypt";

/* ================= INIT ADMIN TABLES ================= */

export function initAdmin(app, db, verifyToken) {
  try {
    db.prepare(`ALTER TABLE users ADD COLUMN locked INTEGER DEFAULT 0`).run();
  } catch {}
  try {
    db.prepare(`ALTER TABLE users ADD COLUMN avatar TEXT DEFAULT ''`).run();
  } catch {}

  db.prepare(
    `
    CREATE TABLE IF NOT EXISTS logs(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      time TEXT,
      user TEXT,
      action TEXT
    )
  `
  ).run();

  const AVATAR_DIR = path.join(process.cwd(), "public/avatars");
  fs.mkdirSync(AVATAR_DIR, { recursive: true });

  app.use("/avatars", require("express").static(AVATAR_DIR));

  function addLog(user, action) {
    db.prepare("INSERT INTO logs(time,user,action) VALUES(?,?,?)").run(
      new Date().toISOString(),
      user,
      action
    );
  }

  function isAdmin(req, res, next) {
    if (req.user?.role !== "admin")
      return res.status(403).json({ success: false, message: "No permission" });
    next();
  }

  /* ================= MULTER AVATAR ================= */

  const storage = multer.diskStorage({
    destination: (_, __, cb) => cb(null, AVATAR_DIR),
    filename: (req, file, cb) => {
      cb(null, req.user.username + path.extname(file.originalname));
    },
  });
  const upload = multer({ storage });

  /* ================= USERS LIST ================= */

  app.get("/admin/excel/users", verifyToken, isAdmin, (req, res) => {
    const all = db
      .prepare(
        "SELECT username,name,class,role,locked,avatar FROM users ORDER BY role"
      )
      .all();

    res.json({
      students: all.filter((u) => u.role === "student"),
      teachers: all.filter((u) => u.role === "teacher"),
      admins: all.filter((u) => u.role === "admin"),
    });
  });

  /* ================= CREATE USER ================= */

  app.post("/admin/create-user", verifyToken, isAdmin, (req, res) => {
    const { username, name, class: cls, role } = req.body;
    if (!username || !name || !role)
      return res.json({ success: false, message: "Thiếu dữ liệu" });

    const pass = Math.random().toString(36).slice(-8);
    const hash = bcrypt.hashSync(pass, 10);

    try {
      db.prepare(
        `
        INSERT INTO users(username,name,class,role,password,locked)
        VALUES(?,?,?,?,?,0)
      `
      ).run(username, name, cls || "", role, hash);

      addLog(req.user.username, `Tạo user ${username} (${role})`);
      res.json({ success: true, password: pass });
    } catch {
      res.json({ success: false, message: "User đã tồn tại" });
    }
  });

  /* ================= DELETE USER ================= */

  app.post("/admin/delete-user", verifyToken, isAdmin, (req, res) => {
    const { username } = req.body;
    if (!username) return res.json({ success: false });

    db.prepare("DELETE FROM users WHERE username=?").run(username);
    addLog(req.user.username, `Xoá user ${username}`);
    res.json({ success: true });
  });

  /* ================= RESET PASSWORD ================= */

  app.post("/admin/reset-password", verifyToken, isAdmin, (req, res) => {
    const { username } = req.body;
    if (!username) return res.json({ success: false });

    const newPass = Math.random().toString(36).slice(-8);
    const hash = bcrypt.hashSync(newPass, 10);

    db.prepare("UPDATE users SET password=? WHERE username=?").run(
      hash,
      username
    );

    addLog(req.user.username, `Reset mật khẩu ${username}`);
    res.json({ success: true, newPassword: newPass });
  });

  /* ================= LOCK / UNLOCK ================= */

  app.post("/admin/toggle-lock", verifyToken, isAdmin, (req, res) => {
    const { username } = req.body;
    const u = db
      .prepare("SELECT locked FROM users WHERE username=?")
      .get(username);
    if (!u) return res.json({ success: false });

    const nv = u.locked ? 0 : 1;
    db.prepare("UPDATE users SET locked=? WHERE username=?").run(nv, username);

    addLog(req.user.username, `${nv ? "Khoá" : "Mở"} user ${username}`);
    res.json({ success: true });
  });

  /* ================= UPLOAD AVATAR ================= */

  app.post(
    "/admin/upload-avatar",
    verifyToken,
    isAdmin,
    upload.single("file"),
    (req, res) => {
      const url = "/avatars/" + req.file.filename;
      db.prepare("UPDATE users SET avatar=? WHERE username=?").run(
        url,
        req.user.username
      );

      addLog(req.user.username, "Upload avatar");
      res.json({ success: true, url });
    }
  );

  /* ================= LOGS ================= */

  app.get("/admin/logs", verifyToken, isAdmin, (req, res) => {
    const rows = db
      .prepare("SELECT time,user,action FROM logs ORDER BY id DESC LIMIT 200")
      .all();
    res.json(rows);
  });

  console.log("✅ Admin routes loaded");
}
