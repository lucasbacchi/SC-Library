import { onAuthStateChanged, signOut as firebaseSignOut, type User as FirebaseUser } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { createContext, useContext, useEffect, useState } from "react";
import { User } from "~/types/models";
import { useApp } from "./AppContext";

type UserContextType = {
    user: User | null;
    authUser: FirebaseUser | null;
    isAuthLoading: boolean;
    signOut: () => Promise<void>;
};

const UserContext = createContext<UserContextType | undefined>(undefined);

export function UserProvider({ children }: { children: React.ReactNode }) {
    const { auth, db } = useApp();
    const [user, setUser] = useState<User | null>(null);
    const [authUser, setAuthUser] = useState<FirebaseUser | null>(null);
    const [isAuthLoading, setIsAuthLoading] = useState(true);

    // Setup UserContext and listen for auth state changes.
    useEffect(() => {
        let unsubscribeDoc: (() => void) | undefined;

        const unsubscribeAuth = onAuthStateChanged(auth, (currentAuthUser) => {
            if (unsubscribeDoc) {
                unsubscribeDoc();
                unsubscribeDoc = undefined;
            }

            setAuthUser(currentAuthUser);

            // If the user is signed in, listen for changes to their Firestore document.
            if (currentAuthUser) {
                setIsAuthLoading(true);
                const userDocRef = doc(db, "users", currentAuthUser.uid);
                unsubscribeDoc = onSnapshot(
                    userDocRef,
                    (snapshot) => {
                        const data = snapshot.exists() ? snapshot.data() : null;
                        const isCompleteDoc = Boolean(data && (data.uid || data.dateCreated));

                        if (data && isCompleteDoc) {
                            setUser(User.createFromObject(data));
                        } else {
                            setUser(null);
                        }
                        setIsAuthLoading(false);
                    },
                    (error) => {
                        console.warn("User Firestore listener warning:", error);
                        setIsAuthLoading(false);
                    }
                );
            } else {
                // If the user is signed out, clear the user state.
                setUser(null);
                setIsAuthLoading(false);
            }
        });

        // Cleanup: unsubscribe from both auth and Firestore listeners when the component unmounts.
        return () => {
            unsubscribeAuth();
            if (unsubscribeDoc) unsubscribeDoc();
        };
    }, [auth, db]);

    // Sign out the user and clear the user state.
    const signOut = async () => {
        await firebaseSignOut(auth);
        setUser(null);
    };

    return (
        <UserContext.Provider
            value={{
                user,
                authUser,
                isAuthLoading,
                signOut
            }}
        >
            {children}
        </UserContext.Provider>
    );
}

export function useUser() {
    const context = useContext(UserContext);
    if (!context) {
        throw new Error("useUser must be used within a UserProvider");
    }
    return context;
}
