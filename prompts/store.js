const { DatabaseSync } = require("node:sqlite");
const { join } = require("node:path");

// Saved prompts are independent snapshots, even when the source is regenerated.
module.exports = function createPromptStore(directory) {
  const db = new DatabaseSync(join(directory, "prompts.sqlite"));
  db.exec(`
    CREATE TABLE IF NOT EXISTS prompts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      updated INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS prompts_updated ON prompts(updated DESC, id DESC);
  `);
  if (!db.prepare("PRAGMA table_info(prompts)").all().some(column => column.name === "pose"))
    db.exec("ALTER TABLE prompts ADD COLUMN pose TEXT");
  const list = db.prepare(
    "SELECT * FROM prompts ORDER BY updated DESC, id DESC",
  );
  const insert = db.prepare(
    "INSERT INTO prompts (title, body, updated, pose) VALUES (?, ?, ?, ?) RETURNING *",
  );
  const update = db.prepare(
    "UPDATE prompts SET title=?, body=?, updated=? WHERE id=? RETURNING *",
  );
  const remove = db.prepare("DELETE FROM prompts WHERE id=?");
  return {
    list: () => list.all(),
    create: ({ title, body, pose = null }) => insert.get(title, body, Date.now(), pose),
    findPose: id => db.prepare("SELECT * FROM prompts WHERE id=? AND pose IS NOT NULL").get(id),
    edit: (id, { title, body }) => update.get(title, body, Date.now(), id),
    remove: (id) => remove.run(id).changes > 0,
  };
};
