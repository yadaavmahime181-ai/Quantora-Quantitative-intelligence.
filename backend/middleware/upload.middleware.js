import fs from "fs";
import path from "path";
import crypto from "crypto";
import multer from "multer";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "uploads";
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const MAX_MB = Number(process.env.MAX_FILE_SIZE_MB || 25);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  // Random name: never trust the client filename on disk
  filename: (_req, file, cb) =>
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${path.extname(file.originalname).toLowerCase()}`),
});

export const DATA_EXTS = [".csv", ".xlsx", ".xls", ".json", ".zip", ".tsv", ".txt"];
const ALLOWED_EXTS = [...DATA_EXTS, ".pdf", ".docx"];

const fileFilter = (_req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (ALLOWED_EXTS.includes(ext)) return cb(null, true);
  const err = new Error(`Unsupported file type '${ext || "unknown"}'. Upload CSV, Excel (.xlsx/.xls), JSON or ZIP data files.`);
  err.status = 415;
  cb(err, false);
};

const upload = multer({ storage, fileFilter, limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 } });

export default upload;
