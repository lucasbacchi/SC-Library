import { NavLink } from "react-router";
import "../../css/admin.css";
import helpIcon from "../../img/help.svg";

export default function MainPage() {
    return (
        <div className="mx-8 my-6 flex flex-col gap-6">
            <div className="flex items-center justify-between pb-3 border-b border-gray-200">
                <h2 id="admin-dashboard-title" className="text-2xl font-bold m-0">
                    Admin Dashboard
                </h2>
                <NavLink id="help-icon" to="/admin/help" className="flex items-center text-(--teal) hover:opacity-80">
                    <img src={helpIcon} height="30px" width="30px" alt="Help" />
                </NavLink>
            </div>

            <div id="management-grid">
                <div className="mgmt" id="add-entry">
                    <h3>Add a New Entry</h3>
                    <div className="flex flex-col gap-3 my-auto">
                        <p className="m-0">Add using an ISBN Number:</p>
                        <div className="flex gap-2 justify-center items-center">
                            <input id="add-entry-isbn" placeholder="ISBN..." className="flex-1 min-w-0" />
                            <button id="add-entry-button">Add Entry</button>
                        </div>
                        <div className="text-sm font-bold text-gray-400 my-1">OR</div>
                        <p className="m-0">Add a blank entry:</p>
                        <button id="add-entry-without-isbn" tabIndex={0} className="self-center">
                            Create a Blank Entry
                        </button>
                    </div>
                </div>

                <div className="mgmt" id="stats">
                    <h3>Stats</h3>
                    <div className="flex flex-col gap-3 my-auto text-left w-full">
                        <div className="flex justify-between items-center py-1 border-b border-gray-100">
                            <h4 className="m-0 font-medium text-sm">Number of Books:</h4>
                            <span id="number-of-books" className="font-bold text-(--teal)">
                                ????
                            </span>
                        </div>
                        <div className="flex justify-between items-center py-1 border-b border-gray-100">
                            <h4 className="m-0 font-medium text-sm">Checked Out Books:</h4>
                            <span id="number-of-checked-out-books" className="font-bold text-(--teal)">
                                ??
                            </span>
                        </div>
                        <div className="flex justify-between items-center py-1 border-b border-gray-100">
                            <h4 className="m-0 font-medium text-sm">Number of Users:</h4>
                            <span id="number-of-users" className="font-bold text-(--teal)">
                                ??
                            </span>
                        </div>
                        <div className="flex justify-between items-center py-1 border-b border-gray-100">
                            <h4 className="m-0 font-medium text-sm">Logins in Past Month:</h4>
                            <span id="recent-logins" className="font-bold text-(--teal)">
                                ?
                            </span>
                        </div>
                    </div>
                </div>

                <div className="mgmt" id="edit-entry">
                    <h3>Edit Existing Entries</h3>
                    <div className="flex gap-2 justify-center items-center my-2">
                        <input id="edit-entry-input" placeholder="Search entries..." className="flex-1 min-w-0" />
                        <button id="edit-entry-search">Search</button>
                    </div>
                    <div id="edit-entry-search-results" className="flex-1"></div>
                </div>

                <div className="mgmt" id="checked-out">
                    <h3>Recent Checkouts</h3>
                    <div id="checked-out-books-container" className="flex-1"></div>
                </div>

                <div className="mgmt" id="report">
                    <h3>Reports</h3>
                    <div className="flex flex-col gap-2 my-auto text-left pl-2">
                        <p>
                            <NavLink id="circulation-report-link" to="/admin/report?type=circulation">
                                Circulation
                            </NavLink>
                        </p>
                        <p>
                            <NavLink id="purchNavLinkses-report-link" to="/admin/report?type=purchases">
                                New Purchases
                            </NavLink>
                        </p>
                        <p>
                            <NavLink id="removed-report-link" to="/admin/report?type=removed">
                                Removed Books
                            </NavLink>
                        </p>
                        <p>
                            <span id="view-missing-barcodes" tabIndex={0}>
                                View Missing Barcodes
                            </span>
                        </p>
                        <p>
                            <NavLink id="view-all-books" to="/admin/view?type=books">
                                View All Books
                            </NavLink>
                        </p>
                        <p>
                            <NavLink id="view-all-users" to="/admin/view?type=users">
                                View All Users
                            </NavLink>
                        </p>
                    </div>
                </div>

                <div className="mgmt" id="management">
                    <div className="flex flex-col gap-2 mb-3">
                        <h3>Database Management</h3>
                        <p>
                            <span id="import-link" tabIndex={0}>
                                Import
                            </span>
                        </p>
                        <input id="import-input" type="file" accept="application/json" className="hidden" />
                        <p>
                            <span id="export-link" tabIndex={0}>
                                Export
                            </span>
                        </p>
                    </div>
                    <div className="flex flex-col gap-2 pt-3 border-t border-gray-200">
                        <h3>Barcodes</h3>
                        <p>
                            <span id="barcode-link" tabIndex={0}>
                                Generate New Barcodes
                            </span>
                        </p>
                        <p>
                            <NavLink id="inventory-link" to="/admin/inventory">
                                Inventory
                            </NavLink>
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}
