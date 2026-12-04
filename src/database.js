const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");

const dataDir = path.join(__dirname, "..", "data");
const dbFile = path.join(dataDir, "db.json");

async function ensureDatabase() {
  await fs.mkdir(dataDir, { recursive: true });
  try {
    await fs.access(dbFile);
  } catch {
    await fs.writeFile(dbFile, JSON.stringify({ users: [], notes: [] }, null, 2));
  }
}

async function readAll() {
  await ensureDatabase();
  const raw = await fs.readFile(dbFile, "utf8");
  try {
    const parsed = JSON.parse(raw);
    return { users: Array.isArray(parsed.users) ? parsed.users : [], notes: Array.isArray(parsed.notes) ? parsed.notes : [] };
  } catch {
    return { users: [], notes: [] };
  }
}

async function writeAll(data) {
  await ensureDatabase();
  const temp = `${dbFile}.tmp`;
  await fs.writeFile(temp, JSON.stringify(data, null, 2));
  await fs.rename(temp, dbFile);
}

module.exports = {
  id: () => crypto.randomUUID(),
  async read(collection) {
    const data = await readAll();
    return data[collection] || [];
  },
  async write(collection, value) {
    const data = await readAll();
    data[collection] = value;
    await writeAll(data);
  }
};
