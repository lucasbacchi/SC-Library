/**
 * Copies all live Firebase data (Firestore, Auth, and both Storage buckets)
 * into the local Firebase emulators so local dev works against real data without
 * touching production.
 */

import { EventEmitter } from "node:events";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type UserRecord } from "firebase-admin/auth";
import { DocumentReference, getFirestore, type CollectionReference, type Firestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

// `@google-cloud/storage`'s `file.download()` layers `node-fetch`, `teeny-request`, and its own
// `stream.pipeline()` over the response `PassThrough`, attaching 11 `error` and 11 `close` listeners
// per file (1 over Node's default of 10). Those streams are per-request and cleaned up when done.
EventEmitter.defaultMaxListeners = 20;

const EMULATOR_AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
const EMULATOR_FIRESTORE_HOST = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8081";
const EMULATOR_STORAGE_HOST = process.env.FIREBASE_STORAGE_EMULATOR_HOST || "127.0.0.1:9199";
const EMULATOR_USER_PASSWORD = process.env.EMULATOR_USER_PASSWORD?.trim() || "";

delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
delete process.env.FIRESTORE_EMULATOR_HOST;
delete process.env.FIREBASE_STORAGE_EMULATOR_HOST;

const DEFAULT_PROJECT_ID = "south-church-library";
const DEFAULT_BUCKETS = ["south-church-library.appspot.com", "south-church-library"];
const AUTH_BATCH_SIZE = 500;
const STORAGE_CONCURRENCY = 8;

interface FirebaseConfigFile {
    storage?: { bucket?: string }[];
}

interface FirebasercFile {
    projects?: { default?: string };
}

/** User format for batch creating users */
interface BatchCreateUser {
    localId: string;
    email?: string;
    emailVerified: boolean;
    displayName?: string;
    photoUrl?: string;
    phoneNumber?: string;
    disabled: boolean;
    customAttributes?: string;
    createdAt?: string;
    lastLoginAt?: string;
    rawPassword?: string;
    passwordHash?: string;
    salt?: string;
    providerUserInfo?: Array<{
        providerId: string;
        rawId: string;
        email?: string;
        displayName?: string;
        photoUrl?: string;
    }>;
}

/** Placeholder for a Firestore DocumentReference while data sits in memory between live read and emulator write. */
class RefMarker {
    constructor(public readonly path: string) {}
}

interface CapturedDocument {
    path: string;
    data: Record<string, unknown>;
}

async function readJson<T>(filePath: string): Promise<T | null> {
    try {
        return JSON.parse(await readFile(filePath, "utf8")) as T;
    } catch {
        return null;
    }
}

/** Reads the Firebase project ID and Storage bucket list from `.firebaserc` and `firebase.json`. */
async function loadProjectConfig(): Promise<{ projectId: string; buckets: string[] }> {
    const repoRoot = resolve(import.meta.dirname, "..", "..");
    const firebaserc = await readJson<FirebasercFile>(resolve(repoRoot, ".firebaserc"));
    const firebaseJson = await readJson<FirebaseConfigFile>(resolve(repoRoot, "firebase.json"));

    const projectId =
        process.env.GCP_PROJECT ||
        process.env.GOOGLE_CLOUD_PROJECT ||
        firebaserc?.projects?.default ||
        DEFAULT_PROJECT_ID;

    const configuredBuckets = (firebaseJson?.storage ?? [])
        .map((entry) => entry.bucket)
        .filter((bucket): bucket is string => Boolean(bucket));

    return {
        projectId,
        buckets: configuredBuckets.length > 0 ? configuredBuckets : DEFAULT_BUCKETS
    };
}

/** Runs `worker` over `items` with at most `limit` in flight at once. */
async function forEachConcurrent<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
    let nextIndex = 0;
    async function runWorker() {
        while (nextIndex < items.length) {
            const index = nextIndex++;
            await worker(items[index]);
        }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => runWorker()));
}

/**
 * Recursively walks `value` (arrays and plain objects only, leaving Timestamps,
 * GeoPoints, Buffers, etc. alone) and replaces any `DocumentReference` using `swap`.
 */
function mapDocRefs(value: unknown, swap: (val: unknown) => unknown): unknown {
    const swapped = swap(value);
    if (swapped !== value) return swapped;
    if (Array.isArray(value)) return value.map((item) => mapDocRefs(item, swap));

    // Only recurse into plain objects so Firestore types like Timestamp and GeoPoint stay intact.
    if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
        const result: Record<string, unknown> = {};
        for (const [key, entry] of Object.entries(value)) {
            result[key] = mapDocRefs(entry, swap);
        }
        return result;
    }
    return value;
}

/** Reads every document and nested subcollection from live Firestore into memory. */
async function readLiveFirestore(liveDb: Firestore): Promise<CapturedDocument[]> {
    const documents: CapturedDocument[] = [];

    async function readCollection(collection: CollectionReference) {
        // `listDocuments()` also returns parent paths that only exist as containers for subcollections.
        const docRefs = await collection.listDocuments();
        for (const docRef of docRefs) {
            const snapshot = await docRef.get();
            if (snapshot.exists) {
                documents.push({
                    path: docRef.path,
                    data: mapDocRefs(snapshot.data(), (v) =>
                        v instanceof DocumentReference ? new RefMarker(v.path) : v
                    ) as Record<string, unknown>
                });
            }

            const subcollections = await docRef.listCollections();
            for (const subcollection of subcollections) {
                await readCollection(subcollection);
            }
        }
    }

    for (const collection of await liveDb.listCollections()) {
        await readCollection(collection);
    }
    return documents;
}

/** Writes the captured Firestore documents into the local Firestore emulator. */
async function writeEmulatorFirestore(emuDb: Firestore, documents: CapturedDocument[]): Promise<number> {
    const writer = emuDb.bulkWriter();
    writer.onWriteError((error) => {
        console.error(`Failed writing Firestore document ${error.documentRef.path}:`, error.message);
        return error.failedAttempts < 3;
    });

    for (const doc of documents) {
        const data = mapDocRefs(doc.data, (v) => (v instanceof RefMarker ? emuDb.doc(v.path) : v)) as Record<
            string,
            unknown
        >;
        void writer.set(emuDb.doc(doc.path), data);
    }

    await writer.close();
    return documents.length;
}

/** Converts a live `UserRecord` into the format accepted by the Auth emulator's `batchCreate` endpoint. */
function toBatchCreateUser(user: UserRecord): BatchCreateUser {
    // Email/password and phone entries live directly on top-level fields, not `providerUserInfo`.
    const providerUserInfo = user.providerData
        .filter((p) => p.providerId !== "password" && p.providerId !== "phone")
        .map((p) => ({
            providerId: p.providerId,
            rawId: p.uid,
            email: p.email,
            displayName: p.displayName,
            photoUrl: p.photoURL
        }));

    const payload: BatchCreateUser = {
        localId: user.uid,
        email: user.email,
        emailVerified: user.emailVerified,
        displayName: user.displayName,
        photoUrl: user.photoURL,
        phoneNumber: user.phoneNumber,
        disabled: user.disabled,
        customAttributes: user.customClaims ? JSON.stringify(user.customClaims) : undefined,
        createdAt: user.metadata.creationTime ? String(Date.parse(user.metadata.creationTime)) : undefined,
        lastLoginAt: user.metadata.lastSignInTime ? String(Date.parse(user.metadata.lastSignInTime)) : undefined,
        providerUserInfo: providerUserInfo.length > 0 ? providerUserInfo : undefined
    };

    if (EMULATOR_USER_PASSWORD && (user.email || user.passwordHash)) {
        payload.rawPassword = EMULATOR_USER_PASSWORD;
    } else if (user.passwordHash) {
        payload.passwordHash = user.passwordHash;
        payload.salt = user.passwordSalt;
    }

    return payload;
}

/** Pages through all live Auth users and imports them directly into the Auth emulator via REST. */
async function syncAuth(liveApp: App, projectId: string): Promise<number> {
    const liveAuth = getAuth(liveApp);
    const users: BatchCreateUser[] = [];
    let pageToken: string | undefined;

    do {
        const page = await liveAuth.listUsers(1000, pageToken);
        for (const user of page.users) {
            users.push(toBatchCreateUser(user));
        }
        pageToken = page.pageToken;
    } while (pageToken);

    if (users.length === 0) return 0;

    const endpoint = `http://${EMULATOR_AUTH_HOST}/identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:batchCreate`;
    let importedCount = 0;

    for (let i = 0; i < users.length; i += AUTH_BATCH_SIZE) {
        const batch = users.slice(i, i + AUTH_BATCH_SIZE);
        const res = await fetch(endpoint, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                // Bearer `owner` tells the emulator to bypass client restrictions and allow overwrites.
                Authorization: "Bearer owner"
            },
            body: JSON.stringify({ users: batch, allowOverwrite: true })
        });

        if (!res.ok) {
            throw new Error(`Auth emulator batchCreate failed (${res.status}): ${await res.text()}`);
        }

        const body = (await res.json()) as { error?: Array<{ index: number; message: string }> };
        if (body.error && body.error.length > 0) {
            for (const err of body.error) {
                const failed = batch[err.index];
                console.warn(`Skipped Auth user ${failed?.localId ?? err.index}: ${err.message}`);
            }
            importedCount += batch.length - body.error.length;
        } else {
            importedCount += batch.length;
        }
    }

    return importedCount;
}

/** Copies all files and custom metadata (including download tokens) from each live bucket to the Storage emulator. */
async function syncStorage(liveApp: App, buckets: string[]): Promise<number> {
    const liveStorage = getStorage(liveApp);
    let copiedCount = 0;

    for (const bucketName of buckets) {
        const bucket = liveStorage.bucket(bucketName);
        const [exists] = await bucket.exists();
        if (!exists) {
            console.warn(`Skipping missing live bucket: ${bucketName}`);
            continue;
        }

        const [files] = await bucket.getFiles();
        // Skip empty folder-placeholder objects created by the GCS web console (e.g. "books/").
        const realFiles = files.filter((file) => !(file.name.endsWith("/") && Number(file.metadata.size ?? 0) === 0));

        await forEachConcurrent(realFiles, STORAGE_CONCURRENCY, async (file) => {
            const [buffer] = await file.download();
            const contentType = file.metadata.contentType || "application/octet-stream";

            const uploadUrl = `http://${EMULATOR_STORAGE_HOST}/upload/storage/v1/b/${encodeURIComponent(bucketName)}/o?uploadType=media&name=${encodeURIComponent(file.name)}`;
            const uploadRes = await fetch(uploadUrl, {
                method: "POST",
                headers: { "Content-Type": contentType },
                body: new Uint8Array(buffer)
            });
            if (!uploadRes.ok) {
                throw new Error(
                    `Storage upload failed for ${bucketName}/${file.name} (${uploadRes.status}): ${await uploadRes.text()}`
                );
            }

            // Re-apply metadata separately so `firebaseStorageDownloadTokens` and caching headers survive.
            const patchUrl = `http://${EMULATOR_STORAGE_HOST}/b/${encodeURIComponent(bucketName)}/o/${encodeURIComponent(file.name)}`;
            const patchRes = await fetch(patchUrl, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contentType,
                    cacheControl: file.metadata.cacheControl,
                    contentDisposition: file.metadata.contentDisposition,
                    contentEncoding: file.metadata.contentEncoding,
                    contentLanguage: file.metadata.contentLanguage,
                    metadata: file.metadata.metadata
                })
            });
            if (!patchRes.ok) {
                throw new Error(
                    `Storage metadata update failed for ${bucketName}/${file.name} (${patchRes.status}): ${await patchRes.text()}`
                );
            }

            copiedCount++;
        });
    }

    return copiedCount;
}

async function main() {
    const { projectId, buckets } = await loadProjectConfig();
    console.log(`Syncing live Firebase project "${projectId}" into local emulators...`);

    const liveApp = getApps().find((app) => app.name === "live-sync") ?? initializeApp({ projectId }, "live-sync");
    const liveDb = getFirestore(liveApp);

    try {
        const documents = await readLiveFirestore(liveDb);
        const userCount = await syncAuth(liveApp, projectId);
        const fileCount = await syncStorage(liveApp, buckets);

        process.env.FIRESTORE_EMULATOR_HOST = EMULATOR_FIRESTORE_HOST;
        const emuApp =
            getApps().find((app) => app.name === "emulator-sync") ?? initializeApp({ projectId }, "emulator-sync");
        const docCount = await writeEmulatorFirestore(getFirestore(emuApp), documents);

        console.log(`Firestore: copied ${docCount} documents.`);
        console.log(`Auth: imported ${userCount} users.`);
        if (!EMULATOR_USER_PASSWORD && userCount > 0) {
            console.log(
                "  Tip: To give imported users a shared local password, set EMULATOR_USER_PASSWORD=... or edit users in the Emulator UI."
            );
        }
        console.log(`Storage: copied ${fileCount} files across [${buckets.join(", ")}].`);
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (
            message.includes("Could not load the default credentials") ||
            message.includes("Unable to detect a Project Id") ||
            message.includes("invalid_grant")
        ) {
            console.error(
                "\nLive Firebase credentials are not configured.\n" +
                    "Run `gcloud auth application-default login` (or set GOOGLE_APPLICATION_CREDENTIALS to a service account JSON file) and retry."
            );
            process.exitCode = 1;
            return;
        }
        throw error;
    }
}

await main();
