import type { Analytics } from "firebase/analytics";
import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from "firebase/app-check";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import type { FirebasePerformance } from "firebase/performance";
import { connectStorageEmulator, getStorage } from "firebase/storage";

const firebaseConfig = {
    apiKey: "AIzaSyAsQp9MoNHpx_082eyH4gi-K-M1v1YGzKU",
    authDomain: "south-church-library.firebaseapp.com",
    databaseURL: "https://south-church-library.firebaseio.com",
    projectId: "south-church-library",
    storageBucket: "south-church-library.appspot.com",
    messagingSenderId: "695036619849",
    appId: "1:695036619849:web:5e99fa7a4f64cec2daa398",
    measurementId: "G-MRXNED32DZ"
};

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const firestore = getFirestore(firebaseApp);
export const storage = getStorage(firebaseApp);
export const publicStorage = getStorage(firebaseApp, "gs://south-church-library");

export const useEmulators = import.meta.env.DEV && import.meta.env.MODE === "emulators";

export let analytics: Analytics | undefined;
export let performance: FirebasePerformance | undefined;
export let appCheck: AppCheck | undefined;

if (typeof window !== "undefined") {
    if (useEmulators && !auth.emulatorConfig) {
        connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
        connectFirestoreEmulator(firestore, "127.0.0.1", 8081);
        connectStorageEmulator(storage, "127.0.0.1", 9199);
        connectStorageEmulator(publicStorage, "127.0.0.1", 9199);
        console.info("Connected Firebase client SDKs to local emulators.");
    }

    if (!useEmulators) {
        void Promise.all([import("firebase/analytics"), import("firebase/performance")]).then(
            ([{ getAnalytics }, { getPerformance }]) => {
                analytics = getAnalytics(firebaseApp);
                performance = getPerformance(firebaseApp);
            }
        );
    }

    const appCheckSiteKey = import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY;
    const appCheckDebugToken = import.meta.env.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN;

    if (!appCheckSiteKey) {
        throw new Error("VITE_FIREBASE_APPCHECK_SITE_KEY must be configured.");
    }

    if (appCheckDebugToken) {
        const debugValue = appCheckDebugToken === "true" ? true : appCheckDebugToken;
        (
            globalThis as typeof globalThis & { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean | string }
        ).FIREBASE_APPCHECK_DEBUG_TOKEN = debugValue;
        console.info(
            "Firebase App Check debug mode is enabled. Firebase will print the debug token here when App Check initializes."
        );
    }

    appCheck = initializeAppCheck(firebaseApp, {
        provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
        isTokenAutoRefreshEnabled: true
    });
}
