const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = __dirname;
const envPath = path.join(ROOT, ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (match && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2].replace(/^"(.*)"$|^'(.*)'$/, "$1$2");
    }
  }
}
const PUBLIC = path.join(ROOT, "public");
const UPLOADS = path.join(ROOT, "uploads");
const DATA_FILE = path.join(ROOT, "data", "db.json");
const PORT = Number(process.env.PORT || 3000);
const ADMIN_CODE = process.env.ADMIN_CODE || "90284211";
const sessions = new Map();

fs.mkdirSync(PUBLIC, { recursive: true });
fs.mkdirSync(UPLOADS, { recursive: true });
fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, JSON.stringify({ users: [], files: [], reports: [] }, null, 2));

let db = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
const save = () => fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
const uid = (prefix = "") => prefix + crypto.randomBytes(8).toString("hex");

function send(res, status, data, type = "application/json") {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(type === "application/json" ? JSON.stringify(data) : data);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 10 * 1024 * 1024) req.destroy();
    });
    req.on("end", () => {
      try { resolve(body ? JSON.parse(body) : {}); } catch (error) { reject(error); }
    });
  });
}

function userFrom(req) {
  const token = (req.headers.authorization || "").replace("Bearer ", "");
  return sessions.get(token) || null;
}

function requireUser(req, res) {
  const user = userFrom(req);
  if (!user) { send(res, 401, { error: "Требуется авторизация" }); return null; }
  return user;
}

async function aiReview(item) {
  const prompt = `Модератор цифрового архива. Оцени загрузку: название "${item.title}", описание "${item.description}", файл "${item.originalName}". Верни только JSON: {"decision":"approve","risk":"low","reason":"краткая причина"} или {"decision":"reject","risk":"high","reason":"краткая причина"}. Отказывай только при явных признаках вредоносного или незаконного контента.`;
  try {
    if (process.env.POLLINATION_API_KEY) {
      const response = await fetch("https://text.pollinations.ai/", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${process.env.POLLINATION_API_KEY}` },
        body: JSON.stringify({ messages: [{ role: "user", content: prompt }], model: "openai" }),
        signal: AbortSignal.timeout(15000),
      });
      if (response.ok) {
        const text = await response.text();
        const jsonText = text.match(/\{[\s\S]*\}/)?.[0];
        const result = jsonText ? JSON.parse(jsonText) : null;
        if (result?.decision === "approve" || result?.decision === "reject") {
          return { aiDecision: result.decision, aiRisk: result.risk || "medium", aiReason: result.reason || "Проверка ИИ завершена" };
        }
      }
    }
  } catch (_) {}

  const suspicious = /(malware|crack|keygen|порно|porn|exploit|virus|torrent)/i.test(`${item.title} ${item.description} ${item.originalName}`);
  return suspicious
    ? { aiDecision: "reject", aiRisk: "high", aiReason: "Автопроверка обнаружила потенциально запрещённые признаки" }
    : { aiDecision: "approve", aiRisk: "low", aiReason: "Явных нарушений не обнаружено" };
}

function parseMultipart(req) {
  return new Promise((resolve, reject) => {
    const type = req.headers["content-type"] || "";
    const match = type.match(/^multipart\/form-data;\s*boundary=(.+)$/i);
    if (!match) return reject(new Error("Ожидается multipart/form-data"));
    const boundary = Buffer.from("--" + match[1]);
    const chunks = [];
    req.on("data", chunk => chunks.push(chunk));
    req.on("end", () => {
      try {
        const data = Buffer.concat(chunks);
        const parts = [];
        let start = 0;
        while ((start = data.indexOf(boundary, start)) !== -1) {
          const headerStart = start + boundary.length + 2;
          const next = data.indexOf(boundary, headerStart);
          if (next === -1) break;
          const body = data.subarray(headerStart, next - 2);
          const sep = body.indexOf(Buffer.from("\r\n\r\n"));
          if (sep !== -1) {
            const header = body.subarray(0, sep).toString();
            const content = body.subarray(sep + 4);
            const name = /name="([^"]+)"/.exec(header)?.[1];
            const filename = /filename="([^"]+)"/.exec(header)?.[1];
            parts.push({ name, filename, content });
          }
          start = next;
        }
        resolve(parts);
      } catch (error) { reject(error); }
    });
  });
}

async function handleApi(req, res, url) {
  if (req.method === "POST" && url.pathname === "/api/register") {
    const body = await readJson(req);
    if (!body.name?.trim() || !body.email?.trim() || !body.password) return send(res, 400, { error: "Заполните все поля" });
    if (db.users.find(user => user.email === body.email.toLowerCase())) return send(res, 409, { error: "Пользователь уже существует" });
    const user = { id: uid("u_"), name: body.name.trim(), email: body.email.toLowerCase(), password: crypto.createHash("sha256").update(body.password).digest("hex"), role: "user", google: false };
    db.users.push(user);
    save();
    const token = uid("s_"); sessions.set(token, user);
    const publicUser = { id: user.id, name: user.name, email: user.email, role: user.role };
    return send(res, 201, { token, user: publicUser });
  }

  if (req.method === "POST" && url.pathname === "/api/login") {
    const body = await readJson(req);
    const hash = crypto.createHash("sha256").update(body.password || "").digest("hex");
    const user = db.users.find(item => item.email === (body.email || "").toLowerCase() && item.password === hash);
    if (!user) return send(res, 401, { error: "Неверный email или пароль" });
    const token = uid("s_"); sessions.set(token, user);
    return send(res, 200, { token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  }

  if (req.method === "POST" && url.pathname === "/api/google-auth") {
    const body = await readJson(req);
    if (!process.env.GOOGLE_CLIENT_ID) return send(res, 503, { error: "Google OAuth не настроен на сервере" });
    if (!body.credential) return send(res, 400, { error: "Не получен токен Google" });
    let claims;
    try {
      const verifyUrl = new URL("https://oauth2.googleapis.com/tokeninfo");
      verifyUrl.searchParams.set("id_token", body.credential);
      const response = await fetch(verifyUrl, { signal: AbortSignal.timeout(10000) });
      if (!response.ok) return send(res, 401, { error: "Токен Google недействителен" });
      claims = await response.json();
    } catch (error) {
      console.error("Google token verification failed:", error.message);
      return send(res, 502, { error: "Не удалось проверить токен Google" });
    }
    if (claims.aud !== process.env.GOOGLE_CLIENT_ID || claims.email_verified !== "true" || !claims.sub || !claims.email) {
      return send(res, 401, { error: "Токен Google не прошёл проверку" });
    }
    let user = db.users.find(item => item.googleSub === claims.sub) || db.users.find(item => item.email === claims.email.toLowerCase());
    if (!user) {
      user = { id: uid("u_"), name: claims.name || claims.email.split("@")[0], email: claims.email.toLowerCase(), password: null, role: "user", google: true, googleSub: claims.sub };
      db.users.push(user);
    } else {
      user.googleSub = claims.sub;
    }
    save();
    const token = uid("s_"); sessions.set(token, user);
    return send(res, 200, { token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  }

  if (req.method === "GET" && url.pathname === "/api/me") {
    const user = requireUser(req, res); if (!user) return;
    return send(res, 200, { user: { id: user.id, name: user.name, email: user.email, role: user.role, bio: user.bio || "" } });
  }

  if (req.method === "POST" && url.pathname === "/api/profile") {
    const user = requireUser(req, res); if (!user) return;
    const body = await readJson(req);
    const name = String(body.name || "").trim();
    const bio = String(body.bio || "").trim();
    if (!name || name.length > 60) return send(res, 400, { error: "Имя должно содержать от 1 до 60 символов" });
    if (bio.length > 280) return send(res, 400, { error: "Описание профиля не должно превышать 280 символов" });
    user.name = name;
    user.bio = bio;
    for (const file of db.files) if (file.ownerId === user.id) file.ownerName = name;
    save();
    return send(res, 200, { user: { id: user.id, name: user.name, email: user.email, role: user.role, bio: user.bio } });
  }

  if (req.method === "GET" && url.pathname === "/api/config") {
    return send(res, 200, { googleClientId: process.env.GOOGLE_CLIENT_ID || "" });
  }

  if (req.method === "POST" && url.pathname === "/api/admin/activate") {
    const user = requireUser(req, res); if (!user) return;
    const body = await readJson(req);
    if (body.code !== ADMIN_CODE) return send(res, 403, { error: "Неверный код активации" });
    user.role = "admin";
    const stored = db.users.find(item => item.id === user.id); if (stored) stored.role = "admin";
    save();
    return send(res, 200, { user: { id: user.id, name: user.name, email: user.email, role: "admin" } });
  }

  if (req.method === "POST" && url.pathname === "/api/admin/application") {
    const user = requireUser(req, res); if (!user) return;
    const body = await readJson(req);
    if (user.role === "admin") return send(res, 400, { error: "У вас уже есть права администратора" });
    user.adminApplication = { reason: String(body.reason || "").trim().slice(0, 1000), status: "pending", createdAt: new Date().toISOString() };
    const stored = db.users.find(item => item.id === user.id); if (stored) stored.adminApplication = user.adminApplication;
    save();
    return send(res, 200, { status: "pending" });
  }

  if (req.method === "POST" && url.pathname === "/api/upload") {
    const user = requireUser(req, res); if (!user) return;
    let parts;
    try { parts = await parseMultipart(req); } catch (error) { return send(res, 400, { error: error.message }); }
    const field = name => parts.find(part => part.name === name)?.content.toString("utf8") || "";
    const file = parts.find(part => part.name === "file");
    if (!file?.filename) return send(res, 400, { error: "Выберите файл" });
    if (file.content.length > 100 * 1024 * 1024) return send(res, 413, { error: "Максимальный размер файла — 100 МБ" });
    const id = uid("item_");
    const safeName = `${id}_${path.basename(file.filename).replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    fs.writeFileSync(path.join(UPLOADS, safeName), file.content);
    const item = {
      id, title: field("title").trim() || file.filename, description: field("description").trim(),
      originalName: file.filename, storedName: safeName, size: file.content.length,
      mime: "application/octet-stream", category: field("category") || "Другое",
      ownerId: user.id, ownerName: user.name, status: "AI_CHECK", aiDecision: null, aiRisk: null, aiReason: null,
      createdAt: new Date().toISOString(), likes: 0, saves: 0, downloads: 0, likedBy: [], savedBy: [],
    };
    db.files.push(item); save();
    aiReview(item).then(result => {
      const stored = db.files.find(entry => entry.id === id);
      if (!stored) return;
      Object.assign(stored, result);
      stored.status = "ADMIN_REVIEW";
      save();
    });
    return send(res, 201, { item });
  }

  if (req.method === "GET" && url.pathname === "/api/files") {
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();
    const status = url.searchParams.get("status");
    const category = url.searchParams.get("category");
    const sort = url.searchParams.get("sort") || "recent";
    let files = db.files;
    if (status) files = files.filter(item => item.status === status);
    else files = files.filter(item => item.status === "APPROVED");
    if (q) files = files.filter(item => `${item.title} ${item.description} ${item.category} ${item.originalName}`.toLowerCase().includes(q));
    if (category) files = files.filter(item => item.category === category);
    files = [...files];
    if (sort === "popular") files.sort((a, b) => b.downloads - a.downloads);
    else if (sort === "title") files.sort((a, b) => a.title.localeCompare(b.title, "ru"));
    else files.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return send(res, 200, { files });
  }

  const fileMatch = url.pathname.match(/^\/api\/files\/([^/]+)$/);
  if (req.method === "GET" && fileMatch) {
    const item = db.files.find(entry => entry.id === fileMatch[1]);
    if (!item) return send(res, 404, { error: "Файл не найден" });
    const user = userFrom(req);
    if (item.status !== "APPROVED" && item.ownerId !== user?.id && user?.role !== "admin") return send(res, 403, { error: "Файл недоступен" });
    return send(res, 200, { item });
  }

  const actionMatch = url.pathname.match(/^\/api\/files\/([^/]+)\/(like|save)$/);
  if (req.method === "POST" && actionMatch) {
    const user = requireUser(req, res); if (!user) return;
    const item = db.files.find(entry => entry.id === actionMatch[1]);
    if (!item) return send(res, 404, { error: "Файл не найден" });
    const field = actionMatch[2] === "like" ? "likedBy" : "savedBy";
    const countField = actionMatch[2] === "like" ? "likes" : "saves";
    const existing = item[field].includes(user.id);
    item[field] = existing ? item[field].filter(id => id !== user.id) : [...item[field], user.id];
    item[countField] = item[field].length;
    save();
    return send(res, 200, { active: !existing, count: item[countField] });
  }

  if (req.method === "POST" && url.pathname.match(/^\/api\/files\/[^/]+\/report$/)) {
    const user = requireUser(req, res); if (!user) return;
    const body = await readJson(req);
    const id = url.pathname.split("/")[3];
    if (!db.files.some(item => item.id === id)) return send(res, 404, { error: "Файл не найден" });
    const reason = String(body.reason || "").trim();
    if (!reason || reason.length > 1000) return send(res, 400, { error: "Укажите причину жалобы (до 1000 символов)" });
    db.reports.push({ id: uid("r_"), fileId: id, reason, ownerId: user.id, status: "pending", createdAt: new Date().toISOString() });
    save();
    return send(res, 201, { status: "Жалоба отправлена" });
  }

  if (req.method === "GET" && url.pathname === "/api/transactions") {
    const user = requireUser(req, res); if (!user) return;
    const files = db.files.filter(item => item.ownerId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return send(res, 200, { files });
  }

  if (req.method === "GET" && url.pathname === "/api/saved") {
    const user = requireUser(req, res); if (!user) return;
    const files = db.files.filter(item => item.status === "APPROVED" && item.savedBy.includes(user.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return send(res, 200, { files });
  }

  if (req.method === "GET" && url.pathname === "/api/admin/queue") {
    const user = requireUser(req, res); if (!user) return;
    if (user.role !== "admin") return send(res, 403, { error: "Недостаточно прав" });
    return send(res, 200, { files: db.files.filter(item => item.status === "ADMIN_REVIEW") });
  }

  if (req.method === "GET" && url.pathname === "/api/admin/overview") {
    const user = requireUser(req, res); if (!user) return;
    if (user.role !== "admin") return send(res, 403, { error: "Недостаточно прав" });
    const files = db.files.filter(item => item.status === "ADMIN_REVIEW");
    const reports = db.reports.filter(report => report.status !== "resolved").map(report => ({
      ...report,
      fileTitle: db.files.find(item => item.id === report.fileId)?.title || "Материал удалён",
      reporterName: db.users.find(item => item.id === report.ownerId)?.name || "Пользователь",
    }));
    const applications = db.users.filter(item => item.adminApplication?.status === "pending").map(item => ({
      userId: item.id, name: item.name, email: item.email, application: item.adminApplication,
    }));
    return send(res, 200, { files, reports, applications, totals: {
      pendingFiles: files.length, reports: reports.length, applications: applications.length, published: db.files.filter(item => item.status === "APPROVED").length,
    } });
  }

  const applicationReview = url.pathname.match(/^\/api\/admin\/applications\/([^/]+)\/(approve|reject)$/);
  if (req.method === "POST" && applicationReview) {
    const user = requireUser(req, res); if (!user) return;
    if (user.role !== "admin") return send(res, 403, { error: "Недостаточно прав" });
    const applicant = db.users.find(item => item.id === applicationReview[1]);
    if (!applicant?.adminApplication || applicant.adminApplication.status !== "pending") return send(res, 404, { error: "Заявка не найдена" });
    applicant.adminApplication.status = applicationReview[2] === "approve" ? "approved" : "rejected";
    applicant.adminApplication.reviewedAt = new Date().toISOString();
    if (applicationReview[2] === "approve") applicant.role = "admin";
    save();
    return send(res, 200, { status: applicant.adminApplication.status });
  }

  const reportResolution = url.pathname.match(/^\/api\/admin\/reports\/([^/]+)\/resolve$/);
  if (req.method === "POST" && reportResolution) {
    const user = requireUser(req, res); if (!user) return;
    if (user.role !== "admin") return send(res, 403, { error: "Недостаточно прав" });
    const report = db.reports.find(item => item.id === reportResolution[1]);
    if (!report) return send(res, 404, { error: "Жалоба не найдена" });
    report.status = "resolved";
    report.reviewedAt = new Date().toISOString();
    save();
    return send(res, 200, { status: report.status });
  }

  const moderationMatch = url.pathname.match(/^\/api\/admin\/files\/([^/]+)\/(approve|reject)$/);
  if (req.method === "POST" && moderationMatch) {
    const user = requireUser(req, res); if (!user) return;
    if (user.role !== "admin") return send(res, 403, { error: "Недостаточно прав" });
    const item = db.files.find(entry => entry.id === moderationMatch[1]);
    if (!item) return send(res, 404, { error: "Файл не найден" });
    const body = await readJson(req);
    item.status = moderationMatch[2] === "approve" ? "APPROVED" : "REJECTED";
    item.adminNote = body.note || "";
    item.reviewedAt = new Date().toISOString();
    save();
    return send(res, 200, { item });
  }

  const adminDownloadMatch = url.pathname.match(/^\/api\/admin\/files\/([^/]+)\/download$/);
  if (req.method === "GET" && adminDownloadMatch) {
    const user = requireUser(req, res); if (!user) return;
    if (user.role !== "admin") return send(res, 403, { error: "Недостаточно прав" });
    const item = db.files.find(entry => entry.id === adminDownloadMatch[1]);
    if (!item) return send(res, 404, { error: "Файл не найден" });
    const filePath = path.join(UPLOADS, item.storedName);
    if (!fs.existsSync(filePath)) return send(res, 404, { error: "Файл не найден на диске" });
    res.writeHead(200, {
      "Content-Disposition": `attachment; filename="${encodeURIComponent(item.originalName)}"`,
      "Content-Type": "application/octet-stream",
      "Cache-Control": "no-store",
    });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  const downloadMatch = url.pathname.match(/^\/api\/files\/([^/]+)\/download$/);
  if (req.method === "GET" && downloadMatch) {
    const item = db.files.find(entry => entry.id === downloadMatch[1]);
    if (!item || item.status !== "APPROVED") return send(res, 404, { error: "Файл недоступен" });
    const filePath = path.join(UPLOADS, item.storedName);
    if (!fs.existsSync(filePath)) return send(res, 404, { error: "Файл не найден на диске" });
    item.downloads += 1; save();
    res.writeHead(200, { "Content-Disposition": `attachment; filename="${encodeURIComponent(item.originalName)}"`, "Content-Type": "application/octet-stream" });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  send(res, 404, { error: "Маршрут не найден" });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname.startsWith("/api/")) {
    try { await handleApi(req, res, url); } catch (error) { console.error(error); send(res, 500, { error: "Внутренняя ошибка сервера" }); }
    return;
  }
  let relative = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
  const filePath = path.normalize(path.join(PUBLIC, relative));
  if (!filePath.startsWith(PUBLIC)) return send(res, 403, { error: "Forbidden" });
  fs.readFile(filePath, (error, data) => {
    if (error) return fs.readFile(path.join(PUBLIC, "index.html"), (fallbackError, fallback) => {
      if (fallbackError) return send(res, 404, "Not found", "text/plain");
      send(res, 200, fallback, "text/html");
    });
    const ext = path.extname(filePath);
    const type = { ".html": "text/html", ".css": "text/css", ".js": "application/javascript", ".json": "application/json", ".svg": "image/svg+xml" }[ext] || "application/octet-stream";
    send(res, 200, data, type);
  });
});

server.listen(PORT, "0.0.0.0", () => console.log(`Archive server running at http://0.0.0.0:${PORT}`));
