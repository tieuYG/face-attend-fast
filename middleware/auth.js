import jwt from "jsonwebtoken";
const SECRET = "pkb_secret";

export function authAdmin(req, res, next) {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    const data = jwt.verify(token, SECRET);
    if (data.role !== "admin") throw 0;
    req.user = data;
    next();
  } catch {
    res.status(401).json({ success: false, message: "Unauthorized" });
  }
}

export function authAny(req, res, next) {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    req.user = jwt.verify(token, SECRET);
    next();
  } catch {
    res.status(401).json({ success: false });
  }
}

export const SECRET_KEY = SECRET;
