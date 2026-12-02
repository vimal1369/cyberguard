import { ensureDirectorySeeded, setDirectoryStore } from "../src/integrations/identity/directory";
import { initDb } from "./db";
import { PostgresDirectoryStore } from "./directory-store";

const store = new PostgresDirectoryStore();
let pending: Promise<void> | null = null;

export function ensureReady(): Promise<void> {
  if (!pending) {
    pending = (async () => {
      setDirectoryStore(store);
      await initDb();
      await store.hydrate();
      await ensureDirectorySeeded();
      await store.ready();
    })().catch((error: unknown) => {
      pending = null;
      throw error;
    });
  }
  return pending;
}
