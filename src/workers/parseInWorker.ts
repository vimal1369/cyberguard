import type { ParsedTable } from "@/domain/parse-rows";
import { parseWorkbookArrayBuffer } from "./parseFile";

export async function parseFileInWorker(
  file: File,
  onProgress?: (rowsRead: number) => void,
): Promise<ParsedTable[]> {
  const buffer = await file.arrayBuffer();
  if (typeof Worker === "undefined") {
    return parseWorkbookArrayBuffer(buffer, file.name, onProgress);
  }
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./parseWorker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<{ type: string; tables?: ParsedTable[]; rowsRead?: number; message?: string }>) => {
      if (event.data.type === "progress") onProgress?.(event.data.rowsRead ?? 0);
      if (event.data.type === "done") {
        worker.terminate();
        resolve(event.data.tables ?? []);
      }
      if (event.data.type === "error") {
        worker.terminate();
        reject(new Error(event.data.message ?? "Could not read the file."));
      }
    };
    worker.onerror = () => {
      worker.terminate();
      void parseWorkbookArrayBuffer(buffer, file.name, onProgress).then(resolve, reject);
    };
    worker.postMessage({ buffer, fileName: file.name }, [buffer]);
  });
}
