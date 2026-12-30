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
const demoStorageKey = "librarium_pages_demo";

const $ = (html) => { app.innerHTML = html; };
const esc = (value = "") => String(value).replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
const formatSize = bytes => bytes < 1024 ? `${bytes} Б` : bytes < 1048576 ? `${(bytes/1024).toFixed(1)} КБ` : `${(bytes/1048576).toFixed(1)} МБ`;
const statusLabel = status => ({ AI_CHECK:"ИИ проверяет", ADMIN_REVIEW:"У администраторов", APPROVED:"Опубликован", REJECTED:"Отклонён", AI_REJECTED:"ИИ отклонил" }[status] || status);

function demoDb() {
  let data;
  try { data = JSON.parse(localStorage.getItem(demoStorageKey) || "null"); } catch (_) {}
  if (!data) {
    const now = new Date().toISOString();
    data = { users: [], reports: [], files: [
      { id:"sample_book", title:"Искусство книжной иллюстрации", description:"Подборка материалов об истории книжной иллюстрации и графического дизайна.", originalName:"book-illustration.pdf", size:2460000, category:"Книги", ownerId:"archive", ownerName:"Архив", status:"APPROVED", createdAt:now, likes:24, saves:11, downloads:137, likedBy:[], savedBy:[] },
      { id:"sample_photo", title:"Архивные фотографии города", description:"Исторические фотографии из открытой коллекции.", originalName:"city-archive.zip", size:18200000, category:"Изображения", ownerId:"archive", ownerName:"Архив", status:"APPROVED", createdAt:now, likes:16, saves:7, downloads:92, likedBy:[], savedBy:[] },
      { id:"sample_audio", title:"Звуки старого радио", description:"Оцифрованные записи для ознакомления и изучения.", originalName:"radio-recordings.mp3", size:8400000, category:"Аудио", ownerId:"archive", ownerName:"Архив", status:"APPROVED", createdAt:now, likes:9, saves:4, downloads:61, likedBy:[], savedBy:[] },
    ] };
    localStorage.setItem(demoStorageKey, JSON.stringify(data));
  }
  return data;
}

function staticApi(path, options = {}) {
  const url = new URL(path, location.origin);
  const body = options.body && !(options.body instanceof FormData) ? JSON.parse(options.body) : {};
  const method = options.method || "GET";
  const respond = data => Promise.resolve(data);
  const fail = message => Promise.reject(new Error(message));
  const db = demoDb();
  const requireDemoUser = () => currentUser || null;

  if (url.pathname === "/api/config") return respond({ googleClientId:"" });
  if (method === "POST" && ["/api/register", "/api/login", "/api/google-auth"].includes(url.pathname)) {
    const email = (body.email || "").toLowerCase();
    let user = db.users.find(entry => entry.email === email);
    if (url.pathname === "/api/register") {
      if (user) return fail("Пользователь уже существует");
      user = { id:`demo_${Date.now()}`, name:body.name, email, role:"user", password:body.password };
      db.users.push(user);
    } else if (url.pathname === "/api/login" && (!user || user.password !== body.password)) {
      return fail("Неверный email или пароль");
    } else if (!user) {
      user = { id:`demo_${Date.now()}`, name:body.name || email.split("@")[0], email, role:"user" };
      db.users.push(user);
    }
    localStorage.setItem(demoStorageKey, JSON.stringify(db));
    return respond({ token:`demo_${user.id}`, user:{ id:user.id, name:user.name, email:user.email, role:user.role } });
  }
  if (url.pathname === "/api/admin/activate" && method === "POST") {
    const user = requireDemoUser();
    if (!user) return fail("Требуется авторизация");
    if (body.code !== "90284211") return fail("Неверный код активации");
    user.role = "admin";
    const stored = db.users.find(entry => entry.id === user.id); if (stored) stored.role = "admin";
    localStorage.setItem(demoStorageKey, JSON.stringify(db));
    return respond({ user:{ ...user } });
  }
  if (url.pathname === "/api/admin/application" && method === "POST") return requireDemoUser() ? respond({ status:"pending" }) : fail("Требуется авторизация");
  if (url.pathname === "/api/upload" && method === "POST") {
    const user = requireDemoUser();
    if (!user) return fail("Требуется авторизация");
    const form = options.body;
    const file = form.get("file");
    if (!file?.name) return fail("Выберите файл");
    const item = { id:`demo_file_${Date.now()}`, title:form.get("title") || file.name, description:form.get("description") || "", originalName:file.name, size:file.size, category:form.get("category") || "Другое", ownerId:user.id, ownerName:user.name, status:"ADMIN_REVIEW", aiDecision:"approve", aiReason:"Статический демонстрационный режим", createdAt:new Date().toISOString(), likes:0, saves:0, downloads:0, likedBy:[], savedBy:[] };
    db.files.push(item); localStorage.setItem(demoStorageKey, JSON.stringify(db));
    return respond({ item });
  }
  if (url.pathname === "/api/files" && method === "GET") {
    const q = (url.searchParams.get("q") || "").toLowerCase();
    const status = url.searchParams.get("status");
    let files = db.files.filter(item => status ? item.status === status : item.status === "APPROVED");
    if (q) files = files.filter(item => `${item.title} ${item.description} ${item.category} ${item.originalName}`.toLowerCase().includes(q));
    return respond({ files });
  }
  const fileAction = url.pathname.match(/^\/api\/files\/([^/]+)(?:\/(like|save|report|download))?$/);
  if (fileAction) {
    const [, id, action] = fileAction;
    const item = db.files.find(entry => entry.id === id);
    if (!item) return fail("Файл не найден");
    if (action === "download") return fail("Скачивание файлов доступно после подключения серверного хранилища");
    if (action === "report" && method === "POST") return requireDemoUser() ? respond({ status:"Жалоба отправлена" }) : fail("Требуется авторизация");
    if ((action === "like" || action === "save") && method === "POST") {
      const user = requireDemoUser();
      if (!user) return fail("Требуется авторизация");
      const field = action === "like" ? "likedBy" : "savedBy";
      const count = action === "like" ? "likes" : "saves";
      const active = !item[field].includes(user.id);
      item[field] = active ? [...item[field], user.id] : item[field].filter(value => value !== user.id);
      item[count] = item[field].length;
      localStorage.setItem(demoStorageKey, JSON.stringify(db));
      return respond({ active, count:item[count] });
    }
    if (item.status !== "APPROVED" && item.ownerId !== currentUser?.id && currentUser?.role !== "admin") return fail("Файл недоступен");
    return respond({ item });
  }
  if (url.pathname === "/api/transactions") {
    const user = requireDemoUser();
    return user ? respond({ files:db.files.filter(item => item.ownerId === user.id) }) : fail("Требуется авторизация");
  }
  if (url.pathname === "/api/admin/queue") {
    return currentUser?.role === "admin" ? respond({ files:db.files.filter(item => item.status === "ADMIN_REVIEW") }) : fail("Недостаточно прав");
  }
  const moderation = url.pathname.match(/^\/api\/admin\/files\/([^/]+)\/(approve|reject)$/);
  if (moderation && method === "POST") {
    if (currentUser?.role !== "admin") return fail("Недостаточно прав");
    const item = db.files.find(entry => entry.id === moderation[1]);
    if (!item) return fail("Файл не найден");
    item.status = moderation[2] === "approve" ? "APPROVED" : "REJECTED";
    localStorage.setItem(demoStorageKey, JSON.stringify(db));
    return respond({ item });
  }
  return fail("Функция недоступна в статическом предпросмотре");
}

async function api(path, options = {}) {
  if (isGitHubPages) return staticApi(path, options);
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
    accountActions.innerHTML = `<a class="btn" href="/upload" data-route="/upload">Загрузить</a>${currentUser.role === "admin" ? `<a class="btn" href="/admin" data-route="/admin">Админка</a>` : ""}<button class="avatar" title="${esc(currentUser.name)}" id="profileMenu">${esc(currentUser.name[0].toUpperCase())}</button>`;
  }
  document.querySelector("#profileMenu")?.addEventListener("click", () => navigate("/transactions"));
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
    <section class="container">
      <div class="section-head"><h2>Недавно опубликовано</h2><a class="btn" href="/search" data-route="/search">Все материалы</a></div>
      <div class="grid">${files.map(fileCard).join("") || `<div class="empty">Материалов пока нет</div>`}</div>
    </section>`;
  bindRoutes();
  document.querySelector("#homeSearch").onsubmit = event => {
    event.preventDefault();
    navigate(`/search?q=${encodeURIComponent(new FormData(event.currentTarget).get("q") || "")}`);
  };
  document.querySelectorAll("[data-file]").forEach(card => card.onclick = () => navigate(`/file/${card.dataset.file}`));
}

function fileCard(item) {
  const ext = item.originalName.split(".").pop().slice(0, 4).toUpper();
  return `<article class="card" data-file="${item.id}"><div class="file-icon">${esc(ext || "FILE")}</div><h3>${esc(item.title)}</h3><p>${esc(item.description || "Описание отсутствует")}</p><div class="meta"><span>${esc(item.category)}</span><span>${formatSize(item.size)}</span></div></article>`;
}

async function renderSearch() {
  const q = new URLSearchParams(location.search).get("q") || "";
  let files = [];
  try { files = (await api(`/api/files?q=${encodeURIComponent(q)}`)).files; } catch (_) {}
  $(` <div class="container"><div class="section-head"><h1 class="page-title">Поиск в архиве</h1></div>
    <form class="searchbox" id="searchForm" style="margin-bottom:26px"><input name="q" value="${esc(q)}" placeholder="Введите название или тему"><button>⌕</button></form>
    <div class="meta" style="margin-bottom:12px"><span>${files.length} ${files.length === 1 ? "результат" : "результатов"}</span></div>
    <div class="grid">${files.map(fileCard).join("") || `<div class="empty">Ничего не найдено</div>`}</div></div>`);
  document.querySelector("#searchForm").onsubmit = event => { event.preventDefault(); navigate(`/search?q=${encodeURIComponent(new FormData(event.currentTarget).get("q") || "")}`); };
  document.querySelectorAll("[data-file]").forEach(card => card.onclick = () => navigate(`/file/${card.dataset.file}`));
}

async function renderAuth(register) {
  $(`<div class="auth-layout"><div class="auth-card"><div class="eyebrow">${register ? "Создание профиля" : "Добро пожаловать"}</div><h1>${register ? "Регистрация" : "Вход"}</h1>
    <button class="btn google-btn" id="googleBtn" type="button"><span>G</span> Продолжить через Google</button><div class="divider"><span>или email</span></div>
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
  document.querySelector("#googleBtn").onclick = googleDemo;
}

async function googleDemo() {
  const config = await api("/api/config");
  if (!config.googleClientId) {
    const email = prompt("Для демо-входа через Google введите email:");
    if (!email) return;
    const name = email.split("@")[0];
    try { const data = await api("/api/google-auth", { method:"POST", body:JSON.stringify({ email, name }) }); setSession(data); navigate("/transactions"); }
    catch (error) { toast(error.message); }
    return;
  }

  await loadGoogleScript();
  google.accounts.id.initialize({
    client_id: config.googleClientId,
    callback: async response => {
      try {
        const payload = JSON.parse(atob(response.credential.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
        if (!payload.email || !payload.name) throw new Error("Google не предоставил данные профиля");
        const data = await api("/api/google-auth", { method:"POST", body:JSON.stringify({ email: payload.email, name: payload.name }) });
        setSession(data);
        navigate("/transactions");
      } catch (error) { toast(error.message); }
    }
  });
  google.accounts.id.prompt();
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
  $(`<div class="container"><div class="section-head"><h1 class="page-title">Мои загрузки</h1><a class="btn primary" href="/upload" data-route="/upload">Новая загрузка</a></div><div class="transactions">${files.map(item => `<div class="transaction"><div class="file-icon" style="margin:0">${esc(item.originalName.split(".").pop().slice(0,4).toUpperCase())}</div><div><strong>${esc(item.title)}</strong><div style="color:var(--muted);font-size:12px;margin-top:5px">${formatSize(item.size)} · ${new Date(item.createdAt).toLocaleDateString("ru-RU")}</div></div><div><span class="status ${item.status}">${statusLabel(item.status)}</span></div></div>`).join("") || `<div class="empty">Загрузок пока нет</div>`}</div></div>`);
  bindRoutes();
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
  let files = [];
  try { files = (await api("/api/admin/queue")).files; } catch (_) {}
  $(`<div class="container"><div class="section-head"><h1 class="page-title">Панель модерации</h1></div><div class="admin-layout"><aside class="sidebar"><button class="side-link active">На проверке · ${files.length}</button><a class="side-link" href="/transactions" data-route="/transactions">Мои загрузки</a></aside><section class="panel">${files.map(item => `<div class="transaction" style="grid-template-columns:44px 1fr auto"><div class="file-icon" style="margin:0">AI</div><div><strong>${esc(item.title)}</strong><p style="color:var(--muted);font-size:12px;margin:5px 0">${esc(item.aiReason || "ИИ-проверка выполняется")}</p><span class="status ${item.status}">${statusLabel(item.status)}</span></div><div><button class="btn" data-moderate="${item.id}" data-action="reject">Отклонить</button><button class="btn primary" data-moderate="${item.id}" data-action="approve">Одобрить</button></div></div>`).join("") || `<div class="empty">Очередь пуста</div>`}</section></div></div>`);
  bindRoutes();
  document.querySelectorAll("[data-moderate]").forEach(button => button.onclick = async () => {
    const note = prompt("Комментарий модератора:", "") || "";
    try { await api(`/api/admin/files/${button.dataset.moderate}/${button.dataset.action}`, { method:"POST", body:JSON.stringify({ note }) }); toast(button.dataset.action === "approve" ? "Файл опубликован" : "Файл отклонён"); renderAdmin(); } catch (error) { toast(error.message); }
  });
}

async function renderSupport() {
  $(`<div class="container"><div class="section-head"><h1 class="page-title">Центр поддержки</h1></div><div class="form-grid"><div class="panel"><h2>Популярные вопросы</h2><div class="field"><strong>Сколько проверяется файл?</strong><p style="color:var(--muted)">Обычно от 1 до 5 часов после ИИ-проверки.</p></div><div class="field"><strong>Какие файлы принимаются?</strong><p style="color:var(--muted)">Не нарушающие авторские права и правила сообщества.</p></div></div><div class="panel"><h2>Написать в поддержку</h2><form id="supportForm"><div class="field"><label>Email</label><input type="email" required></div><div class="field"><label>Сообщение</label><textarea required></textarea></div><button class="btn primary">Отправить</button></form></div></div></div>`);
  document.querySelector("#supportForm").onsubmit = event => { event.preventDefault(); toast("Сообщение отправлено"); event.currentTarget.reset(); };
}

window.addEventListener("popstate", render);
renderAccount();
render();
