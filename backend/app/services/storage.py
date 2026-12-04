from pathlib import Path
from uuid import uuid4

from app.core.config import settings

ALLOWED_EXTENSIONS = {".pdf", ".ppt", ".pptx"}
ALLOWED_MIME = {
    ".pdf": {"application/pdf"},
    ".ppt": {"application/vnd.ms-powerpoint", "application/octet-stream"},
    ".pptx": {"application/vnd.openxmlformats-officedocument.presentationml.presentation",
              "application/zip", "application/octet-stream"},
}


def store_upload(filename: str, content_type: str, content: bytes) -> tuple[str, str]:
    extension = Path(filename).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS or content_type not in ALLOWED_MIME[extension]:
        raise ValueError("Only validated PDF, PPT, and PPTX files are accepted")
    if not content or len(content) > settings.max_upload_bytes:
        raise ValueError("File is empty or exceeds the configured upload limit")
    if extension == ".pdf" and not content.startswith(b"%PDF-"):
        raise ValueError("File content does not match PDF format")
    if extension == ".ppt" and not content.startswith(bytes.fromhex("D0CF11E0A1B11AE1")):
        raise ValueError("File content does not match PowerPoint format")
    if extension == ".pptx" and not content.startswith(b"PK\x03\x04"):
        raise ValueError("File content does not match PPTX format")
    root = Path(settings.upload_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    storage_key = f"{uuid4().hex}{extension}"
    target = root / storage_key
    target.write_bytes(content)
    return storage_key, str(target)


def delete_upload(storage_key: str) -> None:
    root = Path(settings.upload_dir).resolve()
    target = (root / storage_key).resolve()
    if root not in target.parents:
        raise ValueError("Invalid storage key")
    if target.exists():
        target.unlink()
