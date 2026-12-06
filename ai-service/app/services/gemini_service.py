from __future__ import annotations

import json
from typing import Any, Optional
import httpx

from app.config import settings


def is_gemini_configured() -> bool:
    return bool(settings.gemini_api_key and settings.gemini_api_key.strip())


async def generate_gemini_json(
    system_instruction: str,
    user_prompt: str,
    image_base64: Optional[str] = None,
) -> Optional[dict[str, Any]]:
    """Call Gemini API and parse structured JSON response. Returns None if unconfigured or unreachable."""
    if not is_gemini_configured():
        return None

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent?key={settings.gemini_api_key.strip()}"
    )

    parts: list[dict[str, Any]] = [{"text": user_prompt}]
    if image_base64:
        mime_type = "image/png"
        b64_data = image_base64
        if "," in image_base64 and image_base64.strip().startswith("data:"):
            header, b64_data = image_base64.split(",", 1)
            if ";" in header and ":" in header:
                mime_type = header.split(":", 1)[1].split(";", 1)[0]
        parts.append({"inline_data": {"mime_type": mime_type, "data": b64_data}})

    payload = {
        "system_instruction": {"parts": [{"text": system_instruction}]},
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json",
        },
    }

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(url, json=payload)
            resp.raise_for_status()
            data = resp.json()
            text = (
                data.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text", "")
            )
            if not text:
                return None
            return json.loads(text)
    except Exception:
        return None


async def generate_gemini_text(system_instruction: str, user_prompt: str) -> Optional[str]:
    """Call Gemini API for grounded narrative text. Returns None if unconfigured or unreachable."""
    if not is_gemini_configured():
        return None

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent?key={settings.gemini_api_key.strip()}"
    )
    payload = {
        "system_instruction": {"parts": [{"text": system_instruction}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": {"temperature": 0.2},
    }

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(url, json=payload)
            resp.raise_for_status()
            data = resp.json()
            text = (
                data.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text", "")
            )
            return text.strip() if text else None
    except Exception:
        return None
