import { createDefaultDeps, handleApi } from "../../../server/src/app";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

let deps: Awaited<ReturnType<typeof createDefaultDeps>> | null = null;

async function handle(request: Request): Promise<Response> {
  deps ??= await createDefaultDeps();
  return handleApi(request, deps);
}

export const GET = handle;
export const POST = handle;
export const OPTIONS = handle;
