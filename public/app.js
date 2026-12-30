const app = document.querySelector("#app");
const accountActions = document.querySelector("#accountActions");
const toastEl = document.querySelector("#toast");
let currentUser = JSON.parse(localStorage.getItem("librarium_user") || "null");
let token = localStorage.getItem("librarium_token") || "";
const isGitHubPages = location.hostname === "vanyapepei920-sudo.github.io";
const appBase = isGitHubPages ? "/Filost" : "";
const appPath = () => {
  const path = location.pathname;
  return appBase && path.startsWith(appBase) ? path.slice(appBase.length) || "/" : path;
};
const pagesAdminKey = "librarium_pages_admin";
const pagesDataKey = "librarium_pages_data";
const $ = (html) => { app.innerHTML = html; };
const esc = (value = "") => String(value).replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
const formatSize = bytes => bytes < 1024 ? `${bytes} Б` : bytes < 1048576 ? `${(bytes/1024).toFixed(1)} КБ` : `${(bytes/1048576).toFixed(1)} МБ`;
const statusLabel = status => ({ AI_CHECK:"ИИ проверяет", ADMIN_REVIEW:"У администраторов", APPROVED:"Опубликован", REJECTED:"Отклонён", AI_REJECTED:"ИИ отклонил" }[status] || status);

async function api(path, options = {}) {
  if (isGitHubPages) {
    const url = new URL(path, location.origin);
    const body = options.body && !(options.body instanceof FormData) ? JSON.parse(options.body) : {};
    if (url.pathname === "/api/admin/activate" && (options.method || "GET") === "POST") {
      if (String(body.code || "") !== "90284211") return Promise.reject(new Error("Неверный пин-код"));
      if (!currentUser) {
        currentUser = {
          id:"pages_admin",
          name:"Администратор",
          email:"admin@librarium.local",
          role:"admin",
          bio:"Локальная администрация GitHub Pages"
        };
        token = "pages_admin_session";
        localStorage.setItem("librarium_token", token);
      }
      currentUser = { ...currentUser, role:"admin" };
      localStorage.setItem("librarium_user", JSON.stringify(currentUser));
      localStorage.setItem(pagesAdminKey, "true");
      return Promise.resolve({ user:{ ...currentUser } });
    }
    if (url.pathname === "/api/admin/application" && (options.method || "GET") === "POST") {
      if (!currentUser) return Promise.reject(new Error("Сначала войдите в аккаунт"));
      localStorage.setItem(`${pagesAdminKey}_application`, JSON.stringify({ reason:String(body.reason || "").trim(), status:"pending", createdAt:new Date().toISOString() }));
      return Promise.resolve({ status:"pending" });
    }
    if (url.pathname === "/api/admin/overview" && (options.method || "GET") === "GET") {
      if (!currentUser || currentUser.role !== "admin") return Promise.reject(new Error("Недостаточно прав"));
      let data = {};
      try { data = JSON.parse(localStorage.getItem(pagesDataKey) || "{}"); } catch (_) {}
      data.files = Array.isArray(data.files) ? data.files : [];
      data.reports = Array.isArray(data.reports) ? data.reports : [];
      data.applications = localStorage.getItem(`${pagesAdminKey}_application`) ? [JSON.parse(localStorage.getItem(`${pagesAdminKey}_application`))] : [];
      return Promise.resolve({
        files:data.files,
        reports:data.reports,
        applications:data.applications,
        totals:{ pendingFiles:data.files.length, reports:data.reports.length, applications:data.applications.length, published:Number(localStorage.getItem("librarium_pages_published") || 0) },
      });
    }
    if (url.pathname === "/api/admin/queue" && (options.method || "GET") === "GET") {
      if (!currentUser || currentUser.role !== "admin") return Promise.reject(new Error("Недостаточно прав"));
      let data = {};
      try { data = JSON.parse(localStorage.getItem(pagesDataKey) || "{}"); } catch (_) {}
      return Promise.resolve({ files:Array.isArray(data.files) ? data.files : [] });
    }
    if (url.pathname === "/api/me" && (options.method || "GET") === "GET") {
      return currentUser ? Promise.resolve({ user:{ ...currentUser, bio:currentUser.bio || "" } }) : Promise.reject(new Error("Требуется авторизация"));
    }
    if (url.pathname === "/api/profile" && (options.method || "GET") === "POST") {
      if (!currentUser) return Promise.reject(new Error("Требуется авторизация"));
      currentUser = { ...currentUser, name:String(body.name || "").trim(), bio:String(body.bio || "").trim() };
      localStorage.setItem("librarium_user", JSON.stringify(currentUser));
      return Promise.resolve({ user:{ ...currentUser } });
    }
    if (url.pathname === "/api/saved" && (options.method || "GET") === "GET") return Promise.resolve({ files:[] });
    if (url.pathname === "/api/transactions" && (options.method || "GET") === "GET") return Promise.resolve({ files:[] });
    if (url.pathname === "/api/files" && (options.method || "GET") === "GET") return Promise.resolve({ files:[] });
  }
  const headers = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!(options.body instanceof FormData) && options.body) headers["Content-Type"] = "application/json";
  const response = await fetch(path, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Произошла ошибка");
  return data;
}

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("show");
  setTimeout(() => toastEl.classList.remove("show"), 2600);
}

function setSession(data) {
  token = data.token;
  currentUser = data.user;
  localStorage.setItem("librarium_token", token);
  localStorage.setItem("librarium_user", JSON.stringify(currentUser));
  renderAccount();
}

function logout() {
  token = ""; currentUser = null;
  localStorage.removeItem("librarium_token"); localStorage.removeItem("librarium_user");
  renderAccount(); navigate("/");
}

function renderAccount() {
  if (!currentUser) {
    accountActions.innerHTML = `<a class="btn" href="/login" data-route="/login">Войти</a><a class="btn primary" href="/register" data-route="/register">Регистрация</a>`;
  } else {
    accountActions.innerHTML = `<a class="btn primary upload-nav" href="/upload" data-route="/upload">＋ Загрузить</a>${currentUser.role === "admin" ? `<a class="btn" href="/admin" data-route="/admin">Админка</a>` : ""}<a class="profile-link" href="/profile" data-route="/profile"><span class="avatar">${esc(currentUser.name[0].toUpperCase())}</span><span>${esc(currentUser.name)}</span></a><button class="btn logout-btn" id="logoutBtn">Выйти</button>`;
  }
  document.querySelector("#logoutBtn")?.addEventListener("click", logout);
  bindRoutes();
}

function navigate(path) {
  history.pushState({}, "", `${appBase}${path === "/" ? "/" : path}`);
  render();
  window.scrollTo(0, 0);
}

function bindRoutes(root = document) {
  root.querySelectorAll("[data-route]").forEach(link => {
    link.onclick = event => { event.preventDefault(); navigate(link.dataset.route); };
  });
}

async function render() {
  bindRoutes(document);
  const path = appPath().replace(/\/+$/, "") || "/";
  if (path === "/") return renderHome();
  if (path === "/search") return renderSearch();
  if (path === "/login") return renderAuth(false);
  if (path === "/register") return renderAuth(true);
  if (path === "/support") return renderSupport();
  if (path === "/upload") return renderUpload();
  if (path === "/transactions") return renderTransactions();
  if (path === "/profile") return renderProfile();
  if (path === "/saved") return renderSaved();
  if (path === "/certolact") return renderCertolact();
  if (path === "/admin") return renderAdmin();
  if (path.startsWith("/file/")) return renderDetail(path.split("/")[2]);
  return renderHome();
}

async function renderHome() {
  let files = [];
  try { files = (await api("/api/files")).files.slice(0, 6); } catch (_) {}
  app.innerHTML = `
    <section class="hero">
      <div class="hero-inner">
        <div>
          <div class="eyebrow">Цифровая публичная библиотека</div>
          <h1>Сохраним знания для будущего</h1>
          <p>Ищите книги, документы, аудио, изображения и другие материалы в открытом цифровом архиве.</p>
          <form class="searchbox" id="homeSearch"><input name="q" placeholder="Поиск по названию, автору или теме"><button aria-label="Искать">⌕</button></form>
        </div>
        <div class="hero-art"><div class="book-stack"><div class="book"></div><div class="book"></div><div class="book"></div></div></div>
      </div>
    </section>
    <section class="container category-section">
      <div class="section-head"><div><div class="eyebrow">Откройте новое</div><h2>Исследуйте архив</h2></div></div>
      <div class="category-grid">
        ${["Книги","Документы","Изображения","Аудио","Видео","Другое"].map((category, index) => `<button class="category-tile" data-category="${esc(category)}"><span class="category-number">0${index + 1}</span><strong>${esc(category)}</strong><span>Смотреть коллекцию →</span></button>`).join("")}
      </div>
    </section>
    <section class="container">
      <div class="section-head"><div><div class="eyebrow">Из открытого каталога</div><h2>Недавно опубликовано</h2></div><a class="btn" href="/search" data-route="/search">Все материалы</a></div>
      <div class="grid">${files.map(fileCard).join("") || `<div class="empty">Материалов пока нет</div>`}</div>
    </section>`;
  bindRoutes();
  document.querySelector("#homeSearch").onsubmit = event => {
    event.preventDefault();
    navigate(`/search?q=${encodeURIComponent(new FormData(event.currentTarget).get("q") || "")}`);
  };
  document.querySelectorAll("[data-file]").forEach(card => card.onclick = () => navigate(`/file/${card.dataset.file}`));
  document.querySelectorAll("[data-category]").forEach(button => button.onclick = () => navigate(`/search?category=${encodeURIComponent(button.dataset.category)}`));
}

function fileCard(item) {
  const ext = item.originalName.split(".").pop().slice(0, 4).toUpper();
  return `<article class="card" data-file="${item.id}" tabindex="0" role="link"><div class="card-topline"><div class="file-icon">${esc(ext || "FILE")}</div><span class="card-category">${esc(item.category)}</span></div><h3>${esc(item.title)}</h3><p>${esc(item.description || "Описание отсутствует")}</p><div class="meta"><span>${formatSize(item.size)}</span><span>♡ ${item.likes || 0} · ↓ ${item.downloads || 0}</span></div></article>`;
}

async function renderSearch() {
  const params = new URLSearchParams(location.search);
  const q = params.get("q") || "";
  const category = params.get("category") || "";
  const sort = params.get("sort") || "recent";
  let files = [];
  const query = new URLSearchParams({ q, category, sort });
  try { files = (await api(`/api/files?${query}`)).files; } catch (_) {}
  $(`<div class="container page-container"><div class="page-intro"><div class="eyebrow">Каталог материалов</div><h1 class="page-title">Поиск в архиве</h1><p>Исследуйте книги, документы, аудио и другие открытые материалы.</p></div>
    <form class="search-panel" id="searchForm"><div class="searchbox"><input name="q" value="${esc(q)}" placeholder="Название, автор, тема или ключевое слово"><button aria-label="Искать">⌕</button></div>
      <div class="filter-row"><label class="filter-control"><span>Коллекция</span><select name="category"><option value="">Все коллекции</option>${["Книги","Документы","Изображения","Аудио","Видео","Другое"].map(item => `<option ${category === item ? "selected" : ""}>${item}</option>`).join("")}</select></label>
      <label class="filter-control"><span>Сортировать</span><select name="sort"><option value="recent" ${sort === "recent" ? "selected" : ""}>Сначала новые</option><option value="popular" ${sort === "popular" ? "selected" : ""}>Популярные</option><option value="title" ${sort === "title" ? "selected" : ""}>По названию</option></select></label>
      <button class="btn primary filter-submit">Показать материалы</button></div></form>
    <div class="results-head"><strong>${files.length} ${files.length === 1 ? "результат" : "результатов"}</strong>${category ? `<button class="text-button" id="clearFilters">Сбросить фильтры</button>` : ""}</div>
    <div class="grid">${files.map(fileCard).join("") || `<div class="empty">Материалы не найдены. Измените запрос или фильтры.</div>`}</div></div>`);
  document.querySelector("#searchForm").onsubmit = event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const next = new URLSearchParams();
    Object.entries(values).forEach(([key, value]) => { if (value) next.set(key, value); });
    navigate(`/search?${next}`);
  };
  document.querySelector("#clearFilters")?.addEventListener("click", () => navigate("/search"));
  document.querySelectorAll("[data-file]").forEach(card => card.onclick = () => navigate(`/file/${card.dataset.file}`));
  document.querySelectorAll("[data-file]").forEach(card => card.onkeydown = event => { if (event.key === "Enter") navigate(`/file/${card.dataset.file}`); });
}

async function renderAuth(register) {
  $(`<div class="auth-layout"><div class="auth-card"><div class="eyebrow">${register ? "Создание профиля" : "Добро пожаловать"}</div><h1>${register ? "Регистрация" : "Вход"}</h1>
    <div class="google-btn" id="googleBtn"></div><div class="divider"><span>или email</span></div>
    <form id="authForm">${register ? `<div class="field"><label>Имя</label><input name="name" required></div>` : ""}
      <div class="field"><label>Email</label><input name="email" type="email" required></div><div class="field"><label>Пароль</label><input name="password" type="password" minlength="6" required></div>
      <button class="btn primary" style="width:100%">${register ? "Создать аккаунт" : "Войти"}</button></form>
      <p style="text-align:center;color:var(--muted);font-size:13px">${register ? "Уже есть аккаунт?" : "Нет аккаунта?"} <a href="${register ? "/login" : "/register"}" data-route="${register ? "/login" : "/register"}">${register ? "Войти" : "Зарегистрироваться"}</a></p></div></div>`);
  bindRoutes();
  document.querySelector("#authForm").onsubmit = async event => {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const data = await api(register ? "/api/register" : "/api/login", { method:"POST", body:JSON.stringify(body) });
      setSession(data); toast(register ? "Аккаунт создан" : "Вы вошли"); navigate("/transactions");
    } catch (error) { toast(error.message); }
  };
  initializeGoogleSignIn();
}

async function initializeGoogleSignIn() {
  try {
    const config = isGitHubPages ? window.LIBRARIUM_CONFIG : await api("/api/config");
    if (!config?.googleClientId) throw new Error("Google OAuth не настроен");
    await loadGoogleScript();
    google.accounts.id.initialize({
      client_id: config.googleClientId,
      callback: async response => {
        try {
          if (isGitHubPages) {
            const claims = await verifyGoogleCredential(response.credential, config.googleClientId);
            setSession({
              token: response.credential,
              user: { id: claims.sub, name: claims.name || claims.email, email: claims.email, role: "user" }
            });
            navigate("/transactions");
            return;
          }
          const data = await api("/api/google-auth", { method:"POST", body:JSON.stringify({ credential:response.credential }) });
          setSession(data);
          navigate("/transactions");
        } catch (error) { toast(error.message); }
      }
    });
    google.accounts.id.renderButton(document.querySelector("#googleBtn"), {
      theme:"outline", size:"large", text:"continue_with", shape:"rectangular", width:360
    });
  } catch (error) { toast(error.message); }
}

async function verifyGoogleCredential(credential, clientId) {
  const parts = credential.split(".");
  if (parts.length !== 3) throw new Error("Некорректный токен Google");
  const decode = part => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0))));
  const header = decode(parts[0]);
  const claims = decode(parts[1]);
  if (header.alg !== "RS256" || !header.kid) throw new Error("Неподдерживаемая подпись Google");
  if (claims.aud !== clientId || !["https://accounts.google.com", "accounts.google.com"].includes(claims.iss)) {
    throw new Error("Токен выдан для другого приложения");
  }
  if (!Number.isFinite(claims.exp) || !Number.isFinite(claims.iat) || claims.exp * 1000 <= Date.now() ||
      claims.iat * 1000 > Date.now() + 60000 || ![true, "true"].includes(claims.email_verified)) {
    throw new Error("Токен Google истёк или профиль не подтверждён");
  }

  const response = await fetch("https://www.googleapis.com/oauth2/v3/certs");
  if (!response.ok) throw new Error("Не удалось проверить подпись Google");
  const { keys } = await response.json();
  const jwk = keys.find(key => key.kid === header.kid);
  if (!jwk) throw new Error("Ключ подписи Google не найден");
  const publicKey = await crypto.subtle.importKey("jwk", jwk, { name:"RSASSA-PKCS1-v1_5", hash:"SHA-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    publicKey,
    Uint8Array.from(atob(parts[2].replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0)),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  );
  if (!valid || !claims.sub || !claims.email) throw new Error("Не удалось подтвердить аккаунт Google");
  return claims;
}

function loadGoogleScript() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve();
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error("Не удалось загрузить Google Identity Services"));
    document.head.appendChild(script);
  });
}

async function renderUpload() {
  if (!currentUser) return navigate("/login");
  $(`<div class="container"><div class="section-head"><h1 class="page-title">Добавить материал</h1></div><div class="panel" style="max-width:820px">
    <form id="uploadForm"><div class="form-grid"><div class="field"><label>Название</label><input name="title" required></div><div class="field"><label>Категория</label><select name="category"><option>Книги</option><option>Документы</option><option>Изображения</option><option>Аудио</option><option>Видео</option><option>Другое</option></select></div></div>
    <div class="field"><label>Описание</label><textarea name="description" placeholder="Расскажите, что содержит материал"></textarea></div>
    <label class="dropzone" id="dropzone"><div><strong id="fileLabel">Выберите файл</strong><span>до 100 МБ</span><input id="fileInput" name="file" type="file" required></div></label>
    <button class="btn primary" style="margin-top:18px">Отправить на проверку</button></form></div></div>`);
  document.querySelector("#fileInput").onchange = event => { if (event.target.files[0]) document.querySelector("#fileLabel").textContent = event.target.files[0].name; };
  document.querySelector("#uploadForm").onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    try {
      const data = await api("/api/upload", { method:"POST", body:formData });
      toast("Файл отправлен на проверку ИИ");
      navigate(`/file/${data.item.id}`);
    } catch (error) { toast(error.message); }
  };
}

async function renderTransactions() {
  if (!currentUser) return navigate("/login");
  let files = [];
  try { files = (await api("/api/transactions")).files; } catch (_) {}
  $(`<div class="container page-container"><div class="page-intro"><div class="eyebrow">Ваш архив</div><h1 class="page-title">Мои загрузки</h1><p>Отслеживайте проверку материалов и управляйте своими публикациями.</p></div><div class="section-head"><span class="results-count">${files.length} материалов</span><a class="btn primary" href="/upload" data-route="/upload">＋ Добавить материал</a></div><div class="transactions">${files.map(item => `<div class="transaction"><div class="file-icon" style="margin:0">${esc(item.originalName.split(".").pop().slice(0,4).toUpperCase())}</div><div><strong>${esc(item.title)}</strong><div class="transaction-meta">${formatSize(item.size)} · ${new Date(item.createdAt).toLocaleDateString("ru-RU")}</div></div><div><span class="status ${item.status}">${statusLabel(item.status)}</span></div></div>`).join("") || `<div class="empty"><span class="empty-icon">▤</span><h2>Загрузок пока нет</h2><p>Ваши материалы появятся здесь после отправки на проверку.</p><a class="btn primary" href="/upload" data-route="/upload">Загрузить первый материал</a></div>`}</div></div>`);
  bindRoutes();
}

async function renderProfile() {
  if (!currentUser) return navigate("/login");
  let profile = currentUser;
  let uploads = [];
  let saved = [];
  try { profile = (await api("/api/me")).user; } catch (_) {}
  try { uploads = (await api("/api/transactions")).files; } catch (_) {}
  try { saved = (await api("/api/saved")).files; } catch (_) {}
  currentUser = { ...currentUser, ...profile };
  localStorage.setItem("librarium_user", JSON.stringify(currentUser));
  const initials = esc((currentUser.name || currentUser.email || "?").trim()[0].toUpperCase());
  $(`<div class="container page-container"><div class="page-intro"><div class="eyebrow">Личный кабинет</div><h1 class="page-title">Ваш профиль</h1><p>Настройки аккаунта, публикации и личная коллекция.</p></div>
    <div class="profile-layout"><aside class="profile-sidebar"><div class="profile-summary"><span class="profile-avatar">${initials}</span><strong>${esc(currentUser.name)}</strong><span>${esc(currentUser.email)}</span><span class="role-label">${currentUser.role === "admin" ? "Администратор" : "Участник архива"}</span></div>
      <a class="profile-nav active" href="/profile" data-route="/profile">Обзор профиля</a><a class="profile-nav" href="/transactions" data-route="/transactions">Мои загрузки</a><a class="profile-nav" href="/saved" data-route="/saved">Сохранённое</a><button class="profile-nav logout-nav" id="profileLogout">Выйти из аккаунта</button></aside>
    <div class="profile-content"><section class="panel profile-stats"><div><strong>${uploads.length}</strong><span>Загрузки</span></div><div><strong>${saved.length}</strong><span>Сохранено</span></div><div><strong>${currentUser.role === "admin" ? "Да" : "Нет"}</strong><span>Модератор</span></div></section>
      <section class="panel profile-form-panel"><div class="panel-heading"><div><div class="eyebrow">Личные данные</div><h2>Информация профиля</h2></div></div><form id="profileForm">
        <div class="field"><label for="profileName">Имя в архиве</label><input id="profileName" name="name" maxlength="60" required value="${esc(currentUser.name)}"></div>
        <div class="field"><label for="profileEmail">Электронная почта</label><input id="profileEmail" value="${esc(currentUser.email)}" disabled><span class="field-hint">Email аккаунта нельзя изменить здесь.</span></div>
        <div class="field"><label for="profileBio">О себе</label><textarea id="profileBio" name="bio" maxlength="280" placeholder="Расскажите о своих интересах и коллекциях">${esc(currentUser.bio || "")}</textarea><span class="field-hint">До 280 символов.</span></div>
        <button class="btn primary">Сохранить изменения</button></form></section></div></div></div>`);
  bindRoutes();
  document.querySelector("#profileLogout").onclick = logout;
  document.querySelector("#profileForm").onsubmit = async event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    try {
      if (!isGitHubPages) {
        const result = await api("/api/profile", { method:"POST", body:JSON.stringify(values) });
        currentUser = { ...currentUser, ...result.user };
      } else {
        currentUser = { ...currentUser, ...values };
      }
      localStorage.setItem("librarium_user", JSON.stringify(currentUser));
      renderAccount();
      toast("Профиль обновлён");
      renderProfile();
    } catch (error) { toast(error.message); }
  };
}

async function renderSaved() {
  if (!currentUser) return navigate("/login");
  let files = [];
  try { files = (await api("/api/saved")).files; } catch (_) {}
  $(`<div class="container page-container"><div class="page-intro"><div class="eyebrow">Личная коллекция</div><h1 class="page-title">Сохранённое</h1><p>Материалы, к которым вы хотите вернуться.</p></div>
    <div class="section-head"><span class="results-count">${files.length} материалов</span><a class="text-button" href="/search" data-route="/search">Найти что-то новое →</a></div>
    <div class="grid">${files.map(fileCard).join("") || `<div class="empty"><span class="empty-icon">♡</span><h2>Коллекция пока пуста</h2><p>Нажмите «Сохранить» на странице любого материала, чтобы добавить его сюда.</p><a class="btn primary" href="/search" data-route="/search">Исследовать архив</a></div>`}</div></div>`);
  bindRoutes();
  document.querySelectorAll("[data-file]").forEach(card => card.onclick = () => navigate(`/file/${card.dataset.file}`));
}

async function renderDetail(id) {
  let item;
  try { item = (await api(`/api/files/${id}`)).item; } catch (error) { $(`<div class="container"><div class="empty">${esc(error.message)}</div></div>`); return; }
  $(`<div class="container"><div class="detail-layout"><div class="detail-main"><div class="eyebrow">${esc(item.category)}</div><h1>${esc(item.title)}</h1><p style="color:var(--muted);line-height:1.7">${esc(item.description || "Описание не добавлено.")}</p>
    ${item.status !== "APPROVED" ? `<div class="status ${item.status}" style="display:inline-block;margin-bottom:18px">${statusLabel(item.status)}</div>` : ""}
    <div class="detail-actions"><button class="btn primary" id="downloadBtn" ${item.status !== "APPROVED" ? "disabled" : ""}>Скачать</button><button class="btn" id="likeBtn">♡ <span>${item.likes}</span></button><button class="btn" id="saveBtn">Сохранить</button><button class="btn" id="reportBtn">Пожаловаться</button></div></div>
    <aside class="info-card"><h3>Сведения</h3><div class="info-row"><span>Формат</span><strong>${esc(item.originalName.split(".").pop().toUpperCase())}</strong></div><div class="info-row"><span>Размер</span><strong>${formatSize(item.size)}</strong></div><div class="info-row"><span>Скачивания</span><strong>${item.downloads}</strong></div><div class="info-row"><span>Автор</span><strong>${esc(item.ownerName)}</strong></div></aside></div></div>`);
  document.querySelector("#downloadBtn").onclick = () => { if (item.status === "APPROVED") location.href = `/api/files/${id}/download`; };
  ["like","save"].forEach(action => {
    const button = document.querySelector(`#${action}Btn`);
    button.onclick = async () => {
      if (!currentUser) return navigate("/login");
      try { const data = await api(`/api/files/${id}/${action}`, { method:"POST" }); button.querySelector("span")?.replaceChildren(document.createTextNode(data.count)); if (action === "save") button.textContent = data.active ? "Сохранено" : "Сохранить"; else toast(data.active ? "Лайк добавлен" : "Лайк убран"); } catch (error) { toast(error.message); }
    };
  });
  document.querySelector("#reportBtn").onclick = async () => {
    if (!currentUser) return navigate("/login");
    const reason = prompt("Причина жалобы:");
    if (!reason) return;
    try { await api(`/api/files/${id}/report`, { method:"POST", body:JSON.stringify({ reason }) }); toast("Жалоба отправлена"); } catch (error) { toast(error.message); }
  };
}

async function renderCertolact() {
  $(`<div class="container"><div class="section-head"><h1 class="page-title">Центр активации Certolact</h1></div><div class="panel" style="max-width:720px">
    ${currentUser ? `<div class="form-grid"><div><h3>Активация кодом</h3><div class="field"><label>Код активации</label><input id="adminCode" inputmode="numeric" placeholder="Введите код"></div><button class="btn primary" id="codeBtn">Войти через код</button></div><div><h3>Заявка на права</h3><div class="field"><label>Почему вам нужен доступ?</label><textarea id="applicationReason"></textarea></div><button class="btn" id="applyBtn">Отправить заявку</button></div></div>` : `<div class="empty">Для активации войдите в аккаунт</div><div style="text-align:center"><a class="btn primary" href="/login" data-route="/login">Войти</a></div>`}</div></div>`);
  bindRoutes();
  document.querySelector("#codeBtn")?.addEventListener("click", async () => {
    try { const data = await api("/api/admin/activate", { method:"POST", body:JSON.stringify({ code:document.querySelector("#adminCode").value }) }); setSession({ token, user:data.user }); toast("Права администратора активированы"); navigate("/admin"); } catch (error) { toast(error.message); }
  });
  document.querySelector("#applyBtn")?.addEventListener("click", async () => {
    try { await api("/api/admin/application", { method:"POST", body:JSON.stringify({ reason:document.querySelector("#applicationReason").value }) }); toast("Заявка отправлена"); } catch (error) { toast(error.message); }
  });
}

async function renderAdmin() {
  if (!currentUser) return navigate("/login");
  if (currentUser.role !== "admin") return $(`<div class="container"><div class="panel"><h1>Нет доступа</h1><p>Получить права можно на странице <a href="/certolact" data-route="/certolact">Certolact</a>.</p></div></div>`), bindRoutes();
  const activeTab = new URLSearchParams(location.search).get("tab") || "files";
  let overview;
  let loadError = "";
  try { overview = await api("/api/admin/overview"); } catch (error) { loadError = error.message; }
  const totals = overview?.totals || { pendingFiles:0, reports:0, applications:0, published:0 };
  const tabs = [
    { id:"files", label:"Файлы на проверке", count:totals.pendingFiles },
    { id:"reports", label:"Жалобы", count:totals.reports },
    { id:"applications", label:"Заявки администраторов", count:totals.applications },
  ];
  let content = "";
  if (loadError) {
    content = `<div class="admin-error"><strong>Не удалось загрузить данные модерации.</strong><p>${esc(loadError)}</p><p>Панель требует работающий сервер архива и действующую сессию администратора.</p></div>`;
  } else if (activeTab === "reports") {
    content = overview.reports.length ? overview.reports.map(report => `<article class="admin-review-card">
      <div class="admin-review-top"><span class="status status-report">Жалоба</span><span class="admin-date">${new Date(report.createdAt).toLocaleString("ru-RU")}</span></div>
      <h3>${esc(report.fileTitle)}</h3><p class="admin-review-description">${esc(report.reason)}</p>
      <div class="admin-review-meta"><span>Отправитель: <strong>${esc(report.reporterName)}</strong></span><a class="text-button" href="/file/${encodeURIComponent(report.fileId)}" data-route="/file/${encodeURIComponent(report.fileId)}">Открыть материал ↗</a></div>
      <div class="admin-review-actions"><button class="btn" data-resolve-report="${esc(report.id)}">Закрыть жалобу</button></div></article>`).join("") : `<div class="empty"><span class="empty-icon">✓</span><h2>Открытых жалоб нет</h2><p>Новые жалобы на материалы появятся в этом списке.</p></div>`;
  } else if (activeTab === "applications") {
    content = overview.applications.length ? overview.applications.map(application => `<article class="admin-review-card">
      <div class="admin-review-top"><span class="status status-application">Заявка на доступ</span><span class="admin-date">${new Date(application.application.createdAt).toLocaleString("ru-RU")}</span></div>
      <h3>${esc(application.name)}</h3><p class="admin-review-meta">${esc(application.email)}</p><p class="admin-review-description">${esc(application.application.reason || "Причина не указана")}</p>
      <div class="admin-review-actions"><button class="btn danger" data-application="${esc(application.userId)}" data-action="reject">Отклонить</button><button class="btn primary" data-application="${esc(application.userId)}" data-action="approve">Выдать права администратора</button></div></article>`).join("") : `<div class="empty"><span class="empty-icon">✓</span><h2>Новых заявок нет</h2><p>Заявки пользователей появятся здесь.</p></div>`;
  } else {
    content = overview.files.length ? overview.files.map(item => `<article class="admin-review-card">
      <div class="admin-review-top"><div><span class="status ${item.status}">ИИ: ${item.aiDecision === "reject" ? "рекомендован отказ" : "рекомендована публикация"}</span><span class="status risk-${esc(item.aiRisk || "unknown")}">Риск: ${esc(item.aiRisk || "не указан")}</span></div><span class="admin-date">${new Date(item.createdAt).toLocaleString("ru-RU")}</span></div>
      <h3>${esc(item.title)}</h3><p class="admin-review-description">${esc(item.description || "Автор не добавил описание.")}</p>
      <div class="admin-review-meta"><span>Автор: <strong>${esc(item.ownerName)}</strong></span><span>${esc(item.category)} · ${esc(item.originalName)} · ${formatSize(item.size)}</span></div>
      <div class="ai-summary"><strong>Заключение ИИ</strong><span>${esc(item.aiReason || "Автоматическая проверка завершена.")}</span></div>
      <div class="admin-review-actions"><button class="btn" data-download-review="${esc(item.id)}">Скачать для проверки</button><button class="btn danger" data-moderate="${esc(item.id)}" data-action="reject">Отклонить</button><button class="btn primary" data-moderate="${esc(item.id)}" data-action="approve">Одобрить и опубликовать</button></div></article>`).join("") : `<div class="empty"><span class="empty-icon">✓</span><h2>Очередь пуста</h2><p>Проверенные ИИ файлы будут направляться сюда для решения администратора.</p></div>`;
  }
  $(`<div class="container page-container admin-page"><div class="page-intro"><div class="eyebrow">Рабочее пространство</div><h1 class="page-title">Центр модерации</h1><p>Проверьте рекомендации ИИ, рассмотрите жалобы и управляйте заявками на доступ.</p></div>
    ${loadError ? "" : `<div class="admin-stats"><div><span>Ожидают проверки</span><strong>${totals.pendingFiles}</strong></div><div><span>Открытые жалобы</span><strong>${totals.reports}</strong></div><div><span>Заявки на доступ</span><strong>${totals.applications}</strong></div><div><span>Опубликовано</span><strong>${totals.published}</strong></div></div>`}
    <div class="admin-workspace"><aside class="admin-sidebar"><div class="admin-sidebar-title">МОДЕРАЦИЯ</div>${tabs.map(tab => `<a class="admin-tab ${activeTab === tab.id ? "active" : ""}" href="/admin?tab=${tab.id}" data-route="/admin?tab=${tab.id}"><span>${tab.label}</span><span class="admin-tab-count">${tab.count}</span></a>`).join("")}<div class="admin-sidebar-divider"></div><a class="admin-tab" href="/certolact" data-route="/certolact"><span>Доступ администраторов</span><span>↗</span></a></aside>
      <section class="admin-main"><div class="admin-main-heading"><div><div class="eyebrow">Очередь проверки</div><h2>${esc(tabs.find(tab => tab.id === activeTab)?.label || tabs[0].label)}</h2></div><button class="btn" id="refreshAdmin">Обновить</button></div><div class="admin-reviews">${content}</div></section></div></div>`);
  bindRoutes();
  document.querySelector("#refreshAdmin").onclick = renderAdmin;
  document.querySelectorAll("[data-moderate]").forEach(button => button.onclick = async () => {
    const action = button.dataset.action;
    const note = prompt(action === "approve" ? "Комментарий модератора (необязательно):" : "Причина отказа:") || "";
    if (action === "reject" && !note.trim()) return toast("Укажите причину отказа");
    try { await api(`/api/admin/files/${button.dataset.moderate}/${action}`, { method:"POST", body:JSON.stringify({ note }) }); toast(action === "approve" ? "Файл опубликован" : "Файл отклонён"); renderAdmin(); } catch (error) { toast(error.message); }
  });
  document.querySelectorAll("[data-application]").forEach(button => button.onclick = async () => {
    const action = button.dataset.action;
    if (action === "approve" && !confirm("Выдать пользователю права администратора?")) return;
    try {
      await api(`/api/admin/applications/${button.dataset.application}/${action}`, { method:"POST", body:"{}" });
      toast(action === "approve" ? "Права администратора выданы" : "Заявка отклонена");
      renderAdmin();
    } catch (error) { toast(error.message); }
  });
  document.querySelectorAll("[data-resolve-report]").forEach(button => button.onclick = async () => {
    try {
      await api(`/api/admin/reports/${button.dataset.resolveReport}/resolve`, { method:"POST", body:"{}" });
      toast("Жалоба закрыта");
      renderAdmin();
    } catch (error) { toast(error.message); }
  });
  document.querySelectorAll("[data-download-review]").forEach(button => button.onclick = async () => {
    try {
      const response = await fetch(`/api/admin/files/${button.dataset.downloadReview}/download`, { headers:{ Authorization:`Bearer ${token}` } });
      if (!response.ok) throw new Error("Не удалось скачать файл для проверки");
      const blob = await response.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = decodeURIComponent(response.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] || "archive-file");
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (error) { toast(error.message); }
  });
}

async function renderSupport() {
  $(`<div class="container"><div class="section-head"><h1 class="page-title">Центр поддержки</h1></div><div class="form-grid"><div class="panel"><h2>Популярные вопросы</h2><div class="field"><strong>Сколько проверяется файл?</strong><p style="color:var(--muted)">Обычно от 1 до 5 часов после ИИ-проверки.</p></div><div class="field"><strong>Какие файлы принимаются?</strong><p style="color:var(--muted)">Не нарушающие авторские права и правила сообщества.</p></div></div><div class="panel"><h2>Написать в поддержку</h2><form id="supportForm"><div class="field"><label>Email</label><input type="email" required></div><div class="field"><label>Сообщение</label><textarea required></textarea></div><button class="btn primary">Отправить</button></form></div></div></div>`);
  document.querySelector("#supportForm").onsubmit = event => { event.preventDefault(); toast("Сообщение отправлено"); event.currentTarget.reset(); };
}

window.addEventListener("popstate", render);
renderAccount();
render();
