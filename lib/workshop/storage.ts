import type { Project } from "./project";
const KEY = "crucio.v1";
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("bpm.workshop", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("projects");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(Error("Storage blocked"));
  });
}
async function transact(mode: IDBTransactionMode, value?: Project): Promise<unknown> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction("projects", mode);
    const store = tx.objectStore("projects");
    const request = mode === "readonly" ? store.get(KEY) : store.put(value, KEY);
    tx.oncomplete = () => { database.close(); resolve(request.result); };
    tx.onerror = tx.onabort = () => { database.close(); reject(tx.error || Error("Storage failed")); };
  });
}
export const loadProject = () => transact("readonly");
export const saveProject = (p: Project) => transact("readwrite", p);
