require("dotenv").config();

const http = require("http");
const path = require("path");
const express = require("express");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const { Server } = require("socket.io");
const { EventEmitter } = require("events");
const db = require("./src/database");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const events = new EventEmitter();

const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error("Missing JWT_SECRET. Copy .env.example to .env and set a secret.");
  process.exit(1);
}

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

function createToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, username: user.username, role: user.role },
    JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "1d" }
  );
}

function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: "No token provided" });

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}

function allowRoles(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ message: "Access denied: insufficient permissions" });
    }
    next();
  };
}

function publicUser(user) {
  return { id: user.id, username: user.username, email: user.email, role: user.role };
}

events.on("user:registered", ({ username, email }) => {
  console.log(`[EVENT] New user registered: ${username} (${email})`);
});
events.on("note:created", ({ username, title }) => {
  console.log(`[EVENT] ${username} created note: "${title}"`);
});
events.on("chat:message", ({ username, room }) => {
  console.log(`[EVENT] ${username} sent a message in ${room}`);
});

// Authentication
app.post("/api/auth/signup", async (req, res) => {
  try {
    const { username, email, password } = req.body;
    if (!username || !email || !password) {
      return res.status(400).json({ message: "Username, email and password are required" });
    }
    if (String(username).trim().length < 2) {
      return res.status(400).json({ message: "Username must contain at least 2 characters" });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ message: "Password must be at least 8 characters" });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const users = await db.read("users");
    if (users.some(u => u.email === normalizedEmail)) {
      return res.status(409).json({ message: "Email is already registered" });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = {
      id: db.id(),
      username: String(username).trim(),
      email: normalizedEmail,
      passwordHash,
      role: "user",
      createdAt: new Date().toISOString()
    };
    users.push(user);
    await db.write("users", users);
    events.emit("user:registered", { username: user.username, email: user.email });

    const token = createToken(user);
    res.status(201).json({ message: "User registered successfully", token, user: publicUser(user) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Unable to register user" });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ message: "Email and password are required" });

    const users = await db.read("users");
    const user = users.find(u => u.email === String(email).trim().toLowerCase());
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ message: "Invalid email or password" });
    }

    const token = createToken(user);
    res.json({ message: "Login successful", token, user: publicUser(user) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Unable to log in" });
  }
});

app.get("/api/auth/me", auth, async (req, res) => {
  const users = await db.read("users");
  const user = users.find(u => u.id === req.user.id);
  if (!user) return res.status(404).json({ message: "User not found" });
  res.json({ user: publicUser(user) });
});

// Protected sample resource
app.get("/api/protected", auth, (req, res) => {
  res.json({ message: `Welcome ${req.user.username}. You accessed a protected route.`, user: req.user });
});

// Notes CRUD: users can only access their own notes; admins can access all notes.
app.get("/api/notes", auth, async (req, res) => {
  const notes = await db.read("notes");
  const visible = req.user.role === "admin" ? notes : notes.filter(n => n.ownerId === req.user.id);
  res.json({ notes: visible });
});

app.post("/api/notes", auth, async (req, res) => {
  const { title, content } = req.body;
  if (!title || !content) return res.status(400).json({ message: "Title and content are required" });
  const notes = await db.read("notes");
  const note = {
    id: db.id(),
    title: String(title).trim(),
    content: String(content).trim(),
    ownerId: req.user.id,
    ownerName: req.user.username,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  notes.unshift(note);
  await db.write("notes", notes);
  events.emit("note:created", { username: req.user.username, title: note.title });
  res.status(201).json({ message: "Note created successfully", note });
});

app.put("/api/notes/:id", auth, async (req, res) => {
  const notes = await db.read("notes");
  const note = notes.find(n => n.id === req.params.id);
  if (!note) return res.status(404).json({ message: "Note not found" });
  if (note.ownerId !== req.user.id && req.user.role !== "admin") {
    return res.status(403).json({ message: "You can only edit your own notes" });
  }
  const { title, content } = req.body;
  if (!title || !content) return res.status(400).json({ message: "Title and content are required" });
  note.title = String(title).trim();
  note.content = String(content).trim();
  note.updatedAt = new Date().toISOString();
  await db.write("notes", notes);
  res.json({ message: "Note updated successfully", note });
});

app.delete("/api/notes/:id", auth, async (req, res) => {
  const notes = await db.read("notes");
  const index = notes.findIndex(n => n.id === req.params.id);
  if (index === -1) return res.status(404).json({ message: "Note not found" });
  if (notes[index].ownerId !== req.user.id && req.user.role !== "admin") {
    return res.status(403).json({ message: "You can only delete your own notes" });
  }
  notes.splice(index, 1);
  await db.write("notes", notes);
  res.json({ message: "Note deleted successfully" });
});

// RBAC-protected admin endpoint
app.get("/api/admin/users", auth, allowRoles("admin"), async (req, res) => {
  const users = await db.read("users");
  res.json({ users: users.map(publicUser) });
});

// Socket.IO JWT authentication
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error("Authentication required"));
  try {
    socket.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    next(new Error("Invalid or expired token"));
  }
});

const onlineUsers = new Map();
io.on("connection", socket => {
  const user = socket.user;
  onlineUsers.set(socket.id, { id: user.id, username: user.username });
  socket.join("general");
  io.emit("presence:update", Array.from(onlineUsers.values()));
  console.log(`[SOCKET] ${user.username} connected`);

  socket.emit("chat:system", { text: `Welcome to the General room, ${user.username}.`, at: new Date().toISOString() });

  socket.on("chat:message", payload => {
    const text = typeof payload?.text === "string" ? payload.text.trim() : "";
    const room = "general";
    if (!text || text.length > 1000) return;
    const message = {
      id: db.id(),
      username: user.username,
      userId: user.id,
      text,
      room,
      at: new Date().toISOString()
    };
    io.to(room).emit("chat:message", message);
    events.emit("chat:message", { username: user.username, room });
  });

  socket.on("chat:typing", () => {
    socket.to("general").emit("chat:typing", { username: user.username });
  });

  socket.on("disconnect", () => {
    onlineUsers.delete(socket.id);
    io.emit("presence:update", Array.from(onlineUsers.values()));
    console.log(`[SOCKET] ${user.username} disconnected`);
  });
});

async function seedAdmin() {
  const email = String(process.env.ADMIN_EMAIL || "admin@secureconnect.local").toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "Admin@12345";
  const users = await db.read("users");
  if (!users.some(u => u.email === email)) {
    users.push({
      id: db.id(),
      username: "Administrator",
      email,
      passwordHash: await bcrypt.hash(password, 12),
      role: "admin",
      createdAt: new Date().toISOString()
    });
    await db.write("users", users);
    console.log(`[SETUP] Admin account created: ${email}`);
  }
}

seedAdmin().then(() => {
  server.listen(PORT, () => console.log(`Secure Connect running at http://localhost:${PORT}`));
}).catch(error => {
  console.error("Startup failed:", error);
  process.exit(1);
});
