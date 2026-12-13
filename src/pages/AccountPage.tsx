import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { onAuthStateChanged, type User } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, firestore } from "../firebase";
import "../css/account.css";
import defaultUserImage from "../img/default-user.jpg";

/** The library profile saved in users/{uid} when someone signs up. */
export interface LibraryProfile {
    firstName?: string;
    lastName?: string;
    email?: string;
    cardNumber?: number | string;
    pfpLink?: string | null;
    notificationsOn?: boolean;
}

/** What every account tab gets from this page, through useOutletContext(). */
export interface AccountContext {
    user: User;
    profile: LibraryProfile | null;
    reloadProfile: () => Promise<void>;
}

/**
 * The account page frame: the side menu (photo, name, email, tab links) and the open tab.
 * Only signed-in people can see it; everyone else gets a link to log in and come back here.
 */

export default function AccountPage() {
    const [user, setUser] = useState<User | null | undefined>(undefined); // undefined = still checking
    const [profile, setProfile] = useState<LibraryProfile | null>(null);
    const location = useLocation();

    async function loadProfile(u: User) {
        try {
            const snapshot = await getDoc(doc(firestore, "users", u.uid));
            setProfile(snapshot.exists() ? (snapshot.data() as LibraryProfile) : null);
        } catch (err) {
            console.error("Could not load the account profile:", err);
            setProfile(null);
        }
    }

    useEffect(
        () =>
            onAuthStateChanged(auth, (u) => {
                setUser(u);
                if (u) void loadProfile(u);
                else setProfile(null);
            }),
        []
    );

    if (user === undefined) {
        return <p style={{ textAlign: "center" }}>Loading your account...</p>;
    }

    if (user === null) {
        const loginHref = "/login?redirect=" + encodeURIComponent(location.pathname + location.search);
        return (
            <p style={{ textAlign: "center" }}>
                No one is signed in. To see your account, please <Link to={loginHref}>log in</Link>.
            </p>
        );
    }

    const name = [profile?.firstName, profile?.lastName].filter(Boolean).join(" ") || user.displayName || "";
    const email = profile?.email ?? user.email ?? "";
    const context: AccountContext = { user, profile, reloadProfile: () => loadProfile(user) };

    return (
        <div className="main-column my-8 self-center">
            <aside className="menu-column">
                <div className="account-info">
                    <div className="account-image-container image-overlay-container no-select">
                        <img id="account-page-image" src={profile?.pfpLink || defaultUserImage} alt="" />
                        <div id="account-image-overlay" tabIndex={0} className="image-overlay">
                            <span>Change Photo</span>
                        </div>
                        <input type="file" id="file-input" className="hidden" accept="image/*" />
                    </div>
                    <p id="account-page-name">{name}</p>
                    {/* The zero-width space lets a long email wrap after the name part. */}
                    <p id="account-page-email">{email.replace("@", "​@")}</p>
                </div>
                <ul className="menu-list no-select p-0 m-0">
                    <li>
                        <NavLink id="overview-panel-link" to="/account" end>
                            Overview
                        </NavLink>
                    </li>
                    <li>
                        <NavLink id="checkouts-panel-link" to="/account/checkouts">
                            Checkouts
                        </NavLink>
                    </li>
                    <li>
                        <NavLink id="notifications-panel-link" to="/account/notifications">
                            Notifications
                        </NavLink>
                    </li>
                    <li>
                        <NavLink id="security-panel-link" to="/account/security">
                            Security
                        </NavLink>
                    </li>
                </ul>
            </aside>
            <div id="settings-column">
                <Outlet context={context} />
            </div>
        </div>
    );
}
