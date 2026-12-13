import { useEffect, useState } from "react";
import { onAuthStateChanged, sendEmailVerification, updateProfile, type User } from "firebase/auth";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { auth, firestore } from "../../firebase";

// Shows a 10-digit card number as "2 1711 00009", the same pattern as book barcodes. Anything else is shown as stored.
function formatCardNumber(value: unknown): string {
    const digits = String(value ?? "").replace(/\D/g, "");
    if (digits.length === 10) {
        return `${digits.slice(0, 1)} ${digits.slice(1, 5)} ${digits.slice(5)}`;
    }
    return digits;
}

export default function OverviewPage() {
    const [user, setUser] = useState<User | null>(auth.currentUser);
    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [saved, setSaved] = useState({ firstName: "", lastName: "" });
    const [cardNumber, setCardNumber] = useState("");
    const [loading, setLoading] = useState(true);
    const [editing, setEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    // Keep track of who is logged in.
    useEffect(() => onAuthStateChanged(auth, setUser), []);

    // Load this person's profile from users/{uid}.
    useEffect(() => {
        if (!user) return;
        let cancelled = false;
        setLoading(true);
        getDoc(doc(firestore, "users", user.uid))
            .then((snap) => {
                if (cancelled) return;
                const data = snap.data() ?? {};
                const first = typeof data.firstName === "string" ? data.firstName : "";
                const last = typeof data.lastName === "string" ? data.lastName : "";
                setFirstName(first);
                setLastName(last);
                setSaved({ firstName: first, lastName: last });
                setCardNumber(formatCardNumber(data.cardNumber));
            })
            .catch((err) => {
                if (cancelled) return;
                console.error("Error loading profile:", err);
                setError("Your account details could not be loaded. Please try again later.");
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [user]);

    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();
    const changed = trimmedFirst !== saved.firstName || trimmedLast !== saved.lastName;

    // Unlock the name boxes.
    function handleEdit() {
        setMessage("");
        setError("");
        setEditing(true);
    }

    // Put back the saved names and lock the boxes again.
    function handleCancel() {
        setFirstName(saved.firstName);
        setLastName(saved.lastName);
        setMessage("");
        setError("");
        setEditing(false);
    }

    // Save first and last name. The rules don't allow changing uid, cardNumber or dateCreated, and we don't touch them.
    async function handleSave() {
        if (!user) return;
        setMessage("");
        setError("");
        if (!trimmedFirst || !trimmedLast) {
            setError("Please enter both your first and last name.");
            return;
        }
        setSaving(true);
        try {
            await updateDoc(doc(firestore, "users", user.uid), { firstName: trimmedFirst, lastName: trimmedLast });
            await updateProfile(user, { displayName: `${trimmedFirst} ${trimmedLast}` });
            setFirstName(trimmedFirst);
            setLastName(trimmedLast);
            setSaved({ firstName: trimmedFirst, lastName: trimmedLast });
            setEditing(false);
            setMessage("Your changes have been saved.");
        } catch (err) {
            console.error("Error saving profile:", err);
            setError("Your changes could not be saved. Please try again.");
        } finally {
            setSaving(false);
        }
    }

    // Send a verification email to the address they log in with.
    async function handleVerify() {
        if (!user) return;
        setMessage("");
        setError("");
        try {
            await sendEmailVerification(user);
            setMessage(`We sent a verification link to ${user.email}.`);
        } catch (err) {
            console.error("Error sending verification email:", err);
            setError("The verification email could not be sent. Please try again later.");
        }
    }

    // The account page frame already handles people who aren't logged in.
    if (!user) return null;

    const namesLocked = !editing || loading || saving;

    return (
        <>
            <div className="setting-section">
                <h6 className="setting-title">First Name</h6>
                <p className="setting-description"></p>
                <input
                    id="setting-first-name"
                    placeholder="Enter your First Name"
                    className="account-input"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    disabled={namesLocked}
                />
            </div>
            <div className="setting-section">
                <h6 className="setting-title">Last Name</h6>
                <p className="setting-description"></p>
                <input
                    id="setting-last-name"
                    placeholder="Enter your Last Name"
                    className="account-input"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    disabled={namesLocked}
                />
            </div>
            <div className="setting-section">
                <h6 className="setting-title">Your Email Address</h6>
                <p className="setting-description">This is your primary email address.</p>
                <input id="setting-email" className="account-input" value={user.email ?? ""} disabled={true} />
                {!user.emailVerified && (
                    <p id="email-verified" className="setting-description">
                        Your email address has NOT been verified! Click{" "}
                        <span
                            id="email-verified-link"
                            tabIndex={0}
                            role="button"
                            onClick={handleVerify}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") handleVerify();
                            }}
                        >
                            here
                        </span>{" "}
                        to verify it!
                    </p>
                )}
            </div>
            <div className="setting-section">
                <h6 className="setting-title">Your Library Card Number</h6>
                <p className="setting-description">
                    Behind the scenes, this is your library card number, but is not editable. Login with your email
                    address.
                </p>
                <input
                    id="setting-card-number"
                    placeholder={loading ? "Loading..." : ""}
                    className="account-input"
                    value={cardNumber}
                    disabled={true}
                />
            </div>
            <div className="setting-section">
                {editing ? (
                    <div className="account-button-row">
                        <button className="save-button" onClick={handleSave} disabled={saving || !changed}>
                            {saving ? "Saving..." : "Save Changes"}
                        </button>
                        <button className="save-button" onClick={handleCancel} disabled={saving}>
                            Cancel
                        </button>
                    </div>
                ) : (
                    <button className="save-button" onClick={handleEdit} disabled={loading}>
                        Edit
                    </button>
                )}
                {message && (
                    <p className="setting-description" role="status">
                        {message}
                    </p>
                )}
                {error && (
                    <p className="setting-description" role="alert" style={{ color: "#b3261e" }}>
                        {error}
                    </p>
                )}
            </div>
        </>
    );
}
