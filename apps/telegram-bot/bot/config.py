from __future__ import annotations

from dataclasses import dataclass
import os

from dotenv import load_dotenv


load_dotenv()


@dataclass(frozen=True)
class Config:
    bot_token: str
    backend_url: str
    bot_api_secret: str


def load_config() -> Config:
    bot_token = os.getenv("BOT_TOKEN", "").strip()
    backend_url = os.getenv("BACKEND_URL", "").strip().rstrip("/")
    bot_api_secret = os.getenv("BOT_API_SECRET", "").strip()

    if not bot_token:
        raise RuntimeError("BOT_TOKEN is required")
    if not backend_url:
        raise RuntimeError("BACKEND_URL is required")
    if not bot_api_secret:
        raise RuntimeError("BOT_API_SECRET is required")

    return Config(bot_token=bot_token, backend_url=backend_url, bot_api_secret=bot_api_secret)

