import { createServer } from "node:http";
import { createDefaultDeps, handleApi } from "./src/app";

const port = Number(process.env.CYBERGUARD_API_PORT ?? 8787);
const deps = await createDefaultDeps();

createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const body = Buffer.concat(chunks);
  const request = new Request(`http://127.0.0.1:${port}${req.url ?? "/"}`, {
    method: req.method,
    headers: req.headers as HeadersInit,
    body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
  });
  const response = await handleApi(request, deps);
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, "127.0.0.1", () => {
  console.log(`CyberGuard integration API on http://127.0.0.1:${port}`);
});
