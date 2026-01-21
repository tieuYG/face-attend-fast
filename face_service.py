import os
import cv2
import numpy as np
from insightface.app import FaceAnalysis

BASE_DIR = os.path.dirname(__file__)
FACE_DIR = os.path.join(BASE_DIR, "faces")

app = FaceAnalysis(name="buffalo_l", providers=["CPUExecutionProvider"])
app.prepare(ctx_id=0, det_size=(640, 640))

def get_embedding(img):
    faces = app.get(img)
    if not faces:
        return None
    return faces[0].embedding

def recognize_face(img, student_id):
    emb = get_embedding(img)
    if emb is None:
        return {"matched": False}

    folder = os.path.join(FACE_DIR, student_id)
    if not os.path.exists(folder):
        return {"matched": False}

    best = 999
    for f in os.listdir(folder):
        path = os.path.join(folder, f)
        ref = cv2.imread(path)
        ref_emb = get_embedding(ref)
        if ref_emb is None:
            continue
        dist = np.linalg.norm(emb - ref_emb)
        best = min(best, dist)

    score = max(0, (1 - best) * 100)

    if score >= 60:
        return {
            "matched": True,
            "name": student_id,
            "score": round(score, 1)
        }
    else:
        return {"matched": False}
