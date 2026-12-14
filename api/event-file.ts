import type { VercelRequest, VercelResponse } from "@vercel/node";
import sharp from "sharp";

// Returns ONE attached file of a schedule event (inspection / scheduled work) or of a work order to the Firebase
// work-order app, so it can put the actual file into the printout / PDF. Images come back as an upright, resized JPEG;
// PDFs come back unchanged (up to the 4.5 MB response limit). The browser can't download Storage files itself
// (the bucket has no CORS rules), so this endpoint fetches them server-side.
//
// Safe by construction (same design as /api/wo-photo): the caller sends only {eventId or woId, index} plus their
// Firebase ID token. The document is read from Firestore REST *with the caller's own token* (security rules decide
// whether they may read it), and the file URL comes from that document — never from the request — and must point
// at this project's Storage bucket under scheduleEvents/ (or workOrders/).

const FIREBASE_PROJECT_ID = "omni-management-81ded";
const storagePrefix = (folder: string) => `https://firebasestorage.googleapis.com/v0/b/${FIREBASE_PROJECT_ID}.firebasestorage.app/o/${folder}%2F`;
const ALLOWED_ORIGINS = [
  "https://omni-management-81ded.web.app",
  "https://omni-management-81ded.firebaseapp.com",
];
const MAX_SOURCE_BYTES = 30 * 1024 * 1024;
const MAX_PDF_BYTES = 4.2 * 1024 * 1024; // Vercel functions can return at most ~4.5 MB per response
// Bigger PDFs are sent in pieces: the app asks for `offset` 0, 3.5 MB, 7 MB… and joins them (each piece stays under the limit)
const CHUNK_BYTES = 3.5 * 1024 * 1024;
const MAX_PDF_TOTAL = 25 * 1024 * 1024;

// 120 files per 10 minutes per user (in-memory, per warm instance)
const rateLimitMap = new Map<string, number[]>();
const RATE_LIMIT_WINDOW = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 120;

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (rateLimitMap.get(key) || []).filter((t) => now - t < RATE_LIMIT_WINDOW);
  rateLimitMap.set(key, recent);
  if (recent.length >= RATE_LIMIT_MAX) return true;
  recent.push(now);
  return false;
}

type FsStr = { stringValue?: string };
type FsAtt = { mapValue?: { fields?: { url?: FsStr; name?: FsStr } } };
type FsList = { arrayValue?: { values?: FsAtt[] } };
// A repeating event is one record: `attachments` = files for every date, `occurrenceAttachments.d<YYYYMMDD>` = files for that date only
type FsDoc = { fields?: { attachments?: FsList; repeat?: FsStr; occurrenceAttachments?: { mapValue?: { fields?: Record<string, FsList> } } } };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const origin = (req.headers.origin as string) || "";
  if (ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Expose-Headers", "X-File-Size");
  }
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!ALLOWED_ORIGINS.includes(origin)) return res.status(403).json({ error: "Forbidden" });

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { idToken, eventId, woId, index, offset, date } = body as Record<string, unknown>;

  if (typeof idToken !== "string" || idToken.length > 4000) return res.status(401).json({ error: "Not signed in" });
  const folder = woId !== undefined ? "workOrders" : "scheduleEvents";
  const docId = woId !== undefined ? woId : eventId;
  if (typeof docId !== "string" || !/^[A-Za-z0-9]{10,40}$/.test(docId)) return res.status(400).json({ error: "Invalid record" });
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index > 49) return res.status(400).json({ error: "Invalid file index" });
  if (date !== undefined && (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date))) return res.status(400).json({ error: "Invalid date" });
  if (offset !== undefined && (typeof offset !== "number" || !Number.isInteger(offset) || offset < 0 || offset > MAX_PDF_TOTAL)) {
    return res.status(400).json({ error: "Invalid offset" });
  }

  let uid: string | undefined;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString("utf8"));
    uid = payload.user_id || payload.sub;
  } catch {
    return res.status(401).json({ error: "Not signed in" });
  }
  if (!uid || !/^[A-Za-z0-9]{10,128}$/.test(uid)) return res.status(401).json({ error: "Not signed in" });
  if (isRateLimited(uid)) return res.status(429).json({ error: "Too many requests. Please try again shortly." });

  try {
    const docRes = await fetch(
      `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/${folder}/${docId}`,
      { headers: { Authorization: `Bearer ${idToken}` } },
    );
    if (docRes.status === 404) return res.status(404).json({ error: "Record not found" });
    if (!docRes.ok) return res.status(403).json({ error: "Not allowed to view this record" });

    const doc = (await docRes.json()) as FsDoc;
    // The file list the app showed: series-wide files first, then (for a repeating event) the files of that one date
    const series = doc.fields?.attachments?.arrayValue?.values || [];
    const only = date && doc.fields?.repeat?.stringValue
      ? doc.fields?.occurrenceAttachments?.mapValue?.fields?.["d" + date.replace(/-/g, "")]?.arrayValue?.values || []
      : [];
    const f = [...series, ...only][index]?.mapValue?.fields;
    const url = f?.url?.stringValue;
    const name = f?.name?.stringValue || "";
    if (!url) return res.status(404).json({ error: "File not found" });
    if (!url.startsWith(storagePrefix(folder))) return res.status(400).json({ error: "Unsupported file location" });

    const isImage = /\.(png|jpe?g|gif|webp)$/i.test(name);
    const isPdf = /\.pdf$/i.test(name);
    if (!isImage && !isPdf) return res.status(415).json({ error: "Only images and PDFs can be included" });

    // PDF in pieces (new app versions send `offset`): read just this slice from Storage and tell the app the full size
    if (isPdf && typeof offset === "number") {
      const rangeRes = await fetch(url, {
        headers: { Range: `bytes=${offset}-${offset + CHUNK_BYTES - 1}` },
        signal: AbortSignal.timeout(25000),
      });
      if (rangeRes.status === 416) return res.status(400).json({ error: "Invalid offset" });
      if (!rangeRes.ok) throw new Error(`Storage fetch failed (${rangeRes.status})`);
      const got = Buffer.from(await rangeRes.arrayBuffer());
      let total: number;
      let chunk: Buffer;
      if (rangeRes.status === 206) {
        const m = /\/(\d+)\s*$/.exec(rangeRes.headers.get("content-range") || "");
        if (!m) throw new Error("Storage did not report the file size");
        total = Number(m[1]);
        chunk = got;
      } else {
        // Storage ignored the Range header and sent the whole file — cut the slice ourselves
        total = got.length;
        chunk = got.subarray(offset, offset + CHUNK_BYTES);
      }
      if (total > MAX_PDF_TOTAL) return res.status(413).json({ error: "PDF is over 25 MB — too large to include" });
      if (offset >= total || chunk.length === 0) return res.status(400).json({ error: "Invalid offset" });
      if (offset === 0 && chunk.subarray(0, 5).toString("latin1") !== "%PDF-") return res.status(415).json({ error: "Not a valid PDF" });
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("X-File-Size", String(total));
      return res.status(200).send(chunk);
    }

    const fileRes = await fetch(url, { signal: AbortSignal.timeout(25000) });
    if (!fileRes.ok) throw new Error(`Storage fetch failed (${fileRes.status})`);
    if (Number(fileRes.headers.get("content-length") || 0) > MAX_SOURCE_BYTES) return res.status(413).json({ error: "File too large" });
    const source = Buffer.from(await fileRes.arrayBuffer());
    if (source.length > MAX_SOURCE_BYTES) return res.status(413).json({ error: "File too large" });

    res.setHeader("Cache-Control", "private, no-store");
    if (isPdf) {
      if (source.length > MAX_PDF_BYTES) return res.status(413).json({ error: "PDF is over 4 MB — too large to include" });
      if (source.subarray(0, 5).toString("latin1") !== "%PDF-") return res.status(415).json({ error: "Not a valid PDF" });
      res.setHeader("Content-Type", "application/pdf");
      return res.status(200).send(source);
    }

    const out = await sharp(source)
      .rotate()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 82 })
      .toBuffer();
    res.setHeader("Content-Type", "image/jpeg");
    return res.status(200).send(out);
  } catch (error) {
    console.error("event-file error:", error);
    return res.status(500).json({ error: "Could not load the file" });
  }
}
