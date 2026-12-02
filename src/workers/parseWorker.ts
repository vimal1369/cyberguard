import { parseWorkbookArrayBuffer } from "./parseFile";

self.onmessage = async (event: MessageEvent<{ buffer: ArrayBuffer; fileName: string }>) => {
  try {
    self.postMessage({ type: "progress", progress: 10 });
    const tables = await parseWorkbookArrayBuffer(event.data.buffer, event.data.fileName);
    self.postMessage({ type: "done", tables, progress: 100 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read the file.";
    self.postMessage({ type: "error", message });
  }
};
