"""SMTP delivery for one-time email verification links."""

import smtplib
from email.message import EmailMessage
from email.utils import formataddr

from app.core.config import settings


class EmailDeliveryUnavailable(RuntimeError):
    pass


def _send_smtp_message(message: EmailMessage) -> None:
    if not all((settings.smtp_host.strip(), settings.smtp_sender_email.strip())):
        raise EmailDeliveryUnavailable("SMTP host and sender email are not configured")
    try:
        transport = smtplib.SMTP_SSL if settings.smtp_use_ssl else smtplib.SMTP
        with transport(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
            smtp.ehlo()
            if not settings.smtp_use_ssl:
                smtp.starttls()
                smtp.ehlo()
            if settings.smtp_username:
                smtp.login(settings.smtp_username, settings.smtp_password)
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException) as error:
        raise EmailDeliveryUnavailable("Email could not be delivered") from error


def deliver_verification_email(recipient: str, raw_token: str) -> None:
    if not all((settings.smtp_host.strip(), settings.smtp_sender_email.strip())):
        raise EmailDeliveryUnavailable("SMTP host and sender email are not configured")
    message = EmailMessage()
    message["Subject"] = "Verify your FinForge email address"
    message["From"] = formataddr((settings.smtp_sender_name, settings.smtp_sender_email))
    message["To"] = recipient
    url = f"{settings.email_verification_base_url}?token={raw_token}"
    message.set_content(
        "Verify your FinForge email address using the single-use link below. "
        "It expires in 30 minutes. If you did not create this account, ignore this message.\n\n"
        f"{url}\n"
    )
    _send_smtp_message(message)


def deliver_notification_email(recipient: str, subject: str, body: str) -> None:
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = formataddr((settings.smtp_sender_name, settings.smtp_sender_email))
    message["To"] = recipient
    message.set_content(body)
    _send_smtp_message(message)
