# Librarium

Прототип цифрового архива с загрузкой файлов, проверкой ИИ, модерацией администраторами, поиском, лайками, сохранениями, жалобами и поддержкой.

## Запуск

```bash
npm start
```

Сайт откроется на `http://localhost:3000`.

## Google OAuth

Ключи не нужно вставлять в исходный код. Создайте OAuth 2.0 Client ID типа **Web application** в Google Cloud Console и добавьте:

- Authorized JavaScript origins: `http://localhost:3000`
- Authorized redirect URIs: при использовании Google Identity Services для этой реализации redirect URI не требуется

Скопируйте `.env.example` в `.env` и укажите Client ID:

```env
GOOGLE_CLIENT_ID=ваш-client-id.apps.googleusercontent.com
```

Затем запустите сервер так, чтобы переменные окружения загрузились:

```bash
export $(grep -v '^#' .env | xargs)
npm start
```

Без `GOOGLE_CLIENT_ID` кнопка Google сохраняет демо-вход по email. Для реального входа нужен указанный выше параметр.

## Проверка ИИ

Для Pollinations добавьте `POLLINATION_API_KEY` в `.env`. Без ключа сервер использует встроенную базовую эвристическую проверку.

## Администратор

Войдите или зарегистрируйтесь, откройте `/certolact` и введите код `90284211`.
