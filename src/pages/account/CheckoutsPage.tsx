import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router";
import type { AccountContext } from "../AccountPage";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";

/** One loan, as the backend's GET /checkouts/mine returns it. */
interface Loan {
    checkoutId: string;
    barcodeNumber: number;
    title: string;
    checkedOutAt: string;
    dueDate: string;
}

function formatDate(iso: string) {
    return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

/** Whole days from today until the due date (negative = overdue). */
function daysLeft(iso: string) {
    const msPerDay = 24 * 60 * 60 * 1000;
    return Math.ceil((new Date(iso).getTime() - Date.now()) / msPerDay);
}

/** Account > Checkouts: the books this person has out right now, soonest due first. */
export default function CheckoutsPage() {
    const { user } = useOutletContext<AccountContext>();
    const [loans, setLoans] = useState<Loan[] | null>(null); // null = still loading
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        async function load() {
            try {
                const token = await user.getIdToken();
                const response = await fetch(`${API_URL}/checkouts/mine`, {
                    headers: { Authorization: "Bearer " + token }
                });
                const body = (await response.json().catch(() => ({}))) as { checkouts?: Loan[]; error?: string };
                if (cancelled) return;
                if (!response.ok || !body.checkouts) {
                    setError(body.error ?? "Your checkouts could not be loaded. Please try again later.");
                    return;
                }
                setLoans(body.checkouts);
            } catch (err) {
                console.error("Could not load checkouts:", err);
                if (!cancelled) setError("The library server could not be reached. Please try again later.");
            }
        }
        void load();
        return () => {
            cancelled = true;
        };
    }, [user]);

    return (
        <div className="setting-section" id="checkouts">
            <h6 className="setting-title">Checkouts</h6>
            <p className="setting-description">These are the books you have checked out right now.</p>

            {error && <p>{error}</p>}
            {!error && loans === null && <p>Loading...</p>}
            {loans?.length === 0 && <p>You have no books checked out.</p>}

            {loans && loans.length > 0 && (
                <table className="checkouts-table">
                    <thead>
                        <tr>
                            <th>Book</th>
                            <th>Borrowed</th>
                            <th>Due</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loans.map((loan) => {
                            const left = daysLeft(loan.dueDate);
                            return (
                                <tr key={loan.checkoutId}>
                                    <td>
                                        <Link to={`/result?id=${loan.barcodeNumber}`}>{loan.title || "Untitled"}</Link>
                                    </td>
                                    <td>{formatDate(loan.checkedOutAt)}</td>
                                    <td>
                                        {formatDate(loan.dueDate)}
                                        <br />
                                        <small style={left < 0 ? { color: "#b00020", fontWeight: "bold" } : undefined}>
                                            {left < 0
                                                ? `Overdue by ${-left} day${left === -1 ? "" : "s"}`
                                                : left === 0
                                                  ? "Due today"
                                                  : `${left} day${left === 1 ? "" : "s"} left`}
                                        </small>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            )}
        </div>
    );
}
