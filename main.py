from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import pandas as pd
from datetime import datetime
import os

DATA_FILE = "data.xlsx"

app = FastAPI()

# ===== CORS =====
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # cho phép frontend localhost:3000
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ===== Utils =====
def read(sheet):
    if not os.path.exists(DATA_FILE):
        return pd.DataFrame()
    try:
        return pd.read_excel(DATA_FILE, sheet_name=sheet)
    except:
        return pd.DataFrame()

def write(sheet, df):
    mode = "a" if os.path.exists(DATA_FILE) else "w"
    with pd.ExcelWriter(DATA_FILE, engine="openpyxl", mode=mode, if_sheet_exists="replace") as w:
        df.to_excel(w, sheet_name=sheet, index=False)

# ===== Session state =====
session = {
    "on": False,
    "class": None,
    "subject": None
}

CURRENT_TEACHER = "gv01"  # tạm fix

# ===== Models =====
class StartReq(BaseModel):
    class_: str | None = None
    subject: str

class EditReq(BaseModel):
    student: str

# ===== API =====

@app.get("/me")
def me():
    df = read("Teachers")
    if df.empty:
        return {"username": CURRENT_TEACHER, "name": "Teacher"}

    t = df[df["username"] == CURRENT_TEACHER]
    if t.empty:
        return {"username": CURRENT_TEACHER, "name": CURRENT_TEACHER}

    r = t.iloc[0]
    return {
        "username": r.get("username", ""),
        "name": r.get("name", ""),
        "email": r.get("email", ""),
        "role": "teacher"
    }

# ===== SESSION =====

@app.post("/teacher/session/start")
def start_session(data: dict):
    if session["on"]:
        return {"success": False, "msg": "Session already on"}

    cls = data.get("class")
    subject = data.get("subject")

    if not cls or not subject:
        return {"success": False, "msg": "Missing class or subject"}

    session["on"] = True
    session["class"] = cls
    session["subject"] = subject

    # reset present = False cho lớp đó
    df = read("Students")
    if not df.empty:
        if "present" not in df.columns:
            df["present"] = False
        df.loc[df["class"] == cls, "present"] = False
        write("Students", df)

    return {"success": True}

@app.post("/teacher/session/stop")
def stop_session():
    if not session["on"]:
        return {"success": False}

    df = read("Students")
    total = 0
    if not df.empty:
        dfc = df[df["class"] == session["class"]]
        if "present" in dfc.columns:
            total = int(dfc["present"].sum())

    his = read("History")
    if his.empty:
        his = pd.DataFrame(columns=["date", "class", "subject", "total"])

    his = pd.concat([his, pd.DataFrame([{
        "date": datetime.now().strftime("%d/%m/%Y %H:%M"),
        "class": session["class"],
        "subject": session["subject"],
        "total": total
    }])], ignore_index=True)

    write("History", his)

    session["on"] = False
    session["class"] = None
    session["subject"] = None

    return {"success": True}

@app.get("/teacher/session/attendance")
def attendance():
    if not session["on"]:
        return []

    df = read("Students")
    if df.empty:
        return []

    if "present" not in df.columns:
        df["present"] = False

    dfc = df[df["class"] == session["class"]]
    return dfc[["username", "name", "present"]].fillna("").to_dict(orient="records")

# ===== EDIT ATTENDANCE =====

@app.post("/teacher/attendance/edit")
def edit_att(req: EditReq):
    df = read("Students")
    if df.empty:
        return {"success": False}

    if "present" not in df.columns:
        df["present"] = False

    idx = df[df["username"] == req.student].index
    if len(idx):
        i = idx[0]
        df.at[i, "present"] = not bool(df.at[i, "present"])
        write("Students", df)

        log = read("EditLog")
        if log.empty:
            log = pd.DataFrame(columns=["student", "class", "subject", "time", "action"])

        log = pd.concat([log, pd.DataFrame([{
            "student": req.student,
            "class": session["class"],
            "subject": session["subject"],
            "time": datetime.now().strftime("%H:%M:%S %d/%m"),
            "action": "Toggle"
        }])], ignore_index=True)

        write("EditLog", log)

    return {"success": True}

@app.post("/teacher/attendance/delete")
def del_att(req: EditReq):
    df = read("Students")
    if df.empty:
        return {"success": False}

    if "present" not in df.columns:
        df["present"] = False

    df.loc[df["username"] == req.student, "present"] = False
    write("Students", df)

    log = read("EditLog")
    if log.empty:
        log = pd.DataFrame(columns=["student", "class", "subject", "time", "action"])

    log = pd.concat([log, pd.DataFrame([{
        "student": req.student,
        "class": session["class"],
        "subject": session["subject"],
        "time": datetime.now().strftime("%H:%M:%S %d/%m"),
        "action": "Set Absent"
    }])], ignore_index=True)

    write("EditLog", log)

    return {"success": True}

# ===== HISTORY & LOG =====

@app.get("/teacher/history")
def history():
    return read("History").fillna("").to_dict(orient="records")

@app.get("/teacher/editlog")
def editlog():
    return read("EditLog").fillna("").to_dict(orient="records")

# ===== STATS (demo) =====

@app.get("/teacher/stats")
def stats(range: str = "week"):
    return {
        "labels": ["Buổi 1", "Buổi 2", "Buổi 3"],
        "data": [20, 22, 19]
    }
