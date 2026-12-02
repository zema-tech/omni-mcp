/** Serve OmniMCP UI static files safely from a directory. */

import { readFileSync, existsSync, statSync } from "node:fs";
import { join, normalize, extname, resolve } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff2": "font/woff2",
};

export function tryServeStatic(
  req: IncomingMessage,
  res: ServerResponse,
  rootDir: string,
): boolean {
  if (!rootDir || (req.method !== "GET" && req.method !== "HEAD")) return false;

  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  let pathname = decodeURIComponent(url.pathname);

  if (pathname === "/" || pathname === "/ui" || pathname === "/ui/") {
    pathname = "/index.html";
  } else if (pathname.startsWith("/ui/")) {
    pathname = pathname.slice(3);
  }

  // block path traversal
  const root = resolve(rootDir);
  const candidate = normalize(join(root, pathname.replace(/^\/+/, "")));
  if (!candidate.startsWith(root)) {
    res.writeHead(403);
    res.end("forbidden");
    return true;
  }

  if (!existsSync(candidate) || !statSync(candidate).isFile()) {
    // SPA fallback only for non-api paths
    if (!pathname.startsWith("/health") && !pathname.includes(".")) {
      const index = join(root, "index.html");
      if (existsSync(index)) {
        res.writeHead(200, { "Content-Type": MIME[".html"] });
        if (req.method !== "HEAD") res.end(readFileSync(index));
        else res.end();
        return true;
      }
    }
    return false;
  }

  const ext = extname(candidate).toLowerCase();
  const type = MIME[ext] ?? "application/octet-stream";
  res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" });
  if (req.method !== "HEAD") res.end(readFileSync(candidate));
  else res.end();
  return true;
}
