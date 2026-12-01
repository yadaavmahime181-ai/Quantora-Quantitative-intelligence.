/**
 * Make an uploaded file safe to parse, whatever shape it arrives in:
 *  - ZIP archives (a .zip, or a ZIP that was renamed to .csv, which is how
 *    the popular "Sample - Superstore.csv" download often arrives) are
 *    unpacked and the largest CSV / Excel / JSON file inside is used.
 *  - A real .xlsx is itself a ZIP; it is recognised and left alone.
 *  - CSV text that is not valid UTF-8 (Excel's Windows-1252 export) is
 *    re-encoded to UTF-8, and a UTF-8 byte-order mark is removed.
 */
import fs from "fs";
import path from "path";
import zlib from "zlib";

const TABULAR = [".csv", ".xlsx", ".xls", ".json", ".tsv", ".txt"];
const isZip = (buf) => buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;

/** Minimal ZIP reader (central directory + stored/deflate), enough for data files. */
export function listZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("The ZIP file is damaged (no directory found).");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("The ZIP file is damaged.");
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    entries.push({ name, method, compSize, size, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

export function readZipEntry(buf, entry) {
  const lp = entry.localOffset;
  if (buf.readUInt32LE(lp) !== 0x04034b50) throw new Error("The ZIP file is damaged.");
  const start = lp + 30 + buf.readUInt16LE(lp + 26) + buf.readUInt16LE(lp + 28);
  const data = buf.subarray(start, start + entry.compSize);
  if (entry.method === 0) return Buffer.from(data);
  if (entry.method === 8) return zlib.inflateRawSync(data);
  throw new Error(`Unsupported compression inside the ZIP (method ${entry.method}).`);
}

/** Decode CSV bytes to a UTF-8 string, falling back to Windows-1252. */
export function decodeText(buf) {
  let b = buf;
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) b = b.subarray(3);
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(b), encoding: "utf-8" };
  } catch {
    return { text: new TextDecoder("windows-1252").decode(b), encoding: "windows-1252" };
  }
}

/**
 * @param {string} filePath  stored upload path
 * @param {string} originalName  name the user uploaded
 * @returns {{ path: string, ext: string, name: string, notes: string[] }}
 *   path/ext/name of the file to parse (may be a new file next to the upload).
 */
export function normalizeUpload(filePath, originalName) {
  const notes = [];
  let ext = path.extname(originalName || filePath).toLowerCase();
  let name = originalName || path.basename(filePath);
  let buf = fs.readFileSync(filePath);

  if (isZip(buf)) {
    const entries = listZip(buf);
    const isXlsx = entries.some((e) => e.name === "[Content_Types].xml");
    if (isXlsx) {
      if (ext !== ".xlsx") { notes.push("File is an Excel workbook; read as .xlsx."); ext = ".xlsx"; }
    } else {
      const candidates = entries
        .filter((e) => !e.name.endsWith("/") && !e.name.startsWith("__MACOSX") && !path.basename(e.name).startsWith("."))
        .filter((e) => TABULAR.includes(path.extname(e.name).toLowerCase()))
        .sort((a, b) => b.size - a.size);
      if (!candidates.length) {
        throw Object.assign(new Error("The ZIP file has no CSV, Excel or JSON file inside."), { status: 422 });
      }
      const entry = candidates[0];
      buf = readZipEntry(buf, entry);
      name = path.basename(entry.name);
      ext = path.extname(name).toLowerCase();
      notes.push(`Unzipped "${name}" from the uploaded archive.`);
    }
  }

  if (ext === ".tsv" || ext === ".txt") ext = ".csv";
  if (ext === ".csv") {
    const { text, encoding } = decodeText(buf);
    if (encoding !== "utf-8") notes.push(`Text was ${encoding}; converted to UTF-8.`);
    buf = Buffer.from(text, "utf8");
  }

  if (!notes.length && path.extname(filePath).toLowerCase() === ext) {
    return { path: filePath, ext, name, notes };
  }
  const out = filePath.replace(/\.[^./]+$/, "") + `.normalized${ext}`;
  fs.writeFileSync(out, buf);
  return { path: out, ext, name: name.replace(/\.(tsv|txt)$/i, ".csv"), notes };
}
