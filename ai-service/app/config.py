from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BASE_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    port: int = 8000
    jwt_secret_key: str = "opspilot-dev-secret-change-in-production-alloinnoware-2026"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 480

    data_backend: str = "local"  # "local" or "apps_script"
    apps_script_webapp_url: str = ""
    apps_script_shared_secret: str = ""

    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    tesseract_cmd: str = ""

    demo_mode: bool = True
    tz: str = "Asia/Kolkata"

    # Optional SMTP for real email delivery (when unset, emails are recorded in Email_Outbox)
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "manager@alloinnoware.com"

    data_dir: Path = BASE_DIR / "data"
    drive_mock_dir: Path = BASE_DIR / "data" / "drive_mock"
    models_dir: Path = BASE_DIR / "models"
    sample_data_dir: Path = PROJECT_ROOT / "sample-data"


settings = Settings()
settings.data_dir.mkdir(parents=True, exist_ok=True)
settings.drive_mock_dir.mkdir(parents=True, exist_ok=True)
settings.models_dir.mkdir(parents=True, exist_ok=True)
