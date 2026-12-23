const linkPattern =
  /^https:\/\/(?:[a-z0-9-]+\.)*(?:shopee\.(?:co\.id|com\.my|sg|com)|shope\.ee)\//i;

function validAffiliate(link, tag) {
  return (
    typeof link === "string" &&
    link.length <= 2048 &&
    (!link || (linkPattern.test(link) && URL.canParse(link))) &&
    typeof tag === "string" &&
    /^[A-Za-z0-9]{0,50}$/.test(tag)
  );
}

function createArchive(db) {
  const columns = db
    .prepare("PRAGMA table_info(imports)")
    .all()
    .map((c) => c.name);
  for (const name of ["affiliate", "tag", "caption"]) {
    if (!columns.includes(name))
      db.exec(
        "ALTER TABLE imports ADD COLUMN " + name + " TEXT NOT NULL DEFAULT ''",
      );
  }
  if (!columns.includes("revision"))
    db.exec(
      "ALTER TABLE imports ADD COLUMN revision INTEGER NOT NULL DEFAULT 0",
    );
  const fields = "id,title,count,affiliate,tag,caption,revision";
  const list = db.prepare(
    "SELECT " + fields + " FROM imports ORDER BY seq DESC",
  );
  const get = db.prepare("SELECT " + fields + " FROM imports WHERE id=?");
  const edit = db.prepare(
    "UPDATE imports SET affiliate=?,tag=?,caption=?,revision=revision+1 WHERE id=? AND revision=? RETURNING " +
      fields,
  );
  const remove = db.prepare(
    "DELETE FROM imports WHERE id IN (SELECT value FROM json_each(?))",
  );
  return {
    all: () => list.all(),
    find: (id) => get.get(id),
    save: (id, row) =>
      edit.get(row.affiliate, row.tag, row.caption, id, row.revision),
    remove: (ids) => remove.run(JSON.stringify(ids)).changes,
  };
}
module.exports = { createArchive, validAffiliate };
