import asyncio
import smtplib
from email.message import EmailMessage

from app.core.config import Settings


class EmailService:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def send_otp(self, recipient: str, otp: str, purpose: str) -> None:
        if not self.settings.smtp_host:
            if self.settings.app_env in {"development", "pilot", "test"}:
                return
            raise RuntimeError("Email delivery is not configured")
        await asyncio.to_thread(self._send_otp, recipient, otp, purpose)

    def _send_otp(self, recipient: str, otp: str, purpose: str) -> None:
        action = (
            "verify your Sable account"
            if purpose == "email_verification"
            else "reset your Sable password"
        )
        message = EmailMessage()
        message["Subject"] = f"{otp} is your Sable code"
        message["From"] = self.settings.smtp_from_email
        message["To"] = recipient
        message.set_content(
            f"Use {otp} to {action}.\n\n"
            "This code expires in 10 minutes. If you did not request it, you can ignore this email."
        )
        with smtplib.SMTP(self.settings.smtp_host, self.settings.smtp_port, timeout=15) as smtp:
            if self.settings.smtp_use_tls:
                smtp.starttls()
            if self.settings.smtp_username:
                smtp.login(self.settings.smtp_username, self.settings.smtp_password)
            smtp.send_message(message)
