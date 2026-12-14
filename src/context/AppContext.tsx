import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Analytics } from "firebase/analytics";
import type { FirebaseApp } from "firebase/app";
import type { AppCheck } from "firebase/app-check";
import type { Auth } from "firebase/auth";
import { collection, getDocs, orderBy, query, where, type Firestore } from "firebase/firestore";
import type { FirebasePerformance } from "firebase/performance";
import type { FirebaseStorage } from "firebase/storage";
import { API_URL } from "~/api";
import {
    analytics as initialAnalytics,
    appCheck as initialAppCheck,
    auth,
    firebaseApp,
    firestore,
    getFirebaseAnalytics,
    getFirebasePerformance,
    performance as initialPerformance,
    publicStorage,
    storage,
    useEmulators
} from "~/firebase";
import { Book, type BookDocument } from "~/types/models";

export type { BookDocument };

// How long the cached book catalog is considered fresh before re-fetching from Firestore.
const BOOK_CACHE_TTL_MS = 1000 * 60 * 15; // 15 minutes

export type AppContextType = {
    app: FirebaseApp;
    db: Firestore;
    analytics: Analytics | null;
    auth: Auth;
    performance: FirebasePerformance | null;
    storage: FirebaseStorage;
    publicStorage: FirebaseStorage;
    appCheck: AppCheck | null;
    useEmulators: boolean;
    apiUrl: string;
    bookDatabase: BookDocument[] | null;
    bookDatabaseIsLoading: boolean;
    setBookDatabase: (books: BookDocument[] | null) => void;
    updateBookDatabase: (forced?: boolean) => Promise<void>;
    searchCache: Book[] | null;
    setSearchCache: (books: Book[] | null) => void;
    timeLastSearched: Date | null;
    setTimeLastSearched: (date: Date | null) => void;
};

const AppContext = createContext<AppContextType | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
    // Analytics and Performance start as null in emulator mode and are populated on mount.
    const [analytics, setAnalytics] = useState<Analytics | null>(() => initialAnalytics ?? null);
    const [performance, setPerformance] = useState<FirebasePerformance | null>(() => initialPerformance ?? null);

    // In-memory cache of the Firestore "books" collection and recent search results.
    const [bookDatabase, setBookDatabaseState] = useState<BookDocument[] | null>(null);
    const [bookDatabaseIsLoading, setBookDatabaseIsLoadingState] = useState(false);
    const [searchCache, setSearchCache] = useState<Book[] | null>(null);
    const [timeLastSearched, setTimeLastSearchedState] = useState<Date | null>(null);

    // Mirror cache state and loading status in refs so `updateBookDatabase` can check the
    // latest values synchronously without recreating the callback on every state change.
    const bookDatabaseRef = useRef<BookDocument[] | null>(null);
    const timeLastSearchedRef = useRef<Date | null>(null);
    const bookDatabaseIsLoadingRef = useRef(false);

    // Keep the ref and React state in sync whenever the book database cache is updated.
    const setBookDatabase = useCallback((books: BookDocument[] | null) => {
        bookDatabaseRef.current = books;
        setBookDatabaseState(books);
    }, []);

    // Keep the ref and React state in sync whenever the cache timestamp is updated.
    const setTimeLastSearched = useCallback((date: Date | null) => {
        timeLastSearchedRef.current = date;
        setTimeLastSearchedState(date);
    }, []);

    // Keep the ref and React state in sync whenever the loading status is updated.
    const setBookDatabaseIsLoading = useCallback((isLoading: boolean) => {
        bookDatabaseIsLoadingRef.current = isLoading;
        setBookDatabaseIsLoadingState(isLoading);
    }, []);

    // Analytics and Performance load asynchronously in the browser (and stay null on SSR/emulators).
    // Wait for them after mount so components reading from useApp() receive the initialized instances.
    useEffect(() => {
        let isMounted = true;

        async function loadAnalyticsAndPerformance() {
            const [analyticsInstance, performanceInstance] = await Promise.all([
                getFirebaseAnalytics(),
                getFirebasePerformance()
            ]);

            // Avoid updating React state if AppProvider unmounted before loading finished.
            if (!isMounted) return;
            setAnalytics(analyticsInstance);
            setPerformance(performanceInstance);
        }

        void loadAnalyticsAndPerformance();

        return () => {
            isMounted = false;
        };
    }, []);

    /**
     * Fetches the full catalog from the database unless a cached copy
     * less than 15 minutes old is already in memory (or a fetch is already in progress).
     * Pass `forced = true` to bypass the 15-minute cache.
     */
    const updateBookDatabase = useCallback(
        async (forced = false): Promise<void> => {
            const currentBooks = bookDatabaseRef.current;
            const lastSearched = timeLastSearchedRef.current;
            const isFresh =
                !forced &&
                currentBooks !== null &&
                currentBooks.length > 0 &&
                lastSearched !== null &&
                lastSearched.getTime() + BOOK_CACHE_TTL_MS >= Date.now();

            // Skip fetching if the cached catalog is still within the 15-minute TTL,
            // or if a fetch is already running.
            if (isFresh || bookDatabaseIsLoadingRef.current) {
                return;
            }

            bookDatabaseIsLoadingRef.current = true;
            setBookDatabaseIsLoading(true);

            try {
                const now = new Date();
                const snapshot = await getDocs(
                    query(collection(firestore, "books"), where("order", ">=", 0), orderBy("order", "asc"))
                );

                // Convert raw Firestore book objects into typed `Book` class instances.
                const documents: BookDocument[] = [];
                snapshot.forEach((docSnap) => {
                    const data = docSnap.data();
                    const rawBooks = Array.isArray(data.books) ? data.books : [];
                    documents.push({
                        books: rawBooks.map((rawBook) => Book.createFromObject(rawBook)),
                        order: typeof data.order === "number" ? data.order : documents.length
                    });
                });

                setBookDatabase(documents);
                setTimeLastSearched(now);
            } finally {
                setBookDatabaseIsLoading(false);
            }
        },
        [setBookDatabase, setTimeLastSearched, setBookDatabaseIsLoading]
    );

    // Memoize the context value object so consumers don't re-render unless a tracked value changes.
    const value = useMemo<AppContextType>(
        () => ({
            app: firebaseApp,
            db: firestore,
            analytics,
            auth,
            performance,
            storage,
            publicStorage,
            appCheck: initialAppCheck ?? null,
            useEmulators,
            apiUrl: API_URL,
            bookDatabase,
            bookDatabaseIsLoading,
            setBookDatabase,
            updateBookDatabase,
            searchCache,
            setSearchCache,
            timeLastSearched,
            setTimeLastSearched
        }),
        [
            analytics,
            performance,
            bookDatabase,
            bookDatabaseIsLoading,
            setBookDatabase,
            updateBookDatabase,
            searchCache,
            timeLastSearched,
            setTimeLastSearched
        ]
    );

    return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
    const context = useContext(AppContext);
    if (!context) {
        throw new Error("useApp must be used within an AppProvider");
    }
    return context;
}
