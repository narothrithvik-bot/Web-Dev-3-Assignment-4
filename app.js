const $ = id => document.getElementById(id);
let token = localStorage.getItem("sc_token");
let currentUser = null;
let socket = null;
let editingNoteId = null;
let authMode = "login";
let toastTimer;

function showToast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}
function setAuthMessage(message, error = true) {
  $("authMessage").textContent = message;
  $("authMessage").style.color = error ? "#d44b64" : "#159c73";
}
function setAuthMode(mode) {
  authMode = mode;
  $("loginTab").classList.toggle("active", mode === "login");
  $("signupTab").classList.toggle("active", mode === "signup");
  document.querySelectorAll(".signup-only").forEach(el => el.classList.toggle("hidden", mode !== "signup"));
  $("authTitle").textContent = mode === "login" ? "Sign in" : "Create your account";
  $("authSubtitle").textContent = mode === "login" ? "Enter your details to access your account." : "A few details and your secure workspace is ready.";
  $("submitText").textContent = mode === "login" ? "Sign in securely" : "Create account";
  $("password").autocomplete = mode === "login" ? "current-password" : "new-password";
  setAuthMessage("");
}
$("loginTab").onclick = () => setAuthMode("login");
$("signupTab").onclick = () => setAuthMode("signup");

async function api(url, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(url, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && token) logout(false);
    throw new Error(data.message || "Something went wrong");
  }
  return data;
}

$("authForm").addEventListener("submit", async e => {
  e.preventDefault();
  setAuthMessage("");
  const payload = { email: $("email").value.trim(), password: $("password").value };
  if (authMode === "signup") payload.username = $("username").value.trim();
  try {
    const result = await api(`/api/auth/${authMode === "login" ? "login" : "signup"}`, {
      method: "POST", body: JSON.stringify(payload)
    });
    token = result.token;
    currentUser = result.user;
    localStorage.setItem("sc_token", token);
    await showApp();
    showToast(authMode === "login" ? "Welcome back!" : "Account created successfully");
  } catch (error) { setAuthMessage(error.message); }
});

async function showApp() {
  const result = await api("/api/auth/me");
  currentUser = result.user;
  $("authView").classList.add("hidden");
  $("appView").classList.remove("hidden");
  $("topName").textContent = currentUser.username;
  $("topRole").textContent = currentUser.role === "admin" ? "Administrator" : "Member";
  $("topAvatar").textContent = currentUser.username[0].toUpperCase();
  $("welcomeName").textContent = currentUser.username;
  $("roleValue").textContent = currentUser.role === "admin" ? "Admin" : "Member";
  $("todayDate").textContent = new Date().toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  document.querySelectorAll(".admin-only").forEach(el => el.classList.toggle("hidden", currentUser.role !== "admin"));
  connectSocket();
  await loadNotes();
  navigate("overview");
}

function logout(showMessage = true) {
  if (socket) socket.disconnect();
  socket = null;
  token = null;
  currentUser = null;
  localStorage.removeItem("sc_token");
  $("appView").classList.add("hidden");
  $("authView").classList.remove("hidden");
  $("authForm").reset();
  setAuthMode("login");
  if (showMessage) showToast("You have signed out");
}
$("logoutBtn").onclick = () => logout();

function navigate(page) {
  if (page === "admin" && currentUser?.role !== "admin") return showToast("Admin access required");
  document.querySelectorAll(".page").forEach(el => el.classList.add("hidden"));
  $(`${page}Page`).classList.remove("hidden");
  document.querySelectorAll(".nav-link").forEach(el => el.classList.toggle("active", el.dataset.page === page));
  $("pageLabel").textContent = ({ overview: "Overview", notes: "My notes", chat: "Live chat", admin: "Admin panel" })[page];
  if (page === "chat" && socket) socket.connect();
  if (page === "admin") loadUsers();
}
document.querySelectorAll(".nav-link").forEach(btn => btn.addEventListener("click", () => navigate(btn.dataset.page)));
document.querySelectorAll("[data-go]").forEach(btn => btn.addEventListener("click", () => navigate(btn.dataset.go)));

async function loadNotes() {
  try {
    const { notes } = await api("/api/notes");
    $("noteCount").textContent = notes.length;
    $("notesGrid").innerHTML = "";
    $("emptyNotes").classList.toggle("hidden", notes.length > 0);
    notes.forEach(note => {
      const article = document.createElement("article");
      article.className = "note-card";
      const title = document.createElement("h3"); title.textContent = note.title;
      const content = document.createElement("p"); content.textContent = note.content;
      const meta = document.createElement("div"); meta.className = "note-meta";
      meta.textContent = `Updated ${new Date(note.updatedAt).toLocaleDateString()}`;
      const actions = document.createElement("div"); actions.className = "note-actions";
      const edit = document.createElement("button"); edit.textContent = "Edit"; edit.onclick = () => openEditor(note);
      const del = document.createElement("button"); del.textContent = "Delete"; del.className = "delete";
      del.onclick = () => deleteNote(note.id);
      actions.append(edit, del); article.append(title, content, meta, actions); $("notesGrid").append(article);
    });
  } catch (error) { showToast(error.message); }
}
function openEditor(note = null) {
  editingNoteId = note?.id || null;
  $("editorTitle").textContent = note ? "Edit note" : "Create a note";
  $("noteTitle").value = note?.title || "";
  $("noteContent").value = note?.content || "";
  $("noteMessage").textContent = "";
  $("noteEditor").classList.remove("hidden");
  $("noteTitle").focus();
}
function closeEditor() { $("noteEditor").classList.add("hidden"); editingNoteId = null; }
$("newNoteBtn").onclick = () => openEditor();
$("emptyNewNote").onclick = () => openEditor();
$("closeEditor").onclick = closeEditor;
$("saveNoteBtn").onclick = async () => {
  const title = $("noteTitle").value.trim(), content = $("noteContent").value.trim();
  if (!title || !content) { $("noteMessage").textContent = "Please enter both a title and content."; return; }
  try {
    await api(editingNoteId ? `/api/notes/${editingNoteId}` : "/api/notes", {
      method: editingNoteId ? "PUT" : "POST", body: JSON.stringify({ title, content })
    });
    closeEditor(); await loadNotes(); showToast(editingNoteId ? "Note updated" : "Note saved");
  } catch (error) { $("noteMessage").textContent = error.message; }
};
async function deleteNote(id) {
  if (!confirm("Delete this note permanently?")) return;
  try { await api(`/api/notes/${id}`, { method: "DELETE" }); await loadNotes(); showToast("Note deleted"); }
  catch (error) { showToast(error.message); }
}

function connectSocket() {
  if (socket) socket.disconnect();
  socket = io({ auth: { token } });
  socket.on("connect", () => { $("typingLine").textContent = ""; });
  socket.on("connect_error", err => showToast(err.message || "Chat connection failed"));
  socket.on("presence:update", users => {
    $("onlineCount").textContent = users.length;
    $("onlineBadge").textContent = users.length;
    $("onlineList").innerHTML = "";
    if (!users.length) $("onlineList").textContent = "No one online";
    users.forEach(user => {
      const row = document.createElement("div"); row.className = "online-user";
      const avatar = document.createElement("span"); avatar.className = "online-avatar"; avatar.textContent = user.username[0].toUpperCase();
      const name = document.createElement("span"); name.textContent = user.username;
      const dot = document.createElement("i"); row.append(avatar, name, dot); $("onlineList").append(row);
    });
  });
  socket.on("chat:system", msg => appendSystem(msg.text));
  socket.on("chat:message", appendMessage);
  socket.on("chat:typing", data => {
    $("typingLine").textContent = `${data.username} is typing…`;
    setTimeout(() => { if ($("typingLine").textContent === `${data.username} is typing…`) $("typingLine").textContent = ""; }, 1600);
  });
}
function appendSystem(text) {
  const el = document.createElement("div"); el.className = "system-message"; el.textContent = text;
  $("messages").append(el); $("messages").scrollTop = $("messages").scrollHeight;
}
function appendMessage(msg) {
  const empty = $("messages").querySelector(".chat-placeholder"); if (empty) empty.remove();
  const wrap = document.createElement("div"); wrap.className = `message ${msg.userId === currentUser.id ? "mine" : ""}`;
  const name = document.createElement("div"); name.className = "message-name"; name.textContent = msg.username;
  const bubble = document.createElement("div"); bubble.className = "bubble"; bubble.textContent = msg.text;
  const time = document.createElement("div"); time.className = "message-time"; time.textContent = new Date(msg.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  wrap.append(name, bubble, time); $("messages").append(wrap); $("messages").scrollTop = $("messages").scrollHeight;
}
$("chatForm").addEventListener("submit", e => {
  e.preventDefault();
  const text = $("chatInput").value.trim();
  if (!text || !socket?.connected) return;
  socket.emit("chat:message", { text }); $("chatInput").value = "";
});
let typingTimeout;
$("chatInput").addEventListener("input", () => {
  if (!socket?.connected) return;
  socket.emit("chat:typing");
  clearTimeout(typingTimeout);
  typingTimeout = setTimeout(() => {}, 700);
});

async function loadUsers() {
  try {
    const { users } = await api("/api/admin/users");
    $("memberCount").textContent = `${users.length} members`;
    $("usersTable").innerHTML = "";
    users.forEach(user => {
      const tr = document.createElement("tr");
      const name = document.createElement("td"); name.textContent = user.username;
      const email = document.createElement("td"); email.textContent = user.email;
      const role = document.createElement("td"); const tag = document.createElement("span"); tag.className = "role-tag"; tag.textContent = user.role.toUpperCase(); role.append(tag);
      tr.append(name, email, role); $("usersTable").append(tr);
    });
  } catch (error) { showToast(error.message); }
}

(async function init() {
  if (token) {
    try { await showApp(); }
    catch { logout(false); }
  }
})();
