import { NavLink, Outlet } from "react-router";
import defaultUserImage from "../img/default-user.jpg";
import "../css/account.css";

export default function AccountPage() {
    return (
        <div className="main-column my-8 self-center">
            <aside className="menu-column">
                <div className="account-info">
                    <div className="account-image-container image-overlay-container no-select">
                        <img id="account-page-image" src={defaultUserImage} alt="User Avatar" />
                        <div id="account-image-overlay" tabIndex={0} className="image-overlay">
                            <span>Change Photo</span>
                        </div>
                        <input type="file" id="file-input" className="hidden" accept="image/*" />
                    </div>
                    <p id="account-page-name" className="font-semibold text-gray-800"></p>
                    <p id="account-page-email" className="text-sm text-gray-500"></p>
                </div>
                <ul className="menu-list no-select p-0 m-0">
                    <li>
                        <NavLink
                            id="overview-panel-link"
                            to="/account"
                            end
                            className={({ isActive }) =>
                                isActive
                                    ? "font-bold text-(--teal) border-l-4 border-(--teal) pl-2 block"
                                    : "text-gray-700 hover:text-(--teal) pl-3 block transition-colors"
                            }
                        >
                            Overview
                        </NavLink>
                    </li>
                    <li>
                        <NavLink
                            id="checkouts-panel-link"
                            to="/account/checkouts"
                            className={({ isActive }) =>
                                isActive
                                    ? "font-bold text-(--teal) border-l-4 border-(--teal) pl-2 block"
                                    : "text-gray-700 hover:text-(--teal) pl-3 block transition-colors"
                            }
                        >
                            Checkouts
                        </NavLink>
                    </li>
                    <li>
                        <NavLink
                            id="notifications-panel-link"
                            to="/account/notifications"
                            className={({ isActive }) =>
                                isActive
                                    ? "font-bold text-(--teal) border-l-4 border-(--teal) pl-2 block"
                                    : "text-gray-700 hover:text-(--teal) pl-3 block transition-colors"
                            }
                        >
                            Notifications
                        </NavLink>
                    </li>
                    <li>
                        <NavLink
                            id="security-panel-link"
                            to="/account/security"
                            className={({ isActive }) =>
                                isActive
                                    ? "font-bold text-(--teal) border-l-4 border-(--teal) pl-2 block"
                                    : "text-gray-700 hover:text-(--teal) pl-3 block transition-colors"
                            }
                        >
                            Security
                        </NavLink>
                    </li>
                </ul>
            </aside>
            <main id="settings-column">
                <Outlet />
            </main>
        </div>
    );
}
