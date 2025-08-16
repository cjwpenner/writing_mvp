from fastapi import FastAPI, UploadFile, File, HTTPException, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, PlainTextResponse
from pydantic import BaseModel
from typing import List, Dict
from dotenv import load_dotenv
from pathlib import Path
import os, re
import time

# optional parsers
from bs4 import BeautifulSoup
from html2text import HTML2Text
from docx import Document as DocxDocument

# OpenAI client (>=1.0)
from openai import OpenAI

load_dotenv()
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")
if not OPENAI_API_KEY:
    raise RuntimeError("OPENAI_API_KEY missing in backend/.env")

client = OpenAI(api_key=OPENAI_API_KEY)

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- in-memory stores for MVP ---
DOCS: Dict[str, str] = {}
STORY_BIBLE: str = ""
@app.get("/sse-test")
def sse_test():
    def gen():
        yield "data: hello 1\n\n"
        time.sleep(0.3)
        yield "data: hello 2\n\n"
        time.sleep(0.3)
        yield "data: [END]\n\n"
    return StreamingResponse(gen(), media_type="text/event-stream")

@app.get("/health")
def health():
    return {"ok": True}

# ---------- file ingest ----------
def read_txt(p: bytes) -> str:
    return p.decode("utf-8", errors="ignore")

def read_docx_bytes(b: bytes) -> str:
    tmp = Path("uploads/__tmp__.docx")
    tmp.parent.mkdir(parents=True, exist_ok=True)
    tmp.write_bytes(b)
    doc = DocxDocument(tmp)
    tmp.unlink(missing_ok=True)
    return "\n".join(p.text for p in doc.paragraphs)

def read_html_bytes(b: bytes) -> str:
    raw = b.decode("utf-8", errors="ignore")
    h = HTML2Text(); h.ignore_links = False
    text = h.handle(raw) or ""
    if not text.strip():
        soup = BeautifulSoup(raw, "html.parser")
        text = soup.get_text("\n")
    return text

@app.post("/ingest")
async def ingest(files: List[UploadFile] = File(...)):
    imported = []
    for f in files:
        data = await f.read()
        ext = Path(f.filename).suffix.lower()
        if ext == ".docx": text = read_docx_bytes(data)
        elif ext in (".html", ".htm"): text = read_html_bytes(data)
        elif ext in (".txt", ".md"): text = read_txt(data)
        else: raise HTTPException(400, f"Unsupported file type: {ext}")
        DOCS[f.filename] = text
        imported.append({"id": f.filename, "name": f.filename, "chars": len(text)})
    return {"docs": imported}

# ---------- summarize (story bible) ----------
class SummReq(BaseModel):
    manuscript: str
    model: str = "gpt-4o-mini"

@app.post("/summarize")
def summarize(req: SummReq):
    sys = "Summarize the manuscript into a compact STORY BIBLE (characters, relationships, locations, ongoing threads, voice)."
    usr = f"[MANUSCRIPT]\n{req.manuscript[-16000:]}"
    resp = client.chat.completions.create(
        model=req.model,
        messages=[{"role":"system","content":sys},{"role":"user","content":usr}],
        temperature=0.2,
        max_tokens=900,
    )
    global STORY_BIBLE
    STORY_BIBLE = resp.choices[0].message.content.strip()
    return {"story_bible": STORY_BIBLE}

# ---------- continue (streaming) ----------
def chunk_text(text: str, size: int = 1400, overlap: int = 200):
    text = re.sub(r"\s+", " ", text).strip()
    out, i = [], 0
    while i < len(text):
        out.append(text[i:i+size])
        i = max(i+size-overlap, len(text))
    return out

def score_chunk(query: str, chunk: str) -> int:
    terms = set(re.findall(r"[a-zA-Z][a-zA-Z'-]+", query.lower()))
    cc = chunk.lower()
    return sum(cc.count(t) for t in terms)

def select_relevant(docs: Dict[str,str], selected_ids: List[str], query: str, max_chars: int = 3500):
    chunks = []
    for name in selected_ids:
        text = docs.get(name, "")
        chunks.extend(chunk_text(text))
    ranked = sorted(chunks, key=lambda c: score_chunk(query, c), reverse=True)
    out, total = [], 0
    for ch in ranked:
        if total + len(ch) + 2 > max_chars: continue
        out.append(ch); total += len(ch) + 2
        if total >= max_chars: break
    return "\n\n".join(out)

class ContinueReq(BaseModel):
    manuscript: str
    notes: str = ""
    selected_doc_ids: List[str] = []
    model: str = "gpt-4o-mini"
    temperature: float = 0.9
    max_tokens: int = 1200
    scene_hint: str = ""

@app.post("/reset")
def reset_all():
    DOCS.clear()
    global STORY_BIBLE
    STORY_BIBLE = ""
    return {"ok": True, "docs": 0, "story_bible": ""}

@app.post("/bible/clear")
def clear_bible():
    global STORY_BIBLE
    STORY_BIBLE = ""
    return {"ok": True}

@app.post("/continue")
def continue_stream(req: ContinueReq):
    manuscript_tail = (req.manuscript or "")[-8000:]
    retrieved = select_relevant(DOCS, req.selected_doc_ids, manuscript_tail, max_chars=3500)

    context_pack = ""
    if STORY_BIBLE: context_pack += "[STORY_BIBLE]\n" + STORY_BIBLE + "\n\n"
    if req.notes:   context_pack += "[NOTES]\n" + req.notes + "\n\n"
    if retrieved:   context_pack += "[REFERENCES]\n" + retrieved + "\n\n"

    system_prompt = (
        "You are a co-author. The USER's manuscript text is canon and overrides all other context. "
        "Continue the story in the same voice, POV, tense. No meta commentary; output story prose only."
    )
    user_prompt = (
        f"[MANUSCRIPT_TAIL]\n{manuscript_tail}\n\n"
        f"[CONTEXT_PACK]\n{context_pack}\n"
        f"[INSTRUCTION]\nContinue with a new scene. {req.scene_hint}"
    )

    def sse():
        got = False
        print("[/continue] start stream", flush=True)
        try:
            stream = client.chat.completions.create(
                model=req.model,
                messages=[
                    {"role":"system","content":system_prompt},
                    {"role":"user","content":user_prompt},
                ],
                temperature=req.temperature,
                max_tokens=req.max_tokens,
                stream=True,
            )
            for chunk in stream:
                delta = ""
                try:
                    delta = chunk.choices[0].delta.content or ""
                except Exception:
                    delta = getattr(chunk.choices[0], "text", "") or ""
                if delta:
                    got = True
                    print("[/continue] Δ", repr(delta[:40]), flush=True)
                    yield f"data: {delta}\n\n"
        except Exception as e:
            print("[/continue] stream error:", e, flush=True)

        if not got:
            try:
                print("[/continue] no deltas -> fallback non-stream", flush=True)
                resp = client.chat.completions.create(
                    model=req.model,
                    messages=[
                        {"role":"system","content":system_prompt},
                        {"role":"user","content":user_prompt},
                    ],
                    temperature=req.temperature,
                    max_tokens=req.max_tokens,
                    stream=False,
                )
                text = resp.choices[0].message.content or ""
                if text:
                    yield f"data: {text}\n\n"
            except Exception as e:
                yield f"data: [ERROR] {str(e)}\n\n"

        print("[/continue] END", flush=True)
        yield "data: [END]\n\n"

    return StreamingResponse(sse(), media_type="text/event-stream")

@app.post("/bible/clear")
def clear_bible():
    global STORY_BIBLE
    STORY_BIBLE = ""
    return {"ok": True}

@app.post("/reset")
def reset_all():
    DOCS.clear()
    global STORY_BIBLE
    STORY_BIBLE = ""
    return {"ok": True, "docs": 0, "story_bible": ""}

    # OpenAI streaming → SSE
    def sse():
        stream = client.chat.completions.create(
            model=req.model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=req.temperature,
            max_tokens=req.max_tokens,
            stream=True,
        )
        for chunk in stream:
            delta = ""
            try:
                delta = chunk.choices[0].delta.content or ""
            except Exception:
                # some SDKs use text on non-chat; safe no-op fallback
                delta = getattr(chunk.choices[0], "text", "") or ""
            if delta:
                # send exactly what we got; no trimming or extra newlines
                yield f"data: {delta}\n\n"
        yield "data: [END]\n\n"

    return StreamingResponse(sse(), media_type="text/event-stream")

# ---------- context preview (not simple) ----------
@app.post("/context-preview")
def context_preview(req: ContinueReq = Body(...)):
    manuscript_tail = (req.manuscript or "")[-8000:]
    retrieved = select_relevant(
        DOCS,
        req.selected_doc_ids,
        manuscript_tail,
        max_chars=3500
    )

    # Build the same context pack used by /continue
    context_pack = ""
    if STORY_BIBLE:
        context_pack += "[STORY_BIBLE]\n" + STORY_BIBLE + "\n\n"
    if req.notes:
        context_pack += "[NOTES]\n" + req.notes + "\n\n"
    if retrieved:
        context_pack += "[REFERENCES]\n" + retrieved + "\n\n"

    # (Optional) also expose the exact prompts you send
    system_prompt = (
        "You are a co-author. The USER's manuscript text is canon and overrides all other context. "
        "Continue the story in the same voice, POV, tense. No meta commentary; output story prose only."
    )
    user_prompt = (
        f"[MANUSCRIPT_TAIL]\n{manuscript_tail}\n\n"
        f"[CONTEXT_PACK]\n{context_pack}\n"
        f"[INSTRUCTION]\nContinue with a new scene. {req.scene_hint}"
    )

    return {
        "model": req.model,
        "temperature": req.temperature,
        "max_tokens": req.max_tokens,
        "manuscript_tail": manuscript_tail,
        "context_pack": context_pack,
        "system_prompt": system_prompt,
        "user_prompt": user_prompt
    }
