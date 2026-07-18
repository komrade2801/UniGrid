from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Optional

import aiohttp


@dataclass(frozen=True)
class BackendClient:
    base_url: str
    secret: str

    async def _post(self, path: str, json: dict[str, Any]) -> dict[str, Any]:
        url = f"{self.base_url}{path}"
        headers = {"x-telegram-bot-secret": self.secret}
        async with aiohttp.ClientSession(headers=headers) as session:
            async with session.post(url, json=json) as resp:
                data = await resp.json(content_type=None)
                if resp.status >= 400:
                    raise RuntimeError(data.get("error") or f"Backend error {resp.status}")
                return data

    async def link(self, *, token: str, chat_id: int, username: Optional[str]) -> dict[str, Any]:
        return await self._post(
            "/api/telegram/bot/link",
            {"token": token, "chatId": str(chat_id), "username": username},
        )

    async def status(self, *, chat_id: int) -> dict[str, Any]:
        return await self._post("/api/telegram/bot/status", {"chatId": str(chat_id)})

    async def set_enabled(self, *, chat_id: int, enabled: bool) -> dict[str, Any]:
        return await self._post("/api/telegram/bot/preferences", {"chatId": str(chat_id), "enabled": enabled})

    async def revoke(self, *, chat_id: int) -> dict[str, Any]:
        return await self._post("/api/telegram/bot/revoke", {"chatId": str(chat_id)})

    async def attendance_response(self, *, chat_id: int, attendance_id: str, response_type: str) -> dict[str, Any]:
        return await self._post(
            "/api/telegram/bot/attendance-response",
            {"chatId": str(chat_id), "attendanceId": attendance_id, "type": response_type},
        )

