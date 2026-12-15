import type { User } from "firebase/auth";
import { auth, useEmulators } from "./firebase";

const DEFAULT_LOCAL_API_URL = "http://localhost:8080";

/**
 * Base URL for the Express backend.
 * When running with emulators, always target the local backend (or VITE_EMULATOR_API_URL)
 * so emulator sessions never accidentally send requests to a production VITE_API_URL.
 */
export const API_URL = (
    useEmulators
        ? import.meta.env.VITE_EMULATOR_API_URL || DEFAULT_LOCAL_API_URL
        : import.meta.env.VITE_API_URL || DEFAULT_LOCAL_API_URL
).replace(/\/+$/, "");

export interface ApiFetchOptions extends RequestInit {
    /**
     * Pass `true` to attach `auth.currentUser`'s Firebase ID token, or pass a specific
     * Firebase `User` whose token should be included as a `Bearer` Authorization header.
     */
    requireAuth?: boolean | User;
}

/**
 * Sends a request to `API_URL + path`, automatically attaching a Firebase ID token when requested.
 */
export async function apiFetch(path: string, options: ApiFetchOptions = {}): Promise<Response> {
    const { requireAuth, headers: customHeaders, ...fetchOptions } = options;
    const headers = new Headers(customHeaders);

    // If the request requires authentication, get the user's ID token and add it to the headers.
    if (requireAuth) {
        // If `requireAuth` is a boolean, use the currently signed-in user; otherwise, use the provided user.
        const currentUser = typeof requireAuth === "object" ? requireAuth : auth.currentUser;
        if (!currentUser) {
            throw new Error("A signed-in user is required.");
        }
        const token = await currentUser.getIdToken();
        headers.set("Authorization", `Bearer ${token}`);
    }

    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    return fetch(`${API_URL}${normalizedPath}`, {
        ...fetchOptions,
        headers
    });
}
