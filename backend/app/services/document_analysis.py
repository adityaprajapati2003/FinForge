"""Pure-Python document text extraction, structured investment analysis, and PDF report generation."""

from __future__ import annotations

import io
import json
import re
import shutil
import subprocess
import tempfile
import xml.etree.ElementTree as ET
import zipfile
import zlib
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

from app.core.config import settings
from app.services.ai_agent import get_ai_provider_status

MAX_ANALYSIS_BYTES = 50 * 1024 * 1024  # 50 MB as shown in Investor AI Workspace UI
MAX_ANALYSIS_PAGES = 200
MAX_OCR_PAGES = 30
ALLOWED_ANALYSIS_EXTENSIONS = {".pdf", ".docx", ".pptx", ".txt", ".csv"}
LEGACY_UNSUPPORTED_EXTENSIONS = {".doc", ".ppt"}


class DocumentValidationError(ValueError):
    """Raised when an uploaded analysis document fails extension, size, or format checks."""


def validate_analysis_upload(filename: str, content: bytes) -> str:
    ext = Path(filename or "").suffix.lower()
    if ext in LEGACY_UNSUPPORTED_EXTENSIONS:
        raise DocumentValidationError(
            f"Legacy binary format '{ext}' is not supported. Please convert to '{ext}x' or '.pdf' and re-upload."
        )
    if ext not in ALLOWED_ANALYSIS_EXTENSIONS:
        raise DocumentValidationError(
            f"Unsupported file format '{ext or 'unknown'}'. Supported formats: PDF, DOCX, PPTX, TXT, CSV."
        )
    if not content:
        raise DocumentValidationError("Uploaded file is empty.")
    if len(content) > MAX_ANALYSIS_BYTES:
        raise DocumentValidationError("File exceeds the 50 MB maximum size limit.")
    if ext == ".pdf" and not content.lstrip().startswith(b"%PDF"):
        raise DocumentValidationError("Uploaded .pdf file does not have a valid PDF header.")
    if ext in {".docx", ".pptx"} and not zipfile.is_zipfile(io.BytesIO(content)):
        raise DocumentValidationError(f"Uploaded {ext} file is not a valid Office Open XML archive.")
    return ext


def _extract_pdf_text(content: bytes) -> str:
    chunks: list[str] = []
    # Extract decompressed FlateDecode streams as well as uncompressed content streams.
    stream_pattern = re.compile(rb"stream\r?\n(.*?)\r?\nendstream", re.DOTALL)
    candidate_streams: list[bytes] = [content]
    for match in stream_pattern.finditer(content):
        raw = match.group(1)
        try:
            candidate_streams.append(zlib.decompress(raw))
        except Exception:
            candidate_streams.append(raw)

    tj_pattern = re.compile(rb"\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj")
    tj_array_pattern = re.compile(rb"\[(.*?)\]\s*TJ", re.DOTALL)
    inner_str_pattern = re.compile(rb"\(([^()\\]*(?:\\.[^()\\]*)*)\)")

    def decode_pdf_literal(raw: bytes) -> str:
        text = raw.decode("latin-1", errors="ignore")
        text = (
            text.replace(r"\(", "(")
            .replace(r"\)", ")")
            .replace(r"\\", "\\")
            .replace(r"\n", "\n")
            .replace(r"\r", " ")
            .replace(r"\t", " ")
        )
        return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", " ", text)

    for stream in candidate_streams:
        for m in tj_pattern.finditer(stream):
            s = decode_pdf_literal(m.group(1)).strip()
            if s:
                chunks.append(s)
        for arr in tj_array_pattern.finditer(stream):
            parts = [decode_pdf_literal(item.group(1)) for item in inner_str_pattern.finditer(arr.group(1))]
            joined = "".join(parts).strip()
            if joined:
                chunks.append(joined)

    text = "\n".join(chunks)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return text


def _extract_docx_text(content: bytes) -> str:
    with zipfile.ZipFile(io.BytesIO(content)) as zf:
        if "word/document.xml" not in zf.namelist():
            return ""
        root = ET.fromstring(zf.read("word/document.xml"))
    paragraphs: list[str] = []
    for p in root.iter():
        if p.tag.endswith("}p"):
            texts = [node.text for node in p.iter() if node.tag.endswith("}t") and node.text]
            if texts:
                paragraphs.append("".join(texts).strip())
    return "\n".join(p for p in paragraphs if p)


def _extract_pptx_text(content: bytes) -> str:
    slides: list[str] = []
    with zipfile.ZipFile(io.BytesIO(content)) as zf:
        slide_names = [n for n in zf.namelist() if re.match(r"^ppt/slides/slide\d+\.xml$", n)]
        slide_names.sort(key=lambda n: int(re.search(r"slide(\d+)\.xml$", n).group(1)))
        for idx, name in enumerate(slide_names, 1):
            root = ET.fromstring(zf.read(name))
            texts = [node.text.strip() for node in root.iter() if node.tag.endswith("}t") and node.text and node.text.strip()]
            if texts:
                slides.append(f"Slide {idx}: " + " ".join(texts))
    return "\n\n".join(slides)


def _ocr_png_bytes(png_bytes: bytes) -> tuple[str, str]:
    """Run Tesseract OCR on PNG bytes (English + Hindi if installed). Returns (text, status)."""
    exe = shutil.which("tesseract")
    if not exe:
        return "", "unavailable"
    langs = "eng"
    try:
        lang_out = subprocess.run([exe, "--list-langs"], capture_output=True, text=True, timeout=5)
        available = set(lang_out.stdout.splitlines())
        if "hin" in available and "eng" in available:
            langs = "eng+hin"
    except Exception:
        pass
    try:
        with tempfile.NamedTemporaryFile(suffix=".png", delete=True) as tmp:
            tmp.write(png_bytes)
            tmp.flush()
            res = subprocess.run(
                [exe, tmp.name, "stdout", "-l", langs, "--psm", "6"],
                capture_output=True,
                text=True,
                timeout=20,
            )
            if res.returncode != 0:
                return "", "failed"
            return res.stdout.strip(), "applied"
    except Exception:
        return "", "failed"


def extract_pdf_with_metadata(content: bytes) -> dict[str, Any]:
    """Extract PDF text using PyMuPDF + Tesseract OCR fallback, preserving page numbers."""
    try:
        import pymupdf  # type: ignore
    except ImportError:
        text = _extract_pdf_text(content)
        return {
            "text": text,
            "pages_total": 1 if text else 0,
            "ocr_pages": [],
            "ocr_status": "not_needed" if text else "unavailable",
            "ocr_message": None if text else "PyMuPDF and Tesseract OCR are unavailable in this runtime.",
        }

    try:
        doc = pymupdf.open(stream=content, filetype="pdf")
    except Exception as exc:
        raise DocumentValidationError(f"Malformed or unreadable PDF stream: {exc}") from exc
    page_texts: list[str] = []
    ocr_pages: list[int] = []
    ocr_status = "not_needed"
    ocr_message = None

    try:
        pages_total = len(doc)
        if pages_total > MAX_ANALYSIS_PAGES:
            raise DocumentValidationError(
                f"PDF has {pages_total} pages, exceeding the {MAX_ANALYSIS_PAGES}-page analysis limit."
            )
        for idx, page in enumerate(doc, 1):
            native = (page.get_text("text") or "").strip()
            if len(native) >= 30:
                page_texts.append(f"[Page {idx}]\n{native}")
                continue
            if len(ocr_pages) >= MAX_OCR_PAGES:
                if ocr_message is None:
                    ocr_message = f"OCR fallback was capped at {MAX_OCR_PAGES} scanned pages."
                if native:
                    page_texts.append(f"[Page {idx}]\n{native}")
                continue
            # Scanned / low-text page: render at 200 DPI and run Tesseract OCR
            pix = page.get_pixmap(dpi=200)
            ocr_text, st = _ocr_png_bytes(pix.tobytes("png"))
            if st == "applied" and ocr_text:
                ocr_pages.append(idx)
                ocr_status = "applied"
                combined = f"{native}\n{ocr_text}".strip() if native else ocr_text
                page_texts.append(f"[Page {idx} (OCR)]\n{combined}")
            elif native:
                page_texts.append(f"[Page {idx}]\n{native}")
            else:
                if ocr_status == "not_needed":
                    ocr_status = st
                    if st == "unavailable":
                        ocr_message = "Tesseract OCR binary is not installed; scanned PDF pages could not be read."
                    elif st == "failed":
                        ocr_message = "Tesseract OCR failed on scanned PDF page."
    finally:
        doc.close()

    return {
        "text": "\n\n".join(page_texts).strip(),
        "pages_total": pages_total,
        "ocr_pages": ocr_pages,
        "ocr_status": ocr_status,
        "ocr_message": ocr_message,
    }


def extract_document_with_metadata(filename: str, content: bytes) -> dict[str, Any]:
    ext = Path(filename or "").suffix.lower()
    if ext == ".pdf":
        return extract_pdf_with_metadata(content)
    try:
        text = extract_document_text(filename, content)
    except DocumentValidationError:
        raise
    except Exception as exc:
        raise DocumentValidationError(f"Malformed or unreadable {ext or 'document'} file: {exc}") from exc
    return {"text": text, "pages_total": 1 if text else 0, "ocr_pages": [], "ocr_status": "not_needed", "ocr_message": None}


def extract_document_text(filename: str, content: bytes) -> str:
    ext = Path(filename or "").suffix.lower()
    if ext == ".pdf":
        return extract_pdf_with_metadata(content)["text"]
    if ext == ".docx":
        return _extract_docx_text(content)
    if ext == ".pptx":
        return _extract_pptx_text(content)
    if ext in {".txt", ".csv"}:
        return content.decode("utf-8", errors="replace").strip()
    raise DocumentValidationError(f"Unsupported file extension '{ext}'.")


def _build_deterministic_analysis(title: str, text: str, status_info: dict[str, Any]) -> dict[str, Any]:
    clean = " ".join(text.split())
    excerpt = clean[:1200] + ("..." if len(clean) > 1200 else "")
    lower = clean.lower()

    signals = {
        "financial_mentions": re.findall(r"(?:₹|\$|INR|USD|ARR|MRR|revenue|margin|burn|runway|EBITDA)\s*[\d,.]+\s*[KMBkmbCrL]?", clean)[:10],
        "has_problem_solution": any(k in lower for k in ("problem", "solution", "pain point")),
        "has_market": any(k in lower for k in ("tam", "sam", "som", "market", "cagr")),
        "has_traction": any(k in lower for k in ("customers", "users", "traction", "growth", "retention", "arr", "mrr")),
        "has_team": any(k in lower for k in ("founder", "ceo", "cto", "team", "experience")),
    }
    missing = []
    if not signals["financial_mentions"]:
        missing.append("Explicit revenue, burn rate, or unit-economics figures were not detected in the extracted text.")
    if not signals["has_market"]:
        missing.append("Market sizing (TAM/SAM/SOM) and competitive positioning need verification.")
    if not signals["has_traction"]:
        missing.append("Verified customer traction, retention, or cohort metrics were not found.")
    if not signals["has_team"]:
        missing.append("Founding team background and execution track record require verification.")

    questions = [
        "What portion of reported revenue is recurring vs. one-time, and what is net dollar retention?",
        "What are the primary customer acquisition channels, CAC, and payback period?",
        "What regulatory, compliance, or concentration risks apply to the core product?",
    ]

    return {
        "mode": "deterministic_extraction",
        "provider_status": status_info,
        "character_count": len(text),
        "word_count": len(clean.split()) if clean else 0,
        "found_in_document": {
            "executive_summary": excerpt or "No extractable text was found (the document may be scanned images).",
            "financial_signals": signals["financial_mentions"],
            "sections_detected": [k.replace("has_", "") for k, v in signals.items() if k.startswith("has_") and v],
        },
        "ai_interpretation": {
            "status": "unavailable" if not status_info.get("configured") else "pending",
            "note": status_info.get("message") or "Configure Ollama or xAI/Grok to generate full LLM synthesis.",
        },
        "missing_information": missing,
        "due_diligence_questions": questions,
        "requires_external_verification": [
            "Audited financial statements and bank/GST filings",
            "Customer reference calls and churn verification",
            "Cap table and IP ownership verification",
        ],
        "confidence_limitations": (
            "Extracted deterministically from uploaded text without generative AI synthesis. "
            "No financial figures or customer claims were invented."
        ),
    }


def _call_llm_analysis(title: str, text: str, status_info: dict[str, Any]) -> dict[str, Any]:
    prompt = (
        "You are FinForge's investment diligence analyst. Analyze ONLY the supplied document text below. "
        "NEVER invent revenue, customers, market size, or team credentials. If something is absent, say 'Not disclosed in document'. "
        "Return a valid JSON object with keys: executive_summary, company_overview, problem_solution, business_model, "
        "product_technology, market_opportunity, target_customers, competitive_landscape, business_traction, "
        "revenue_financials, team_analysis, growth_potential, investment_highlights (list), risks_concerns (list), "
        "missing_evidence (list), due_diligence_questions (list), recommendation, confidence_limitations.\n\n"
        f"Document Title: {title}\n\nDocument Text (truncated to 12000 chars):\n{text[:12000]}"
    )
    provider = status_info["provider"]
    model = status_info["model"]
    timeout = float(settings.ai_timeout_seconds or 30.0)

    if provider == "ollama":
        url = f"{settings.ollama_base_url.rstrip('/')}/api/generate"
        resp = httpx.post(url, json={"model": model, "prompt": prompt, "stream": False, "format": "json"}, timeout=timeout)
        resp.raise_for_status()
        raw = resp.json().get("response", "{}")
    elif provider == "gemini":
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        resp = httpx.post(
            url,
            params={"key": settings.gemini_api_key.strip()},
            json={
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.2, "responseMimeType": "application/json"},
            },
            timeout=timeout,
        )
        resp.raise_for_status()
        candidates = resp.json().get("candidates") or []
        parts = ((candidates[0].get("content") or {}).get("parts") or []) if candidates else []
        raw = (parts[0].get("text") if parts else "{}") or "{}"
    elif provider in {"xai", "groq"}:
        base_url = settings.groq_base_url.rstrip("/") if provider == "groq" else settings.xai_base_url.rstrip("/")
        api_key = settings.groq_api_key.strip() if provider == "groq" else settings.xai_api_key.strip()
        url = f"{base_url}/chat/completions"
        headers = {"Authorization": f"Bearer {api_key}"}
        resp = httpx.post(
            url,
            headers=headers,
            json={
                "model": model,
                "messages": [{"role": "user", "content": prompt}],
                "response_format": {"type": "json_object"},
                "temperature": 0.2,
            },
            timeout=timeout,
        )
        resp.raise_for_status()
        raw = resp.json()["choices"][0]["message"]["content"]
    else:
        raise RuntimeError("Unsupported AI provider")

    parsed = json.loads(raw)
    return {
        "mode": "ai_synthesized",
        "provider_status": status_info,
        "found_in_document": {"executive_summary": parsed.get("executive_summary", "")},
        "sections": parsed,
        "missing_information": parsed.get("missing_evidence", []),
        "due_diligence_questions": parsed.get("due_diligence_questions", []),
        "confidence_limitations": parsed.get(
            "confidence_limitations",
            "AI synthesis grounded strictly in uploaded document text; verify financials externally.",
        ),
    }


def analyze_document_content(
    title: str,
    text: str,
    extraction_meta: dict[str, Any] | None = None,
) -> tuple[dict[str, Any], str | None, str | None]:
    status_info = get_ai_provider_status()
    deterministic = _build_deterministic_analysis(title, text, status_info)
    if extraction_meta:
        deterministic["extraction"] = {
            "pages_total": extraction_meta.get("pages_total", 0),
            "ocr_pages": extraction_meta.get("ocr_pages", []),
            "ocr_status": extraction_meta.get("ocr_status", "not_needed"),
            "ocr_message": extraction_meta.get("ocr_message"),
        }
    if not text.strip():
        return deterministic, None, None
    if status_info.get("configured"):
        try:
            ai_result = _call_llm_analysis(title, text, status_info)
            ai_result["character_count"] = deterministic["character_count"]
            ai_result["word_count"] = deterministic["word_count"]
            if extraction_meta:
                ai_result["extraction"] = deterministic["extraction"]
            return ai_result, status_info.get("provider"), status_info.get("model")
        except Exception as exc:
            deterministic["ai_interpretation"] = {
                "status": "failed",
                "note": f"Configured AI provider failed ({exc}); showing deterministic document extraction.",
            }
            return deterministic, status_info.get("provider"), status_info.get("model")
    return deterministic, None, None


def render_analysis_report_pdf(title: str, company_name: str, report_data: dict[str, Any]) -> bytes:
    """Generate a valid, self-contained PDF 1.4 report using pure Python."""
    lines: list[str] = [
        "FinForge Investment Analysis Report",
        f"Title: {title}",
        f"Company / Source: {company_name or 'Uploaded Document'}",
        f"Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
        "-" * 72,
    ]
    found = report_data.get("found_in_document") or {}
    if found.get("executive_summary"):
        lines.append("EXECUTIVE SUMMARY:")
        lines.append(str(found["executive_summary"])[:900])
        lines.append("")
    sections = report_data.get("sections") or {}
    for key in ("business_model", "market_opportunity", "revenue_financials", "recommendation"):
        if sections.get(key):
            lines.append(f"{key.replace('_', ' ').upper()}: {str(sections[key])[:500]}")
    if report_data.get("missing_information"):
        lines.append("")
        lines.append("MISSING EVIDENCE & LIMITATIONS:")
        for item in report_data["missing_information"][:8]:
            lines.append(f"- {item}")
    if report_data.get("due_diligence_questions"):
        lines.append("")
        lines.append("DUE DILIGENCE QUESTIONS:")
        for q in report_data["due_diligence_questions"][:8]:
            lines.append(f"- {q}")
    if report_data.get("confidence_limitations"):
        lines.append("")
        lines.append(f"NOTE: {report_data['confidence_limitations']}")

    # Wrap lines to 88 chars and fit onto page(s)
    wrapped: list[str] = []
    for raw_line in lines:
        s = raw_line.encode("latin-1", errors="replace").decode("latin-1")
        while len(s) > 88:
            wrapped.append(s[:88])
            s = s[88:]
        wrapped.append(s)

    def pdf_escape(s: str) -> str:
        return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    content_ops = ["BT", "/F1 10 Tf", "48 750 Td", "14 TL"]
    for idx, line in enumerate(wrapped[:48]):
        prefix = "" if idx == 0 else "T* "
        content_ops.append(f"{prefix}({pdf_escape(line)}) Tj")
    content_ops.append("ET")
    stream_bytes = "\n".join(content_ops).encode("latin-1")

    objs: list[bytes] = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        f"5 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("latin-1") + stream_bytes + b"\nendstream\nendobj\n",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objs:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode("latin-1"))
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    out.extend(f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("latin-1"))
    return bytes(out)
