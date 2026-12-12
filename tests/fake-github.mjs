// A pretend GitHub for testing the admin page on this computer, so no test
// ever touches the group's real repository.
//
//   node tests/fake-github.mjs <site folder> [port]
//
// It answers the two GitHub calls the admin page makes, reading and writing
// files in <site folder> (a copy of the website):
//   GET /repos/<owner>/<repo>/contents/<path>   -> { content (base64), sha }
//   PUT /repos/<owner>/<repo>/contents/<path>   <- { message, content, sha }
// A PUT with an out-of-date sha gets 409, like GitHub. Every other address
// serves the copied website itself, so you can watch a publish land.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = path.resolve(process.argv[2] || ".test-site");
const port = Number(process.argv[3] || 8271);

const sha = buf => crypto.createHash("sha1").update(`blob ${buf.length}\0`).update(buf).digest("hex");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".ico": "image/x-icon", ".xml": "application/xml", ".txt": "text/plain" };

function inside(rel) {
  const full = path.resolve(root, rel);
  return full.startsWith(root + path.sep) ? full : null;
}

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const api = /^\/repos\/[^/]+\/[^/]+\/contents\/(.+)$/.exec(url.pathname);

  if (api) {
    if (!/^Bearer \S+/.test(req.headers.authorization || "")) return send(res, 401, { message: "Bad credentials" });
    const file = inside(decodeURIComponent(api[1]));
    if (!file) return send(res, 400, { message: "Bad path" });

    if (req.method === "GET") {
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { message: "Not Found" });
      const buf = fs.readFileSync(file);
      return send(res, 200, { content: buf.toString("base64"), encoding: "base64", sha: sha(buf) });
    }

    if (req.method === "PUT") {
      let body = "";
      req.on("data", c => { body += c; });
      req.on("end", () => {
        const { message, content, sha: given } = JSON.parse(body || "{}");
        const exists = fs.existsSync(file);
        if (exists && given !== sha(fs.readFileSync(file))) return send(res, 409, { message: "sha does not match" });
        if (!exists && given) return send(res, 422, { message: "sha given for a new file" });
        const buf = Buffer.from(content || "", "base64");
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, buf);
        console.log(`[fake-github] commit: ${message}  (${path.relative(root, file)}, ${buf.length} bytes)`);
        send(res, exists ? 200 : 201, { content: { path: path.relative(root, file), sha: sha(buf) } });
      });
      return;
    }
    return send(res, 405, { message: "Method not allowed" });
  }

  // The copied website.
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith("/")) rel += "index.html";
  const file = inside(rel.replace(/^\/+/, ""));
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, "Not found", "text/plain");
  send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] || "application/octet-stream");
}).listen(port, () => console.log(`[fake-github] ${root} on http://localhost:${port}`));
