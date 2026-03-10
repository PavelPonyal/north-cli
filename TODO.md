# TODO: Завершение деплоя AI Testing & Monitoring

## ✅ Что уже сделано (2026-03-10)

### Phase 1: AI Integration Tests - ГОТОВО
- ✅ Пакет `packages/ai-integration-tests/` создан
- ✅ 5 тестовых файлов написаны (models, billing, error-handling, streaming, assertions)
- ✅ HTTP клиент и assertion helpers реализованы
- ✅ 35 тестов проходят локально

### Phase 2: Monitoring - ЧАСТИЧНО
- ✅ Backend endpoints работают на VPS:
  - `https://api.northai.ru/monitoring/health`
  - `https://api.northai.ru/monitoring/metrics`
  - `https://api.northai.ru/monitoring/errors`
- ✅ Monitoring dashboard создан (`apps/monitoring/`)
- ❌ Dashboard НЕ задеплоен (работает только локально на :4174)

### Phase 3: CI/CD - ГОТОВО ЛОКАЛЬНО
- ✅ `.github/workflows/test.yml` - тесты на PR/main
- ✅ `.github/workflows/deploy.yml` - автодеплой на VPS
- ✅ `.github/workflows/ai-health.yml` - проверка AI каждые 15 минут
- ❌ Workflows НЕ активированы (код не в GitHub)

### Phase 4: CLI Commands - ГОТОВО
- ✅ `north logs` - просмотр логов сессий
- ✅ `north test-ai` - быстрая проверка AI
- ✅ `north billing history` - история токенов
- ✅ `north doctor` - системная диагностика

## 🔴 Что нужно сделать

### 1. Запушить код в GitHub

**Проблема:** Git credentials настроены на неправильный аккаунт (stonexy121 вместо PavelPonyal)

**Решение:**
```bash
# Настроить git credentials
git config --global credential.helper wincred
git push origin main

# При запросе логина/пароля:
# Username: PavelPonyal
# Password: GitHub Personal Access Token (НЕ обычный пароль!)
```

**Создать токен:** https://github.com/settings/tokens
- Нужны права: `repo` (full control of private repositories)

### 2. Настроить GitHub Secrets

После успешного push, добавить в GitHub Secrets:

1. **VPS_SSH_KEY** - для автодеплоя
   - Путь: Settings → Secrets and variables → Actions → New repository secret
   - Значение: SSH приватный ключ для root@144.31.48.208
   - Или создать новый ключ:
     ```bash
     ssh-keygen -t ed25519 -C "github-actions"
     # Добавить публичный ключ на VPS: ~/.ssh/authorized_keys
     # Приватный ключ добавить в GitHub Secrets
     ```

2. **ANTHROPIC_API_KEY** - для AI integration tests
   - Получить на: https://console.anthropic.com/settings/keys
   - Добавить в GitHub Secrets

### 3. Задеплоить Monitoring Dashboard

Dashboard создан но работает только локально. Нужно:

**Вариант A: Деплой на VPS (рекомендуется)**

```bash
# 1. Собрать dashboard локально
cd apps/monitoring
npm run build

# 2. Скопировать на VPS
scp -r dist root@144.31.48.208:/opt/north/apps/monitoring/

# 3. Настроить Caddy для раздачи статики
# Добавить в Caddyfile:
# monitoring.northai.ru {
#     root * /opt/north/apps/monitoring/dist
#     file_server
#     try_files {path} /index.html
# }

# 4. Перезагрузить Caddy
ssh root@144.31.48.208 "systemctl reload caddy"
```

**Вариант B: Vercel/Netlify**
- Задеплоить `apps/monitoring/` как отдельное приложение
- Настроить env переменную: `VITE_API_URL=https://api.northai.ru`

### 4. Проверить работу CI/CD

После push в GitHub:

1. **Test Workflow** запустится автоматически
   - Проверить: https://github.com/PavelPonyal/north-cli/actions
   - Должны пройти unit tests
   - AI tests пропустятся если нет ANTHROPIC_API_KEY

2. **Deploy Workflow** запустится после merge в main
   - Автоматически задеплоит на VPS
   - Сделает smoke test
   - Откатится если что-то сломается

3. **AI Health Check** запустится каждые 15 минут
   - Проверит все 4 модели
   - Отправит уведомление если что-то сломано (нужно настроить Telegram/email)

### 5. Настроить уведомления (опционально)

Для AI health check workflow добавить уведомления:

**Telegram:**
```yaml
# В .github/workflows/ai-health.yml добавить:
- name: Notify on failure
  if: failure()
  run: |
    curl -X POST "https://api.telegram.org/bot${{ secrets.TELEGRAM_BOT_TOKEN }}/sendMessage" \
      -d "chat_id=${{ secrets.TELEGRAM_CHAT_ID }}" \
      -d "text=❌ AI Health Check Failed!"
```

Нужны secrets:
- `TELEGRAM_BOT_TOKEN` - создать бота через @BotFather
- `TELEGRAM_CHAT_ID` - ID чата для уведомлений

## 📊 Текущий статус

- **Локально:** Все 20 коммитов готовы, код работает
- **VPS:** Backend обновлен, monitoring endpoints работают
- **GitHub:** Код НЕ запушен (проблема с credentials)
- **CI/CD:** Workflows готовы но не активированы
- **Dashboard:** Работает локально, не задеплоен

## 🎯 Приоритет задач

1. **ВЫСОКИЙ:** Запушить код в GitHub (разблокирует CI/CD)
2. **ВЫСОКИЙ:** Настроить GitHub Secrets (для автодеплоя)
3. **СРЕДНИЙ:** Задеплоить monitoring dashboard
4. **НИЗКИЙ:** Настроить уведомления для health checks

## 📝 Полезные команды

```bash
# Проверить статус на VPS
ssh root@144.31.48.208 "pm2 status"

# Посмотреть логи backend
ssh root@144.31.48.208 "pm2 logs north-backend --lines 50"

# Перезапустить backend
ssh root@144.31.48.208 "pm2 restart north-backend"

# Проверить monitoring endpoints
curl https://api.northai.ru/monitoring/health
curl https://api.northai.ru/monitoring/metrics
curl https://api.northai.ru/monitoring/errors

# Запустить monitoring dashboard локально
cd apps/monitoring
npm run dev
# Откроется на http://localhost:4174
```

## 🔗 Ссылки

- **VPS:** 144.31.48.208 (root, пароль: R8xFvk9WvAU8r)
- **API:** https://api.northai.ru
- **Site:** https://northai.ru
- **App:** https://app.northai.ru
- **GitHub:** https://github.com/PavelPonyal/north-cli
- **Design Doc:** `docs/plans/2026-03-10-ai-testing-monitoring-devex.md`
- **Implementation Plan:** `docs/plans/2026-03-10-ai-testing-monitoring-devex-implementation.md`

## 💡 Заметки

- PM2 установлен и настроен на VPS
- Backend работает на порту 8787 (внутренний)
- Caddy проксирует запросы с https://api.northai.ru на 127.0.0.1:8787
- Все 20 коммитов созданы локально, готовы к push
- Monitoring dashboard использует CORS, настроен для работы с API
