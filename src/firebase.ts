import type { Analytics } from "firebase/analytics";
import { getApp, getApps, initializeApp } from "firebase/app";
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

export const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const firestore = getFirestore(firebaseApp);
export const storage = getStorage(firebaseApp);
export const publicStorage = getStorage(firebaseApp, "gs://south-church-library");

export const useEmulators = import.meta.env.DEV && import.meta.env.MODE === "emulators";

export let analytics: Analytics | undefined;
export let performance: FirebasePerformance | undefined;
export let appCheck: AppCheck | undefined;

/**
 * Lazily loads and initializes Firebase Analytics in the browser.
 * Returns null when using local emulators, or if initialization fails.
 */
export async function getFirebaseAnalytics(): Promise<Analytics | null> {
    if (typeof window === "undefined" || useEmulators) {
        return null;
    }
    if (analytics) {
        return analytics;
    }

    try {
        // Dynamically import so Analytics only loads in the browser and is skipped with emulators.
        const { getAnalytics, isSupported } = await import("firebase/analytics");
        const supported = await isSupported();
        if (!supported) {
            return null;
        }
        if (!analytics) {
            analytics = getAnalytics(firebaseApp);
        }
        return analytics;
    } catch (error) {
        console.warn("Firebase Analytics could not be initialized:", error);
        return null;
    }
}

/**
 * Lazily loads and initializes Firebase Performance Monitoring in the browser.
 * Returns null when using local emulators, or if initialization fails.
 */
export async function getFirebasePerformance(): Promise<FirebasePerformance | null> {
    if (typeof window === "undefined" || useEmulators) {
        return null;
    }
    if (performance) {
        return performance;
    }

    try {
        // Dynamically import so Performance Monitoring only loads in the browser and is skipped during SSR/emulators.
        const { getPerformance } = await import("firebase/performance");
        if (!performance) {
            performance = getPerformance(firebaseApp);
        }
        return performance;
    } catch (error) {
        console.warn("Firebase Performance could not be initialized:", error);
        return null;
    }
}

// Initialize Firebase App Check and connect to emulators if in development mode.
if (typeof window !== "undefined") {
    if (useEmulators && !auth.emulatorConfig) {
        connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
        connectFirestoreEmulator(firestore, "127.0.0.1", 8081);
        connectStorageEmulator(storage, "127.0.0.1", 9199);
        connectStorageEmulator(publicStorage, "127.0.0.1", 9199);
        console.info("Connected Firebase client SDKs to local emulators.");
    }

    if (!useEmulators) {
        void getFirebaseAnalytics();
        void getFirebasePerformance();
    }

    const appCheckSiteKey = import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY;
    const appCheckDebugToken = import.meta.env.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN;

    if (!appCheckSiteKey) {
        throw new Error("VITE_FIREBASE_APPCHECK_SITE_KEY must be configured.");
    }

    // Enable debug mode for Firebase App Check if a debug token is provided.
    if (appCheckDebugToken) {
        const debugToken: boolean | string = appCheckDebugToken === "true" ? true : appCheckDebugToken;

        type GlobalThisWithDebugToken = typeof globalThis & { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean | string };

        (globalThis as GlobalThisWithDebugToken).FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken;
        console.info("Firebase App Check debug mode is enabled.");
    }

    appCheck = initializeAppCheck(firebaseApp, {
        provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
        isTokenAutoRefreshEnabled: true
    });
}
