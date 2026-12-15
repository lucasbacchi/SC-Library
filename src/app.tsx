import type { ReactNode } from "react";
import "./css/main.css";
import "./css/print.css";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import { AppProvider } from "./context/AppContext";
import { UserProvider } from "./context/UserContext";

type AppProps = {
    children: ReactNode;
};

/**
 * Primary application layout component.
 * Provides the global layout shell including the top navigation bar,
 * notification/alert banner container, main content area, and footer.
 */
export default function App({ children }: AppProps) {
    return (
        <AppProvider>
            <UserProvider>
                <Navbar />
                <div id="banner-container"></div>
                {children}
                <Footer />
            </UserProvider>
        </AppProvider>
    );
}
