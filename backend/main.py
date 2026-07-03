from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.responses import Response, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
import fitz  # PyMuPDF
import io
import json
import traceback

app = FastAPI(title="PDF Editor API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "app://.", "file://"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def pdf_response(doc: fitz.Document, filename: str) -> Response:
    buf = io.BytesIO()
    doc.save(buf)
    doc.close()
    return Response(
        content=buf.getvalue(), media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )


@app.get("/health")
def health():
    return {"status": "ok"}


# ── Merge / Split ──────────────────────────────────────────────────────────────

@app.post("/merge")
async def merge_pdfs(files: list[UploadFile] = File(...)):
    out = fitz.open()
    for f in files:
        src = fitz.open(stream=await f.read(), filetype="pdf")
        out.insert_pdf(src); src.close()
    return pdf_response(out, "merged.pdf")


@app.post("/split")
async def split_pdf(file: UploadFile = File(...), pages: str = Form(...)):
    src = fitz.open(stream=await file.read(), filetype="pdf")
    out = fitz.open()
    nums: list[int] = []
    for part in pages.split(","):
        part = part.strip()
        if "-" in part:
            a, b = part.split("-"); nums.extend(range(int(a)-1, int(b)))
        else:
            nums.append(int(part)-1)
    out.insert_pdf(src, from_page=min(nums), to_page=max(nums))
    src.close()
    return pdf_response(out, "split.pdf")


# ── Page operations ────────────────────────────────────────────────────────────

@app.post("/rotate")
async def rotate_pages(
    file: UploadFile = File(...),
    pages: str = Form(...),      # "1,3,5" (1-based) or "all"
    angle: int = Form(...),      # 90, 180, 270, -90
):
    doc = fitz.open(stream=await file.read(), filetype="pdf")
    targets = range(doc.page_count) if pages == "all" else [int(p)-1 for p in pages.split(",")]
    for i in targets:
        page = doc[i]
        page.set_rotation((page.rotation + angle) % 360)
    return pdf_response(doc, file.filename or "rotated.pdf")


@app.post("/delete-pages")
async def delete_pages(
    file: UploadFile = File(...),
    pages: str = Form(...),   # "2,4" (1-based, comma-separated)
):
    doc = fitz.open(stream=await file.read(), filetype="pdf")
    # Delete in reverse order so indices stay valid
    indices = sorted({int(p)-1 for p in pages.split(",")}, reverse=True)
    for i in indices:
        if 0 <= i < doc.page_count:
            doc.delete_page(i)
    return pdf_response(doc, file.filename or "edited.pdf")


@app.post("/reorder")
async def reorder_pages(
    file: UploadFile = File(...),
    order: str = Form(...),   # "3,1,2" (1-based new order)
):
    src = fitz.open(stream=await file.read(), filetype="pdf")
    out = fitz.open()
    for idx in [int(p)-1 for p in order.split(",")]:
        out.insert_pdf(src, from_page=idx, to_page=idx)
    src.close()
    return pdf_response(out, file.filename or "reordered.pdf")


# ── Text edits ─────────────────────────────────────────────────────────────────

@app.post("/apply-text-edits")
async def apply_text_edits(file: UploadFile = File(...), edits: str = Form(...)):
    try:
        doc = fitz.open(stream=await file.read(), filetype="pdf")
        edit_list = json.loads(edits)
    except Exception:
        raise HTTPException(422, detail=traceback.format_exc())
    try:
        for edit in edit_list:
            page = doc[edit["page"] - 1]
            rs = edit["renderScale"]
            x0, y0 = edit["canvasX"]/rs, edit["canvasY"]/rs
            x1, y1 = x0 + edit["canvasW"]/rs, y0 + edit["canvasH"]/rs
            page.add_redact_annot(fitz.Rect(x0-1, y0-1, x1+2, y1+2))
            page.apply_redactions(images=fitz.PDF_REDACT_IMAGE_NONE)
            page.insert_text(fitz.Point(x0, y1-1), edit["newText"],
                             fontsize=max(edit["fontSize"]/rs, 4), color=(0,0,0))
        return pdf_response(doc, file.filename or "edited.pdf")
    except Exception:
        raise HTTPException(500, detail=traceback.format_exc())


# ── Security ───────────────────────────────────────────────────────────────────

@app.post("/protect")
async def protect_pdf(
    file: UploadFile = File(...),
    password: str = Form(...),
):
    doc = fitz.open(stream=await file.read(), filetype="pdf")
    buf = io.BytesIO()
    doc.save(buf, encryption=fitz.PDF_ENCRYPT_AES_256,
             user_pw=password, owner_pw=password)
    doc.close()
    return Response(
        content=buf.getvalue(), media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={file.filename or 'protected.pdf'}"}
    )


@app.post("/unlock")
async def unlock_pdf(
    file: UploadFile = File(...),
    password: str = Form(...),
):
    doc = fitz.open(stream=await file.read(), filetype="pdf")
    if doc.is_encrypted:
        ok = doc.authenticate(password)
        if not ok:
            raise HTTPException(401, detail="Wrong password")
    buf = io.BytesIO()
    doc.save(buf, encryption=fitz.PDF_ENCRYPT_NONE)
    doc.close()
    return Response(
        content=buf.getvalue(), media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={file.filename or 'unlocked.pdf'}"}
    )


# ── Misc ───────────────────────────────────────────────────────────────────────

@app.post("/compress")
async def compress_pdf(file: UploadFile = File(...)):
    """Reduce PDF file size using garbage collection and stream compression."""
    data = await file.read()
    doc = fitz.open(stream=data, filetype="pdf")
    buf = io.BytesIO()
    doc.save(buf, garbage=4, deflate=True, clean=True, deflate_images=True, deflate_fonts=True)
    doc.close()
    return Response(
        content=buf.getvalue(), media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={file.filename or 'compressed.pdf'}"}
    )


@app.post("/page-count")
async def page_count(file: UploadFile = File(...)):
    doc = fitz.open(stream=await file.read(), filetype="pdf")
    n = doc.page_count; doc.close()
    return JSONResponse({"pages": n})
