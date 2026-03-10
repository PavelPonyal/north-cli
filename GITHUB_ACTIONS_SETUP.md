# GitHub Actions Setup Instructions

## Текущий статус

✅ Код успешно запушен в GitHub (29 коммитов)  
✅ Workflows активированы и запустились  
⚠️ Все workflows упали из-за отсутствия secrets (ожидаемо)

## Что нужно настроить

### 1. GitHub Secrets

Откройте: https://github.com/PavelPonyal/north-cli/settings/secrets/actions

Нажмите "New repository secret" и добавьте каждый из следующих secrets:

#### VPS_HOST
```
Name: VPS_HOST
Value: 144.31.48.208
```

#### VPS_USERNAME
```
Name: VPS_USERNAME
Value: root
```

#### VPS_PORT
```
Name: VPS_PORT
Value: 22
```

#### VPS_SSH_KEY

Это SSH приватный ключ для доступа к VPS.

**Если у вас уже есть SSH ключ:**
```bash
# Скопировать приватный ключ
cat ~/.ssh/id_ed25519
# или
cat ~/.ssh/id_rsa
```

**Если нужно создать новый ключ:**
```bash
# Создать новый SSH ключ
ssh-keygen -t ed25519 -C "github-actions" -f ~/.ssh/github_actions_key

# Добавить публичный ключ на VPS
cat ~/.ssh/github_actions_key.pub | ssh root@144.31.48.208 "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys"

# Скопировать приватный ключ для GitHub Secret
cat ~/.ssh/github_actions_key
```

Затем в GitHub:
```
Name: VPS_SSH_KEY
Value: (вставить весь приватный ключ, включая -----BEGIN и -----END-----)
```

#### ANTHROPIC_API_KEY

Получить на: https://console.anthropic.com/settings/keys

```
Name: ANTHROPIC_API_KEY
Value: sk-ant-api03-...
```

### 2. После настройки secrets

Workflows запустятся автоматически при следующем push или можно запустить вручную:

1. Перейти: https://github.com/PavelPonyal/north-cli/actions
2. Выбрать workflow (Test, Deploy, или AI Health Check)
3. Нажать "Run workflow" → "Run workflow"

### 3. Что будет работать

**Test Workflow** (запускается на каждый push/PR):
- ✅ npm ci
- ✅ npm run typecheck
- ✅ npm test
- ✅ npm run test:ai (если есть ANTHROPIC_API_KEY)

**Deploy Workflow** (запускается на push в main):
- ✅ Автоматический деплой на VPS
- ✅ npm ci && npm run build
- ✅ Перезапуск сервисов
- ✅ Smoke tests
- ✅ Автоматический rollback при ошибках

**AI Health Check** (каждые 15 минут):
- ✅ Проверка всех 4 моделей Claude
- ✅ Проверка /models endpoint
- ✅ Тест подключения к Anthropic API

## Проверка работы

После настройки secrets:

1. Сделать любое изменение и push:
   ```bash
   echo "# Test" >> README.md
   git add README.md
   git commit -m "test: trigger workflows"
   git push origin main
   ```

2. Проверить workflows:
   https://github.com/PavelPonyal/north-cli/actions

3. Все 3 workflow должны пройти успешно ✅

## Troubleshooting

### Deploy workflow падает с "Permission denied"
- Проверить что VPS_SSH_KEY содержит правильный приватный ключ
- Проверить что публичный ключ добавлен на VPS в ~/.ssh/authorized_keys

### Test workflow падает на npm ci
- Проверить что package-lock.json закоммичен
- Локально выполнить: npm ci && npm test

### AI Health Check падает
- Проверить что ANTHROPIC_API_KEY валидный
- Проверить баланс на https://console.anthropic.com/settings/billing
