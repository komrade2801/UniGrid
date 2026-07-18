## UniGrid Telegram Bot (aiogram)

Бот обслуживает:
- привязку Telegram аккаунта к пользователю UniGrid через deep-link `/start <token>`
- управление настройкой Telegram-уведомлений (вкл/выкл) через inline-кнопки
- отвязку Telegram (revoked)

### Переменные окружения
- `BOT_TOKEN` — токен Telegram бота
- `BACKEND_URL` — базовый URL backend (например `http://localhost:3000`)
- `BOT_API_SECRET` — секрет для вызовов backend bot-endpoints (совпадает с `TELEGRAM_WEBHOOK_SECRET` или отдельный)

### Запуск (локально)
```bash
cd apps/telegram-bot
python -m venv .venv
.venv\\Scripts\\activate
pip install -r requirements.txt
set BOT_TOKEN=...
set BACKEND_URL=http://localhost:3000
set BOT_API_SECRET=...
python -m bot
```


