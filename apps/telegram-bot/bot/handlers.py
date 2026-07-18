from __future__ import annotations

from typing import Optional

from aiogram import Router, F
from aiogram.filters import CommandStart
from aiogram.types import Message, CallbackQuery

from .backend import BackendClient
from .keyboards import main_menu


router = Router()


def _start_payload(message: Message) -> Optional[str]:
    # aiogram v3: payload доступен через command объект в message.text
    text = (message.text or "").strip()
    parts = text.split(maxsplit=1)
    if len(parts) == 2 and parts[0].startswith("/start"):
        return parts[1].strip()
    return None


@router.message(CommandStart())
async def on_start(message: Message, backend: BackendClient):
    payload = _start_payload(message)

    if payload:
        # Привязываем сразу (без лишних действий пользователя)
        try:
            await backend.link(token=payload, chat_id=message.chat.id, username=message.from_user.username if message.from_user else None)
            status = await backend.status(chat_id=message.chat.id)
            enabled = bool(status.get("enabled", True))
            await message.answer(
                "✅ Аккаунт привязан. Дальше можно управлять уведомлениями кнопками ниже.",
                reply_markup=main_menu(enabled=enabled),
            )
            return
        except Exception as e:
            await message.answer(
                f"❌ Не удалось привязать аккаунт: {e}\n\n"
                "Откройте ссылку привязки заново из профиля на сайте и нажмите Start."
            )
            return

    # Без токена — показываем инструкцию и меню (если уже привязан)
    try:
        status = await backend.status(chat_id=message.chat.id)
        linked = bool(status.get("linked"))
        enabled = bool(status.get("enabled", True))
        if linked:
            await message.answer("Вы уже привязаны. Управление — кнопками ниже.", reply_markup=main_menu(enabled=enabled))
        else:
            await message.answer(
                "Чтобы привязать аккаунт:\n"
                "1) Откройте сайт → Профиль → Telegram → «Привязать Telegram»\n"
                "2) Перейдите по ссылке и нажмите Start\n\n"
                "После привязки появятся кнопки управления.",
            )
    except Exception:
        await message.answer(
            "Чтобы привязать аккаунт:\n"
            "1) Откройте сайт → Профиль → Telegram → «Привязать Telegram»\n"
            "2) Перейдите по ссылке и нажмите Start"
        )


@router.callback_query(F.data == "status")
async def on_status(cb: CallbackQuery, backend: BackendClient):
    await cb.answer()
    status = await backend.status(chat_id=cb.message.chat.id)
    linked = bool(status.get("linked"))
    enabled = bool(status.get("enabled", True))
    await cb.message.answer(
        f"Статус: {'привязан' if linked else 'не привязан'}\n"
        f"Telegram-уведомления: {'ВКЛ' if enabled else 'ВЫКЛ'}",
        reply_markup=main_menu(enabled=enabled) if linked else None,
    )


@router.callback_query(F.data.startswith("toggle:"))
async def on_toggle(cb: CallbackQuery, backend: BackendClient):
    await cb.answer()
    desired = cb.data.split(":", 1)[1]
    enabled = desired == "on"
    status = await backend.set_enabled(chat_id=cb.message.chat.id, enabled=enabled)
    new_enabled = bool(status.get("enabled", enabled))
    await cb.message.answer(
        f"Готово. Telegram-уведомления теперь {'ВКЛ' if new_enabled else 'ВЫКЛ'}.",
        reply_markup=main_menu(enabled=new_enabled),
    )


@router.callback_query(F.data == "revoke")
async def on_revoke(cb: CallbackQuery, backend: BackendClient):
    await cb.answer()
    await backend.revoke(chat_id=cb.message.chat.id)
    await cb.message.answer("❌ Привязка удалена. Чтобы привязать снова — сделайте это через сайт (Профиль → Telegram).")


@router.callback_query(F.data.startswith("att:"))
async def on_attendance_response(cb: CallbackQuery, backend: BackendClient):
    # callback_data: att:<attendanceId>:<illness|late|ok>
    await cb.answer()
    try:
        _, attendance_id, resp_type = cb.data.split(":", 2)
    except Exception:
        await cb.message.answer("Не удалось обработать действие. Попробуйте ещё раз.")
        return

    try:
        result = await backend.attendance_response(
            chat_id=cb.message.chat.id,
            attendance_id=attendance_id,
            response_type=resp_type,
        )
        if resp_type == "ok":
            text = "Принято ✅"
        elif resp_type == "late":
            text = "Принято. Сообщили тренеру и администратору об опоздании ⏳"
        else:
            text = "Принято. Сообщили тренеру и администратору о болезни 🤒"

        # чтобы не нажимали повторно
        try:
            await cb.message.edit_reply_markup(reply_markup=None)
        except Exception:
            pass

        await cb.message.answer(text)
        return
    except Exception as e:
        await cb.message.answer(f"Ошибка: {e}")



