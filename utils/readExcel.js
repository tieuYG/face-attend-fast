import fs from "fs";

const FILE = "server/data/sessions.json";

/* ===== Utils ===== */
function read() {
  if (!fs.existsSync(FILE)) return [];
  return JSON.parse(fs.readFileSync(FILE));
}

function write(data) {
  fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
}

/* ===== START SESSION =====
   data: { className, subject }
*/
export function startSession(data, res, io) {
  let sessions = read();

  // ❌ Xoá phiên cũ của lớp này (nếu có)
  sessions = sessions.filter((s) => s.class !== data.className);

  const session = {
    class: data.className,
    subject: data.subject,
    active: true,
    startedAt: Date.now(),
  };

  sessions.push(session);
  write(sessions);

  // 🔔 Notify realtime
  io.emit("session:update", session);

  res.json({ ok: true, session });
}

/* ===== STOP SESSION =====
   data: { className }
*/
export function stopSession(data, res, io) {
  let sessions = read();

  const before = sessions.length;
  sessions = sessions.filter((s) => s.class !== data.className);

  write(sessions);

  // 🔔 Notify realtime
  io.emit("session:update");

  res.json({ ok: true, stopped: before !== sessions.length });
}

/* ===== GET ACTIVE SESSIONS ===== */
export function getActiveSessions(req, res) {
  const sessions = read().filter((s) => s.active);
  res.json(sessions);
}
