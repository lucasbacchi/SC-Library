import { useEffect, useState } from "react";
import { sendEmailVerification, updateProfile } from "firebase/auth";
import { collection, doc, updateDoc } from "firebase/firestore";
import { useOutletContext } from "react-router";
import type { AccountPageContext } from "../AccountPage";
import { useApp } from "~/context/AppContext";

// Shows a 10-digit card number as "2 1711 00009", the same pattern as book barcodes. Anything else is shown as stored.
function formatCardNumber(value: unknown): string {
    const digits = String(value ?? "").replace(/\D/g, "");
    if (digits.length === 10) {
        return `${digits.slice(0, 1)} ${digits.slice(1, 5)} ${digits.slice(5)}`;
    }
    return digits;
}

export default function OverviewPage() {
    const { db } = useApp();
    const { user, authUser } = useOutletContext<AccountPageContext>();
    const [firstNameInput, setFirstNameInput] = useState("");
    const [lastNameInput, setLastNameInput] = useState("");
    const [saved, setSaved] = useState({ firstName: "", lastName: "" });
    const [cardNumber, setCardNumber] = useState("");
    const [loading, setLoading] = useState(true);
    const [editing, setEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    const trimmedFirst = firstNameInput.trim();
    const trimmedLast = lastNameInput.trim();
    const changed = trimmedFirst !== saved.firstName || trimmedLast !== saved.lastName;

    const USERS_COLLECTION = collection(db, "users");

    useEffect(() => {
        if (!user) return;
        setFirstNameInput(user.firstName ?? "");
        setLastNameInput(user.lastName ?? "");
        setSaved({ firstName: user.firstName ?? "", lastName: user.lastName ?? "" });
        setCardNumber(formatCardNumber(user.cardNumber));
        setLoading(false);
    }, [user]);

    // Unlock the name boxes.
    function handleEdit() {
        setMessage("");
        setError("");
        setEditing(true);
    }

    // Put back the saved names and lock the boxes again.
    function handleCancel() {
        setFirstNameInput(saved.firstName);
        setLastNameInput(saved.lastName);
        setMessage("");
        setError("");
        setEditing(false);
    }

    // Save first and last name. The rules don't allow changing uid, cardNumber or dateCreated, and we don't touch them.
    async function handleSave() {
        if (!user?.uid) return;
        setMessage("");
        setError("");
        if (!trimmedFirst || !trimmedLast) {
            setError("Please enter both your first and last name.");
            return;
        }
        setSaving(true);
        try {
            await updateDoc(doc(USERS_COLLECTION, user.uid), { firstName: trimmedFirst, lastName: trimmedLast });
            await updateProfile(authUser, { displayName: `${trimmedFirst} ${trimmedLast}` });
            setFirstNameInput(trimmedFirst);
            setLastNameInput(trimmedLast);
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
    async function handleEmailVerify() {
        if (!user) return;
        setMessage("");
        setError("");
        try {
            await sendEmailVerification(authUser);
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
                    value={firstNameInput}
                    onChange={(e) => setFirstNameInput(e.target.value)}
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
                    value={lastNameInput}
                    onChange={(e) => setLastNameInput(e.target.value)}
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
                            onClick={handleEmailVerify}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") handleEmailVerify();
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
