from __future__ import annotations

from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup


def main_menu(*, enabled: bool) -> InlineKeyboardMarkup:
    toggle_text = "🔔 Уведомления: ВКЛ" if enabled else "🔕 Уведомления: ВЫКЛ"
    toggle_cb = "toggle:off" if enabled else "toggle:on"

    return InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="📌 Статус привязки", callback_data="status")],
            [InlineKeyboardButton(text=toggle_text, callback_data=toggle_cb)],
            [InlineKeyboardButton(text="❌ Отвязать Telegram", callback_data="revoke")],
        ]
    )

