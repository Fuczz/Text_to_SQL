"""Đọc cấu hình từ file .env ở thư mục gốc repo."""
from __future__ import annotations

from pathlib import Path

from dotenv import load_dotenv
from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]

# Nạp .env vào biến môi trường để LiteLLM (module ai) đọc được OPENAI_API_KEY, GEMINI_API_KEY...
load_dotenv(REPO_ROOT / ".env")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=REPO_ROOT / ".env", extra="ignore")

    # Supabase
    supabase_url: str
    supabase_jwt_secret: str = ""      # để trống = xác minh token bằng JWKS của Supabase
    app_database_url: str              # user postgres: ghi log, đọc hồ sơ
    demo_database_url: str             # user readonly_ai: chạy SQL do AI sinh

    # Backend
    cors_origins: str = "http://localhost:3000"
    max_rows: int = 200
    max_repair_attempts: int = 2
    daily_question_limit: int = 50
    statement_timeout_ms: int = 5000
    max_query_cost: float = 2_000_000   # chi phí ước lượng của EXPLAIN; câu nặng nhất trong bộ đánh giá khoảng 510.000
    max_export_rows: int = 5000
    approval_hours: int = 24            # duyệt xong thì chạy được trong bao lâu
    answer_cache_seconds: int = 3600    # nhớ câu SQL của câu hỏi giống hệt, khỏi gọi lại AI
    result_cache_seconds: int = 60      # nhớ kết quả của câu SQL giống hệt

    # Báo cáo qua email; để trống smtp_host hoặc smtp_from = không gửi
    smtp_host: str = ""
    smtp_port: int = 587                # 587 = STARTTLS, 465 = SSL
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    assistant_url: str = "http://localhost:3000"    # link trong email

    # Bot Telegram; để trống = không chạy
    telegram_bot_token: str = ""
    # Địa chỉ công khai của backend. Có thì bot nhận tin qua webhook. Render tự đặt RENDER_EXTERNAL_URL.
    public_url: str = Field(default="", validation_alias=AliasChoices("PUBLIC_URL", "RENDER_EXTERNAL_URL"))

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
