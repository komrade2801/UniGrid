# Быстрая настройка тестов

## Шаг 1: Добавьте параметры в .env файл

Добавьте следующие параметры в ваш `.env` файл (в корне проекта или `apps/server/.env`):

```env
# ============================================
# ТЕСТОВАЯ БАЗА ДАННЫХ
# ============================================

# URL тестовой базы данных
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5434/unigrid_test

# Параметры для Docker Compose (тестовая БД)
TEST_POSTGRES_USER=postgres
TEST_POSTGRES_PASSWORD=postgres
TEST_POSTGRES_DB=unigrid_test
TEST_DB_PORT=5434
```

## Шаг 2: Запустите тестовую БД

```bash
# Запустить тестовую БД через Docker
npm run docker:db:test

# Или напрямую
docker compose --profile test up db_test -d
```

## Шаг 3: Примените миграции

```bash
# Полная настройка (запуск БД + ожидание готовности + миграции)
npm run test:db:setup

# Или по отдельности
npm run test:db:wait    # Ожидание готовности БД
npm run test:db:migrate # Применение миграций
```

## Шаг 4: Запустите тесты

```bash
# Все тесты
npm test

# С UI интерфейсом
npm run test:ui

# Один раз (без watch режима)
npm run test:run
```

## Доступные команды

### Из корня проекта:
- `npm test` - запуск всех тестов
- `npm run test:ui` - запуск с UI интерфейсом
- `npm run test:run` - запуск один раз (без watch)
- `npm run test:coverage` - запуск с покрытием кода
- `npm run test:db:migrate` - применение миграций к тестовой БД
- `npm run test:db:setup` - полная настройка (БД + миграции)
- `npm run docker:db:test` - запуск тестовой БД через Docker

### Из apps/server:
- `npm test` - запуск тестов
- `npm run test:ui` - запуск с UI
- `npm run test:run` - запуск один раз
- `npm run test:coverage` - покрытие кода
- `npm run test:db:migrate` - миграции тестовой БД
- `npm run test:db:wait` - ожидание готовности БД
- `npm run test:db:setup` - настройка тестовой БД

## Проверка статуса

```bash
# Проверить статус контейнера
docker ps | grep unigrid_db_test

# Проверить логи
docker logs unigrid_db_test

# Подключиться к тестовой БД
docker exec -it unigrid_db_test psql -U postgres -d unigrid_test
```

## Troubleshooting

### Ошибка подключения к БД
Убедитесь, что:
- Контейнер `unigrid_db_test` запущен: `docker ps | grep unigrid_db_test`
- `TEST_DATABASE_URL` указан правильно в `.env`
- Порт 5434 не занят другим процессом

### Ошибки миграций
```bash
# Проверьте, что БД готова
npm run test:db:wait

# Затем примените миграции
npm run test:db:migrate
```

### Тестовая БД не запускается
```bash
# Остановите и удалите контейнер
docker compose --profile test down db_test

# Запустите заново
npm run docker:db:test
```
