const XLSX = require("@e965/xlsx");

function exportProducts(products, base) {
  const book = XLSX.utils.book_new();
  const columns = [
    "No.",
    "Nama produk",
    "Link afiliasi",
    "Tag",
    "Caption",
    "Foto 1",
    "Foto 2",
    "Foto 3",
    "Foto 4",
    "Foto 5",
  ];
  // BIFF8 allows 65,536 rows per sheet including the header.
  for (let offset = 0; offset < products.length; offset += 65535) {
    const rows = products.slice(offset, offset + 65535).map((row, index) => {
      const photos = Array.from(
        { length: row.count },
        (_, i) => base + "/api/shopee/" + row.id + "/" + i,
      );
      return [
        offset + index + 1,
        row.title,
        row.affiliate,
        row.tag,
        row.caption,
        ...photos,
      ];
    });
    const sheet = XLSX.utils.aoa_to_sheet([columns, ...rows]);
    sheet["!cols"] = [7, 58, 36, 18, 72, 26, 26, 26, 26, 26].map((wch) => ({
      wch,
    }));
    rows.forEach((row, index) => {
      for (const col of [2, 5, 6, 7, 8, 9]) {
        if (!row[col]) continue;
        const cell = sheet[XLSX.utils.encode_cell({ r: index + 1, c: col })];
        cell.l = { Target: row[col] };
      }
    });
    XLSX.utils.book_append_sheet(
      book,
      sheet,
      "Produk " + (book.SheetNames.length + 1),
    );
  }
  return XLSX.write(book, { type: "buffer", bookType: "xls" });
}
module.exports = exportProducts;
