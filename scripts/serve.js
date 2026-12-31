import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
const types = {
  ".js": "text/javascript",
  ".html": "text/html",
  ".css": "text/css",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".json": "application/json",
};
const server = http.createServer(async (req, res) => {
  try {
    let path = new URL(req.url, "http://localhost").pathname.replace(
      /^\/FrameCheck\//,
      "/",
    );
    if (path === "/") path = "/index.html";
    const file = resolve("dist", "." + path);
    if (!file.startsWith(resolve("dist") + "/")) throw Error();
    const data = await readFile(file);
    res.writeHead(200, {
      "Content-Type": types[extname(file)] || "application/octet-stream",
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
server.listen(4269, "127.0.0.1", () =>
  console.log("Open http://127.0.0.1:4269/FrameCheck/"),
);
