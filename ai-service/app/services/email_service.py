from __future__ import annotations

import smtplib
from email.message import EmailMessage
from typing import Any

from app.config import settings


def is_smtp_configured() -> bool:
    return bool(settings.smtp_host and settings.smtp_user and settings.smtp_password)


def send_real_email_if_configured(
    to_emails: list[str],
    subject: str,
    html_body: str,
    text_body: str,
    from_email: str | None = None,
    cc_emails: list[str] | None = None,
) -> dict[str, Any]:
    """
    Send an actual email via SMTP/Gmail if SMTP env vars are configured.
    In local/mock mode (SMTP unconfigured), cleanly reports recorded_in_outbox_only.
    """
    if not is_smtp_configured():
        return {"delivered_via_smtp": False, "delivery_status": "Recorded in OpsPilot Outbox (Mock Mode)"}

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = from_email or settings.smtp_from
    msg["To"] = ", ".join(to_emails)
    if cc_emails:
        msg["Cc"] = ", ".join(cc_emails)
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as server:
            server.starttls()
            server.login(settings.smtp_user, settings.smtp_password)
            server.send_message(msg)
        return {"delivered_via_smtp": True, "delivery_status": "Sent via SMTP"}
    except Exception as exc:
        return {"delivered_via_smtp": False, "delivery_status": f"Outbox Logged (SMTP error: {exc})"}
