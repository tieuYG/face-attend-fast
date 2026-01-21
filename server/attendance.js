import fs from "fs";

const FILE = "server/data/attendance.json";

/* ================= HELPERS ================= */
function read() {
  if (!fs.existsSync(FILE)) return [];
  return JSON.parse(fs.readFileSync(FILE));
}

function write(data) {
  fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
}

/* ================= SAVE ATTENDANCE ================= */
// body: { username, name, class, subject, status }
export function saveAttendance(req, res) {
  const list = read();

  const item = {
    username: req.body.username,
    name: req.body.name || "",
    class: req.body.class,
    subject: req.body.subject || "",
    status: req.body.status || "Có mặt",
    time: new Date().toISOString(),
  };

  list.push(item);
  write(list);

  res.json({ ok: true });
}

/* ================= GET BY CLASS ================= */
// /attendance/class/:className
export function getAttendanceByClass(req, res) {
  const list = read();
  const cls = req.params.className;

  res.json(list.filter((x) => x.class === cls));
}

/* ================= GET BY DATE ================= */
// /attendance/date/:yyyy-mm-dd
export function getAttendanceByDate(req, res) {
  const list = read();
  const d = req.params.date;

  res.json(list.filter((x) => x.time.startsWith(d)));
}

/* ================= GET ALL ================= */
// /attendance/all
export function getAllAttendance(req, res) {
  res.json(read());
}

/* ================= CLEAR ================= */
// /attendance/clear
export function clearAttendance(req, res) {
  write([]);
  res.json({ success: true });
}
