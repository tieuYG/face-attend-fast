import json
from datetime import datetime

DB = "attendance.json"

def save_attendance(student_id, class_name, subject, percent):
    try:
        with open(DB, "r", encoding="utf-8") as f:
            data = json.load(f)
    except:
        data = []

    data.append({
        "student_id": student_id,
        "class": class_name,
        "subject": subject,
        "percent": percent,
        "time": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    })

    with open(DB, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
