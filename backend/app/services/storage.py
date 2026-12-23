from pathlib import Path, PurePosixPath, PureWindowsPath
from uuid import uuid4

from app.core.config import settings

ALLOWED_EXTENSIONS = {".pdf", ".ppt", ".pptx"}
ALLOWED_MIME = {
    ".pdf": {"application/pdf"},
    ".ppt": {"application/vnd.ms-powerpoint", "application/octet-stream"},
    ".pptx": {"application/vnd.openxmlformats-officedocument.presentationml.presentation",
              "application/zip", "application/octet-stream"},
}
COMPANY_DATA_MIME = {
    ".csv": {"text/csv", "application/csv", "application/vnd.ms-excel", "text/plain"},
    ".txt": {"text/plain"},
}
PROFILE_IMAGE_TYPES = {
    ".png": ("image/png", lambda content: content.startswith(b"\x89PNG\r\n\x1a\n")),
    ".jpg": ("image/jpeg", lambda content: content.startswith(b"\xff\xd8\xff") and content.endswith(b"\xff\xd9")),
    ".jpeg": ("image/jpeg", lambda content: content.startswith(b"\xff\xd8\xff") and content.endswith(b"\xff\xd9")),
    ".webp": ("image/webp", lambda content: len(content) >= 12 and content.startswith(b"RIFF") and content[8:12] == b"WEBP"),
}


def sanitize_filename(filename: str, fallback: str = "upload") -> str:
    raw = (filename or "").replace("\x00", "").strip()
    leaf = PurePosixPath(PureWindowsPath(raw).name).name
    cleaned = "".join(ch for ch in leaf if ch >= " " and ch not in '<>:"/\\|?*')
    cleaned = cleaned.strip(" .")
    if not cleaned or cleaned in {".", ".."}:
        return fallback
    return cleaned[:255]


def _validate_pdf_bytes(content: bytes) -> None:
    if not content.startswith(b"%PDF-") or len(content) < 8:
        raise ValueError("File content does not match PDF format")


def store_pdf_upload(filename: str, content_type: str, content: bytes) -> tuple[str, str]:
    safe_name = sanitize_filename(filename, "company-details.pdf")
    extension = Path(safe_name).suffix.lower()
    if extension != ".pdf" or content_type not in ALLOWED_MIME[".pdf"]:
        raise ValueError("Only validated PDF files are accepted for company details")
    if not content or len(content) > settings.max_upload_bytes:
        raise ValueError("File is empty or exceeds the configured upload limit")
    _validate_pdf_bytes(content)
    root = Path(settings.upload_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    storage_key = f"{uuid4().hex}{extension}"
    target = root / storage_key
    target.write_bytes(content)
    return storage_key, str(target)


def store_upload(filename: str, content_type: str, content: bytes) -> tuple[str, str]:
    safe_name = sanitize_filename(filename, "upload")
    extension = Path(safe_name).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS or content_type not in ALLOWED_MIME[extension]:
        raise ValueError("Only validated PDF, PPT, and PPTX files are accepted")
    if not content or len(content) > settings.max_upload_bytes:
        raise ValueError("File is empty or exceeds the configured upload limit")
    if extension == ".pdf":
        _validate_pdf_bytes(content)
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


def store_company_source(filename: str, content_type: str, content: bytes) -> tuple[str, str]:
    safe_name = sanitize_filename(filename, "company-data")
    extension = Path(safe_name).suffix.lower()
    if extension not in COMPANY_DATA_MIME or content_type not in COMPANY_DATA_MIME[extension]:
        raise ValueError("Sales data must be CSV and testimonials must be CSV or plain text")
    if not content or len(content) > settings.max_upload_bytes:
        raise ValueError("File is empty or exceeds the configured upload limit")
    if b"\x00" in content:
        raise ValueError("Company data files must not contain binary null bytes")
    try:
        content.decode("utf-8-sig")
    except UnicodeDecodeError as error:
        raise ValueError("Company data files must use UTF-8 encoding") from error
    root = Path(settings.upload_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    storage_key = f"{uuid4().hex}{extension}"
    target = root / storage_key
    target.write_bytes(content)
    return storage_key, str(target)


def store_profile_image(filename: str, content_type: str, content: bytes) -> tuple[str, str]:
    safe_name = sanitize_filename(filename, "profile-image")
    extension = Path(safe_name).suffix.lower()
    expected = PROFILE_IMAGE_TYPES.get(extension)
    if expected is None or expected[0] != content_type:
        raise ValueError("Profile photo must be a PNG, JPEG, or WebP image")
    if not content or len(content) > settings.max_profile_image_bytes:
        raise ValueError("Profile photo is empty or exceeds the configured image limit")
    if not expected[1](content):
        raise ValueError("Profile photo content does not match its declared image format")
    root = Path(settings.upload_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    storage_key = f"{uuid4().hex}{extension}"
    target = root / storage_key
    target.write_bytes(content)
    return storage_key, str(target)


def resolve_upload_path(storage_key: str) -> Path:
    """Validate and resolve a storage key strictly within settings.upload_dir."""
    if not storage_key or "/" in storage_key or "\\" in storage_key or ".." in storage_key:
        raise ValueError("Invalid storage key")
    root = Path(settings.upload_dir).resolve()
    target = (root / storage_key).resolve()
    if root not in target.parents:
        raise ValueError("Invalid storage key")
    return target


def delete_upload(storage_key: str) -> None:
    target = resolve_upload_path(storage_key)
    if target.exists():
        target.unlink()


def save_bytes(extension: str, content: bytes) -> str:
    ext = extension if extension.startswith(".") else f".{extension}"
    root = Path(settings.upload_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    storage_key = f"{uuid4().hex}{ext.lower()}"
    (root / storage_key).write_bytes(content)
    return storage_key


def read_bytes(storage_key: str) -> bytes:
    target = resolve_upload_path(storage_key)
    if not target.is_file():
        raise FileNotFoundError(storage_key)
    return target.read_bytes()
