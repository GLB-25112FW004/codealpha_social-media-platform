const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const db = new Database("social.db");

db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    bio TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS likes (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, post_id)
  );
  CREATE TABLE IF NOT EXISTS follows (
    follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    following_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (follower_id, following_id),
    CHECK (follower_id != following_id)
  );
`);

app.use(express.json({ limit: "30kb" }));
app.use(express.urlencoded({ extended: false }));
app.use(session({
  secret: process.env.SESSION_SECRET || "change-this-secret-before-deployment",
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, "public")));

const publicUser = (user) => ({
  id: user.id, name: user.name, username: user.username, bio: user.bio || ""
});
function currentUser(req) {
  return req.session.userId
    ? db.prepare("SELECT id, name, username, email, bio FROM users WHERE id = ?").get(req.session.userId)
    : null;
}
function requireAuth(req, res, next) {
  if (!currentUser(req)) return res.status(401).json({ error: "Please log in to continue." });
  next();
}
function cleanText(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function postById(postId, viewerId) {
  return db.prepare(`
    SELECT p.id, p.content, p.created_at,
      u.id AS user_id, u.name, u.username, u.bio,
      (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
      (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count,
      EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked
    FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?
  `).get(viewerId || 0, postId);
}
function shapePost(row, viewerId) {
  const comments = db.prepare(`
    SELECT c.id, c.content, c.created_at, u.name, u.username
    FROM comments c JOIN users u ON u.id = c.user_id
    WHERE c.post_id = ? ORDER BY c.id ASC
  `).all(row.id);
  return {
    id: row.id, content: row.content, createdAt: row.created_at,
    author: { id: row.user_id, name: row.name, username: row.username, bio: row.bio || "" },
    likeCount: row.like_count, commentCount: row.comment_count,
    liked: Boolean(row.liked), comments
  };
}

app.get("/api/me", (req, res) => {
  const user = currentUser(req);
  res.json({ user: user ? publicUser(user) : null });
});

app.post("/api/auth/register", (req, res) => {
  const name = cleanText(req.body.name, 50);
  const username = cleanText(req.body.username, 20).toLowerCase().replace(/^@/, "");
  const email = cleanText(req.body.email, 120).toLowerCase();
  const password = typeof req.body.password === "string" ? req.body.password : "";
  if (!name || !/^[a-z0-9_]{3,20}$/.test(username) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
    return res.status(400).json({ error: "Enter a name, valid email, username (3–20 letters/numbers/_), and password (at least 8 characters)." });
  }
  try {
    const hash = bcrypt.hashSync(password, 12);
    const result = db.prepare("INSERT INTO users (name, username, email, password_hash) VALUES (?, ?, ?, ?)")
      .run(name, username, email, hash);
    req.session.userId = Number(result.lastInsertRowid);
    res.status(201).json({ user: publicUser(currentUser(req)) });
  } catch (err) {
    if (String(err.message).includes("UNIQUE")) return res.status(409).json({ error: "That email or username is already registered." });
    res.status(500).json({ error: "Could not create account." });
  }
});

app.post("/api/auth/login", (req, res) => {
  const identity = cleanText(req.body.identity, 120).toLowerCase();
  const password = typeof req.body.password === "string" ? req.body.password : "";
  const user = db.prepare("SELECT * FROM users WHERE email = ? OR username = ?").get(identity, identity);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Incorrect username/email or password." });
  }
  req.session.userId = user.id;
  res.json({ user: publicUser(user) });
});

app.post("/api/auth/logout", (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get("/api/posts", (req, res) => {
  const viewer = currentUser(req);
  const rows = db.prepare(`
    SELECT p.id, p.content, p.created_at,
      u.id AS user_id, u.name, u.username, u.bio,
      (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
      (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count,
      EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked
    FROM posts p JOIN users u ON u.id = p.user_id
    ORDER BY p.id DESC LIMIT 100
  `).all(viewer ? viewer.id : 0);
  res.json({ posts: rows.map(row => shapePost(row, viewer?.id)) });
});

app.post("/api/posts", requireAuth, (req, res) => {
  const content = cleanText(req.body.content, 1000);
  if (!content) return res.status(400).json({ error: "Write something before posting." });
  const result = db.prepare("INSERT INTO posts (user_id, content) VALUES (?, ?)").run(req.session.userId, content);
  res.status(201).json({ post: shapePost(postById(result.lastInsertRowid, req.session.userId), req.session.userId) });
});

app.post("/api/posts/:id/comments", requireAuth, (req, res) => {
  const postId = Number(req.params.id);
  const content = cleanText(req.body.content, 400);
  if (!Number.isInteger(postId) || !db.prepare("SELECT id FROM posts WHERE id = ?").get(postId)) {
    return res.status(404).json({ error: "Post not found." });
  }
  if (!content) return res.status(400).json({ error: "Comment cannot be empty." });
  const result = db.prepare("INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)")
    .run(postId, req.session.userId, content);
  const comment = db.prepare(`
    SELECT c.id, c.content, c.created_at, u.name, u.username
    FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?
  `).get(result.lastInsertRowid);
  res.status(201).json({ comment });
});

app.post("/api/posts/:id/like", requireAuth, (req, res) => {
  const postId = Number(req.params.id);
  if (!db.prepare("SELECT id FROM posts WHERE id = ?").get(postId)) return res.status(404).json({ error: "Post not found." });
  const existing = db.prepare("SELECT 1 FROM likes WHERE user_id = ? AND post_id = ?").get(req.session.userId, postId);
  if (existing) db.prepare("DELETE FROM likes WHERE user_id = ? AND post_id = ?").run(req.session.userId, postId);
  else db.prepare("INSERT INTO likes (user_id, post_id) VALUES (?, ?)").run(req.session.userId, postId);
  const count = db.prepare("SELECT COUNT(*) AS count FROM likes WHERE post_id = ?").get(postId).count;
  res.json({ liked: !existing, likeCount: count });
});

app.get("/api/users/:username", (req, res) => {
  const viewer = currentUser(req);
  const user = db.prepare("SELECT id, name, username, bio FROM users WHERE username = ?").get(req.params.username.toLowerCase());
  if (!user) return res.status(404).json({ error: "User not found." });
  const followers = db.prepare("SELECT COUNT(*) AS count FROM follows WHERE following_id = ?").get(user.id).count;
  const following = db.prepare("SELECT COUNT(*) AS count FROM follows WHERE follower_id = ?").get(user.id).count;
  const isFollowing = viewer ? Boolean(db.prepare("SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?").get(viewer.id, user.id)) : false;
  const posts = db.prepare(`
    SELECT p.id, p.content, p.created_at,
      u.id AS user_id, u.name, u.username, u.bio,
      (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
      (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count,
      EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked
    FROM posts p JOIN users u ON u.id = p.user_id
    WHERE p.user_id = ? ORDER BY p.id DESC
  `).all(viewer?.id || 0, user.id);
  res.json({
    profile: { ...publicUser(user), followers, following, isFollowing, isMe: viewer?.id === user.id },
    posts: posts.map(row => shapePost(row, viewer?.id))
  });
});

app.post("/api/users/:id/follow", requireAuth, (req, res) => {
  const targetId = Number(req.params.id);
  if (!Number.isInteger(targetId) || !db.prepare("SELECT id FROM users WHERE id = ?").get(targetId)) return res.status(404).json({ error: "User not found." });
  if (targetId === req.session.userId) return res.status(400).json({ error: "You cannot follow yourself." });
  const existing = db.prepare("SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?").get(req.session.userId, targetId);
  if (existing) db.prepare("DELETE FROM follows WHERE follower_id = ? AND following_id = ?").run(req.session.userId, targetId);
  else db.prepare("INSERT INTO follows (follower_id, following_id) VALUES (?, ?)").run(req.session.userId, targetId);
  const followers = db.prepare("SELECT COUNT(*) AS count FROM follows WHERE following_id = ?").get(targetId).count;
  res.json({ following: !existing, followers });
});

app.patch("/api/me", requireAuth, (req, res) => {
  const name = cleanText(req.body.name, 50);
  const bio = cleanText(req.body.bio, 160);
  if (!name) return res.status(400).json({ error: "Name cannot be empty." });
  db.prepare("UPDATE users SET name = ?, bio = ? WHERE id = ?").run(name, bio, req.session.userId);
  res.json({ user: publicUser(currentUser(req)) });
});

app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log(`Connect is running at http://localhost:${PORT}`));
