import { app, type HttpRequest, type HttpResponseInit } from "@azure/functions";
import { createDefaultDeps, handleApi } from "./src/app";

let deps: Awaited<ReturnType<typeof createDefaultDeps>> | null = null;

app.http("cyberguardApi", {
  methods: ["GET", "POST", "OPTIONS"],
  authLevel: "anonymous",
  route: "{*path}",
  handler: async (request: HttpRequest): Promise<HttpResponseInit> => {
    deps ??= await createDefaultDeps();
    const headers = new Headers();
    request.headers.forEach((value, key) => headers.set(key, value));
    const body = request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS" ? undefined : await request.text();
    const response = await handleApi(new Request(request.url, { method: request.method, headers, body }), deps);
    return {
      status: response.status,
      headers: Object.fromEntries([...response.headers.entries()]),
      body: await response.text(),
    };
  },
});
