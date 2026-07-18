from __future__ import annotations

import asyncio
import logging

from aiogram import Bot, Dispatcher

from .backend import BackendClient
from .config import load_config
from .handlers import router


async def main() -> None:
    logging.basicConfig(level=logging.INFO)
    cfg = load_config()

    bot = Bot(token=cfg.bot_token)
    dp = Dispatcher()

    # Dependency injection: передаём backend client в handlers через dp["..."]
    backend = BackendClient(base_url=cfg.backend_url, secret=cfg.bot_api_secret)
    dp["backend"] = backend

    dp.include_router(router)

    await dp.start_polling(bot, backend=backend)


if __name__ == "__main__":
    asyncio.run(main())

