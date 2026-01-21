import fs from "fs";
import path from "path";

const FILE = path.join("server", "data", "sessions.json");

/* ===== Utils ===== */
function read() {
  if (!fs.existsSync(FILE)) return [];
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return [];
  }
}

function write(data) {
  fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
}

/* ===== START SESSION =====
 data: { className, teacher, subjects }
*/
export function startSession(data, res, io) {
  let sessions = read();

  // ❌ đóng phiên cũ của lớp này
  sessions = sessions.map((s) =>
    s.className === data.className ? { ...s, active: false } : s
  );

  const session = {
    className: data.className,
    active: true,
    teacher: data.teacher,
    subjects: Array.isArray(data.subjects) ? data.subjects : [data.subjects],
    start: new Date().toISOString(),
  };

  sessions.push(session);
  write(sessions);

  // 🔔 realtime cho HS
  io.emit("session:open", session);

  res.json({ ok: true, session });
}

/* ===== STOP SESSION =====
 data: { className }
*/
export function stopSession(data, res, io) {
  let sessions = read();
  let stopped = false;

  sessions = sessions.map((s) => {
    if (s.className === data.className && s.active) {
      stopped = true;
      return { ...s, active: false };
    }
    return s;
  });

  write(sessions);

  // 🔔 realtime đóng phiên
  io.emit("session:close", { className: data.className });

  res.json({ ok: true, stopped });
}

/* ===== GET ACTIVE SESSIONS ===== */
export function getActiveSessions(req, res) {
  const sessions = read().filter((s) => s.active);
  res.json(sessions);
}
