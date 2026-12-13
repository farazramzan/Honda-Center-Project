import express from 'express'
import multer from 'multer'
import * as XLSX from 'xlsx'
import db from '../config/db.js'

// const pool = db.promise()

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = /\.(xlsx|xls|csv)$/i.test(file.originalname);
    cb(ok ? null : new Error("Only .xlsx, .xls or .csv files are allowed"), ok);
  },
}).single("file");

const CHUNK = 500;

// "Name", " name " and "NAME" all become "name"
const normalize = (row) =>
  Object.fromEntries(
    Object.entries(row).map(([k, v]) => [k.trim().toLowerCase(), String(v).trim()]),
  );

const parseRows = (buffer) => {
  // raw: true keeps CSV values as text, so leading zeros survive
  const book = XLSX.read(buffer, { type: "buffer", raw: true });
  const sheet = book.Sheets[book.SheetNames[0]];
  // blankrows: true keeps the row numbers in error messages correct
  const json = XLSX.utils.sheet_to_json(sheet, { defval: "", raw: false, blankrows: true });

  const rows = [];
  const errors = [];
  const seen = new Set();

  json.map(normalize).forEach((r, i) => {
    const line = i + 2; // row 1 is the header
    if (Object.values(r).every((v) => v === "")) return;

    const { key = "", name = "", description = "" } = r;
    const priceText = (r.price || "").replace(/rs\.?|,|\s/gi, "");
    const price = Number(priceText);

    if (!key) errors.push(`Row ${line}: Key is missing`);
    else if (seen.has(key.toLowerCase())) errors.push(`Row ${line}: duplicate Key "${key}"`);
    if (!name) errors.push(`Row ${line}: Name is missing`);
    if (!priceText || !Number.isFinite(price) || price < 0) {
      errors.push(`Row ${line}: invalid Price`);
    }

    seen.add(key.toLowerCase());
    rows.push([key, name, price, description]);
  });

  return { rows, errors };
};

router.post("/import", (req, res) => {
  upload(req, res, async (uploadError) => {
    if (uploadError) return res.status(400).json({ message: uploadError.message });
    if (!req.file) return res.status(400).json({ message: "No file selected" });

    let conn;
    try {
      const { rows, errors } = parseRows(req.file.buffer);

      if (errors.length) {
        return res.status(400).json({
          message: "Nothing was imported. Fix these rows and try again.",
          errors: errors.slice(0, 20),
        });
      }
      if (!rows.length) return res.status(400).json({ message: "The sheet is empty" });

      conn = await pool.getConnection();
      await conn.beginTransaction();

      for (let i = 0; i < rows.length; i += CHUNK) {
        await conn.query(
          `INSERT INTO products
             (Product_Key, Product_Name, Product_Price, Product_Description)
           VALUES ?
           ON DUPLICATE KEY UPDATE
             Product_Name = VALUES(Product_Name),
             Product_Price = VALUES(Product_Price),
             Product_Description = IF(VALUES(Product_Description) = '',
               Product_Description, VALUES(Product_Description))`,
          [rows.slice(i, i + CHUNK)],
        );
      }

      await conn.commit();
      res.json({ message: `${rows.length} products imported` });
    } catch (err) {
      if (conn) await conn.rollback();
      console.error(err);
      res.status(500).json({ message: "Import failed. Nothing was saved." });
    } finally {
      if (conn) conn.release();
    }
  });
});

export default router
