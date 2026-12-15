import { Navigate, NavLink, Outlet, useLocation } from "react-router";
import { type User as FirebaseUser } from "firebase/auth";
import "../css/account.css";
import defaultUserImage from "../img/default-user.jpg";
import { useUser } from "~/context/UserContext";
import type { User } from "~/types/models";

/** What every account tab gets from this page, through useOutletContext(). */
export interface AccountPageContext {
    user: User;
    authUser: FirebaseUser;
}

/**
 * The account page frame: the side menu (photo, name, email, tab links) and the open tab.
 * Only signed-in people can see it; everyone else gets a link to log in and come back here.
 */

export default function AccountPage() {
    const userContext = useUser();
    const location = useLocation();

    const user = userContext.user;
    const authUser = userContext.authUser;
    const isAuthLoading = userContext.isAuthLoading;

    if (isAuthLoading) {
        return <div className="main-column my-8 self-center">Loading...</div>;
    }

    if (!authUser) {
        const loginHref = "/login?redirect=" + encodeURIComponent(location.pathname + location.search);
        return <Navigate to={loginHref} replace />;
    }

    if (!user) {
        return <div className="main-column my-8 self-center">Unable to load your account profile.</div>;
    }

    const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || authUser.displayName || "Unknown User";
    const email = user.email ?? authUser?.email ?? "Unknown Email";

    return (
        <div className="main-column my-8 self-center">
            <aside className="menu-column">
                <div className="account-info">
                    <div className="account-image-container image-overlay-container no-select">
                        <img
                            id="account-page-image"
                            src={user?.pfpLink || authUser?.photoURL || defaultUserImage}
                            alt=""
                        />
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
                <Outlet context={{ user, authUser }} />
            </div>
        </div>
    );
}
