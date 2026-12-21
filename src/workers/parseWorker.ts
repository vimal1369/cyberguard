import { parseWorkbookArrayBuffer } from "./parseFile";

self.onmessage = async (event: MessageEvent<{ buffer: ArrayBuffer; fileName: string }>) => {
  try {
    const tables = await parseWorkbookArrayBuffer(event.data.buffer, event.data.fileName, (rowsRead) => {
      self.postMessage({ type: "progress", rowsRead });
    });
    self.postMessage({ type: "done", tables });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read the file.";
    self.postMessage({ type: "error", message });
  }
};
