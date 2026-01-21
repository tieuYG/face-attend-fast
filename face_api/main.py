from fastapi import FastAPI, UploadFile
import cv2
import numpy as np
from insightface.app import FaceAnalysis

app = FastAPI()
face = FaceAnalysis(name="buffalo_l")
face.prepare(ctx_id=0)

@app.post("/verify-face")
async def verify(file: UploadFile):
    img = np.frombuffer(await file.read(), np.uint8)
    img = cv2.imdecode(img, cv2.IMREAD_COLOR)

    faces = face.get(img)

    if len(faces) != 1:
        return {"ok": False, "reason": "No or multiple faces"}

    f = faces[0]
    if f.det_score < 0.6:
        return {"ok": False, "reason": "Fake image"}

    return {"ok": True}
