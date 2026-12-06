import { getAppCheck } from "firebase-admin/app-check";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

if (process.argv.includes("--emulators")) {
    process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8081";
    process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9099";
    process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= "127.0.0.1:9199";
}

const projectId = process.env.GOOGLE_CLOUD_PROJECT ?? process.env.GCLOUD_PROJECT ?? "south-church-library";

const firebaseApp =
    getApps().length > 0
        ? getApps()[0]
        : initializeApp({
              projectId,
              storageBucket: process.env.FIREBASE_STORAGE_BUCKET ?? "south-church-library.appspot.com"
          });

export { firebaseApp };
export const firebaseAuth = getAuth(firebaseApp);
export const firestore = getFirestore(firebaseApp);
export const storage = getStorage(firebaseApp);
export const appCheck = getAppCheck(firebaseApp);
