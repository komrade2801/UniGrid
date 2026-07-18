# Параметры для .env файла

## Обязательные параметры для тестов

Добавьте следующие параметры в ваш `.env` файл (в корне проекта или `apps/server/.env`):

```env
# ============================================
# ТЕСТОВАЯ БАЗА ДАННЫХ
# ============================================

# URL тестовой базы данных (используется в тестах)
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5434/unigrid_test

# Параметры для Docker Compose (тестовая БД)
TEST_POSTGRES_USER=postgres
TEST_POSTGRES_PASSWORD=postgres
TEST_POSTGRES_DB=unigrid_test
TEST_DB_PORT=5434
```

## Полный список параметров для .env

### Основная база данных
```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/unigrid
POSTGRES_USER=postgres
POSTGRES_PASSWORD=postgres
POSTGRES_DB=unigrid
DB_PORT=5433
```

### Тестовая база данных
```env
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5434/unigrid_test
TEST_POSTGRES_USER=postgres
TEST_POSTGRES_PASSWORD=postgres
TEST_POSTGRES_DB=unigrid_test
TEST_DB_PORT=5434
```

### Сервер
```env
PORT=3000
NODE_ENV=development
JWT_SECRET=your-secret-key-minimum-32-characters-long-change-in-production
CORS_ORIGIN=http://localhost:5173
```

### Redis (опционально)
```env
REDIS_URL=redis://localhost:6379
REDIS_PORT=6379
```

### Telegram Bot (опционально)
```env
TELEGRAM_BOT_TOKEN=your-telegram-bot-token
TELEGRAM_BOT_USERNAME=your-bot-username
TELEGRAM_WEBHOOK_SECRET=your-webhook-secret
TELEGRAM_BOT_API_SECRET=your-api-secret
```

### MAX Bot (опционально)
```env
# Токен бота (нужен worker-у для отправки сообщений и сервису apps/max-bot)
MAX_BOT_TOKEN=your-max-bot-token

# Секрет для bot-endpoints (MAX bot -> backend /api/max/bot/*)
MAX_BOT_API_SECRET=your-max-api-secret

# Шаблон deep-link для привязки (используется endpoint-ом /api/max/link)
# ВАЖНО: должен содержать плейсхолдер {token}
MAX_BOT_LINK_TEMPLATE=https://max.ru/@YourBot?start={token}
```

## Минимальная конфигурация для тестов

Если вы хотите запустить только тесты, достаточно добавить в `.env`:

```env
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5434/unigrid_test
TEST_POSTGRES_USER=postgres
TEST_POSTGRES_PASSWORD=postgres
TEST_POSTGRES_DB=unigrid_test
TEST_DB_PORT=5434
```

Остальные параметры (JWT_SECRET и т.д.) будут использованы из дефолтных значений в тестах.

## Где размещать .env файл

Рекомендуется размещать `.env` файл в корне проекта (`Unigrid/.env`), так как большинство скриптов ищут его там.

Альтернативно можно разместить в `apps/server/.env` для переопределения только настроек сервера.

## Приоритет загрузки переменных

1. Переменные окружения системы (наивысший приоритет)
2. `apps/server/.env` (если существует)
3. `.env` в корне проекта (если существует)
4. Дефолтные значения в коде (низший приоритет)
