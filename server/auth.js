import jwt from "jsonwebtoken";

export const SECRET = "SECRET_KEY";

/* ================= VERIFY TOKEN ================= */
export function verifyToken(req, res, next) {
  const auth = req.headers.authorization;

  if (!auth || !auth.startsWith("Bearer "))
    return res.status(401).json({ success: false, message: "No token" });

  const token = auth.split(" ")[1];

  try {
    const decoded = jwt.verify(token, SECRET);
    req.user = decoded; // { username, role, ... }
    next();
  } catch (err) {
    return res
      .status(403)
      .json({ success: false, message: "Invalid or expired token" });
  }
}

/* ================= ROLE GUARDS ================= */
export function authAdmin(req, res, next) {
  verifyToken(req, res, () => {
    if (req.user.role !== "admin") return res.sendStatus(403);
    next();
  });
}

export function authTeacher(req, res, next) {
  verifyToken(req, res, () => {
    if (req.user.role !== "teacher") return res.sendStatus(403);
    next();
  });
}

export function authStudent(req, res, next) {
  verifyToken(req, res, () => {
    if (req.user.role !== "student") return res.sendStatus(403);
    next();
  });
}
