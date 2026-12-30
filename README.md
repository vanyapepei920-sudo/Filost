# Librarium

Прототип цифрового архива с загрузкой файлов, проверкой ИИ, модерацией администраторами, поиском, лайками, сохранениями, жалобами и поддержкой.

## Запуск

```bash
npm start
```

Сайт откроется на `http://localhost:3000`.

## GitHub Pages

Публикация интерфейса выполняется GitHub Actions автоматически при push в `main` по адресу `https://vanyapepei920-sudo.github.io/Filost/`. На Pages работает вход Google, но GitHub Pages — статический хостинг и не запускает API. Регистрация по паролю, загрузки, лайки, модерация и постоянное хранение требуют отдельного Node.js сервера.

## Google OAuth

Ключи не нужно вставлять в исходный код. Создайте OAuth 2.0 Client ID типа **Web application** в Google Cloud Console и добавьте:

- Authorized JavaScript origins: `http://localhost:3000`
- Authorized redirect URIs: при использовании Google Identity Services для этой реализации redirect URI не требуется

Для GitHub Pages публичный OAuth Client ID задан в `public/config.js`. Его можно безопасно размещать на клиенте. Client Secret не требуется для входа Google Identity Services и никогда не должен публиковаться в коде.

Для Node.js-сервера укажите Client ID в локальном `.env`:

```env
GOOGLE_CLIENT_ID=ваш-client-id.apps.googleusercontent.com
```

Файл `.env` автоматически загружается сервером при запуске:

```bash
npm start
```

Кнопка Google использует реальный аккаунт и проверяет подпись ID-токена. На GitHub Pages вход ограничен браузерной сессией; для серверной сессии и остальных функций сайта нужен Node.js API.

## Проверка ИИ

Для Pollinations добавьте `POLLINATION_API_KEY` в `.env`. Без ключа сервер использует встроенную базовую эвристическую проверку.

## Администратор

Войдите или зарегистрируйтесь, откройте `/certolact` и введите код `90284211`.
