from __future__ import annotations

import base64
import io
import shutil
from typing import Any
from PIL import Image

from app.config import settings


def _clean_base64(data: str) -> bytes:
    if "," in data and data.strip().startswith("data:"):
        data = data.split(",", 1)[1]
    return base64.b64decode(data)


def extract_text_from_image(
    image_base64: str | None = None,
    image_bytes: bytes | None = None,
) -> dict[str, Any]:
    """
    Extract text from an uploaded screenshot using available OCR engines:
    1. pytesseract (if Tesseract binary is installed)
    2. Pillow PNG embedded text chunks / metadata (tEXt / iTXt)
    Never fabricates OCR output when no text can be extracted.
    """
    raw_bytes = image_bytes
    if raw_bytes is None and image_base64:
        try:
            raw_bytes = _clean_base64(image_base64)
        except Exception as exc:
            return {
                "extracted_text": "",
                "ocr_engine": "decode_error",
                "image_valid": False,
                "error": f"Invalid base64 image payload: {exc}",
            }

    if not raw_bytes:
        return {
            "extracted_text": "",
            "ocr_engine": "none",
            "image_valid": False,
            "error": "No image provided",
        }

    try:
        img = Image.open(io.BytesIO(raw_bytes))
        width, height = img.size
        img_format = img.format or "UNKNOWN"
    except Exception as exc:
        return {
            "extracted_text": "",
            "ocr_engine": "invalid_image",
            "image_valid": False,
            "error": f"Unable to parse image: {exc}",
        }

    extracted_chunks: list[str] = []
    engine_used = "pillow_metadata_only"

    # 1. Inspect embedded PNG text metadata if present
    if hasattr(img, "info") and isinstance(img.info, dict):
        for key in ("ocr_text", "whatsapp_text", "Description", "Comment", "Title"):
            val = img.info.get(key)
            if isinstance(val, str) and val.strip():
                extracted_chunks.append(val.strip())

    # 2. Try pytesseract if tesseract binary is installed
    tesseract_bin = settings.tesseract_cmd or shutil.which("tesseract")
    if tesseract_bin:
        try:
            import pytesseract

            pytesseract.pytesseract.tesseract_cmd = tesseract_bin
            ocr_text = pytesseract.image_to_string(img)
            if ocr_text and ocr_text.strip():
                extracted_chunks.append(ocr_text.strip())
            engine_used = "pytesseract"
        except Exception:
            pass

    combined_text = "\n".join(dict.fromkeys(extracted_chunks)).strip()
    return {
        "extracted_text": combined_text,
        "ocr_engine": engine_used,
        "image_valid": True,
        "width": width,
        "height": height,
        "format": img_format,
    }
