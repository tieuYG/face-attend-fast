import Database from "better-sqlite3";

// Tạo / mở file DB
export const db = new Database("attendance.db");

// ================= USERS =================
db.prepare(
  `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE,
  name TEXT,
  role TEXT,     -- 'student' | 'teacher' | 'admin'
  class TEXT
)
`
).run();

// ================= SESSIONS =================
db.prepare(
  `
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher TEXT,
  class TEXT,
  subject TEXT,
  startTime INTEGER,
  active INTEGER   -- 1 = ON, 0 = OFF
)
`
).run();

// ================= ATTENDANCE =================
db.prepare(
  `
CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sessionId INTEGER,
  student TEXT,
  percent REAL,
  time INTEGER,
  image TEXT
)
`
).run();

console.log("✅ SQLite DB ready: attendance.db");
