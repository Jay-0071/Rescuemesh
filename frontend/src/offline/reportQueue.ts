import { type CreateReportPayload, type SubmitReportResult, submitReport } from "../api/reports";

export type OfflineQueueStatus = "saved_on_phone" | "syncing" | "received_by_server";

export interface QueuedReportRecord {
  client_id: string;
  payload: CreateReportPayload;
  status: OfflineQueueStatus;
  created_at: string;
  synced_at: string | null;
  server_report_id: string | null;
  duplicate_on_server: boolean;
  last_error: string | null;
}

const DB_NAME = "rescuemesh_offline";
const DB_VERSION = 1;
const STORE_NAME = "report_queue";

let activeFlushPromise: Promise<FlushOutcome> | null = null;

export interface FlushOutcome {
  syncedCount: number;
  failedCount: number;
}

function openQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable in this browser."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "client_id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open IndexedDB."));
  });
}

function runTransaction<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openQueueDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode);
        const store = tx.objectStore(STORE_NAME);
        const req = fn(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("IndexedDB operation failed."));
        tx.oncomplete = () => db.close();
        tx.onerror = () => db.close();
      })
  );
}

export async function listQueuedReports(): Promise<QueuedReportRecord[]> {
  if (typeof indexedDB === "undefined") {
    return [];
  }
  const items = await runTransaction<QueuedReportRecord[]>("readonly", (store) => store.getAll());
  return items.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function enqueueOfflineReport(
  payload: CreateReportPayload,
  reason?: string
): Promise<QueuedReportRecord> {
  const existing = await runTransaction<QueuedReportRecord | undefined>("readonly", (store) =>
    store.get(payload.client_id)
  );
  if (existing) {
    return existing;
  }

  const record: QueuedReportRecord = {
    client_id: payload.client_id,
    payload,
    status: "saved_on_phone",
    created_at: new Date().toISOString(),
    synced_at: null,
    server_report_id: null,
    duplicate_on_server: false,
    last_error: reason ?? null,
  };
  await runTransaction("readwrite", (store) => store.put(record));
  return record;
}

async function putRecord(record: QueuedReportRecord): Promise<void> {
  await runTransaction("readwrite", (store) => store.put(record));
}

export async function clearSyncedRecords(): Promise<void> {
  const all = await listQueuedReports();
  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    for (const item of all) {
      if (item.status === "received_by_server") {
        store.delete(item.client_id);
      }
    }
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("Failed to clear synced records."));
    };
  });
}

export async function submitOrQueueReport(
  payload: CreateReportPayload
): Promise<
  | { mode: "online"; result: SubmitReportResult }
  | { mode: "offline_queued"; record: QueuedReportRecord }
> {
  if (!navigator.onLine) {
    const record = await enqueueOfflineReport(payload, "Device offline");
    return { mode: "offline_queued", record };
  }

  try {
    const result = await submitReport(payload);
    return { mode: "online", result };
  } catch (err) {
    // Only queue on network/transport errors; rethrow HTTP 4xx validation errors.
    if (err instanceof TypeError) {
      const record = await enqueueOfflineReport(payload, "Server unreachable; saved on phone");
      return { mode: "offline_queued", record };
    }
    throw err;
  }
}

export async function flushOfflineQueue(
  onProgress?: () => void
): Promise<FlushOutcome> {
  if (activeFlushPromise) {
    return activeFlushPromise;
  }

  activeFlushPromise = (async () => {
    if (!navigator.onLine) {
      return { syncedCount: 0, failedCount: 0 };
    }

    const items = await listQueuedReports();
    const pending = items
      .filter((item) => item.status === "saved_on_phone")
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    let syncedCount = 0;
    let failedCount = 0;

    for (const item of pending) {
      await putRecord({ ...item, status: "syncing", last_error: null });
      onProgress?.();
      try {
        const res = await submitReport(item.payload);
        await putRecord({
          ...item,
          status: "received_by_server",
          synced_at: new Date().toISOString(),
          server_report_id: res.report.id,
          duplicate_on_server: res.duplicate,
          last_error: null,
        });
        syncedCount += 1;
        onProgress?.();
      } catch (err) {
        failedCount += 1;
        await putRecord({
          ...item,
          status: "saved_on_phone",
          last_error: err instanceof Error ? err.message : "Sync failed; will retry",
        });
        onProgress?.();
        if (err instanceof TypeError) {
          break;
        }
      }
    }

    return { syncedCount, failedCount };
  })();

  try {
    return await activeFlushPromise;
  } finally {
    activeFlushPromise = null;
  }
}
