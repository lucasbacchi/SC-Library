import { logEvent } from "firebase/analytics";
import { sendEmailVerification, updateEmail } from "firebase/auth";
import {
    collection,
    doc,
    getDoc,
    getDocs,
    orderBy,
    query,
    updateDoc,
    where,
    type DocumentData
} from "firebase/firestore";
import { isAdminCheck, updateEmailinUI } from "./ajax";
import { apiFetch } from "~/api";
import { analytics, auth, firestore as db } from "~/firebase";
import { Book, User, type BookDocument } from "~/types/models";

export let bookDatabase: BookDocument[] | null = null;
export function setBookDatabase(newBookDatabase: BookDocument[] | null) {
    bookDatabase = newBookDatabase;
}

export let searchCache: Book[] | null = null;
export function setSearchCache(newSearchCache: Book[] | null) {
    searchCache = newSearchCache;
}

export let timeLastSearched: Date | null = null;
export function setTimeLastSearched(newTimeLastSearched: Date | null) {
    timeLastSearched = newTimeLastSearched;
}

// export const directory = [
//     "account/overview",
//     "account/notifications",
//     "account/checkouts",
//     "account/security",
//     "admin/barcode",
//     "admin/editEntry",
//     "admin/editUser",
//     "admin/help",
//     "admin/inventory",
//     "admin/main",
//     "admin/report",
//     "admin/view",
//     "404",
//     "about",
//     "account",
//     "advancedSearch",
//     "help",
//     "login",
//     "main",
//     "result",
//     "search",
//     "signup",
//     "sitemap"
// ];

/************
BEGIN SEARCH
*************/

/**
 * @description Searches the book database for books based on a query
 * @param {String} searchQuery The query to search
 * @param {Boolean} viewHidden Determines if the function returns hidden books
 * @returns {Promise<Array>} An array of results
 */
export function search(searchQuery: string, viewHidden = false) {
    return new Promise<Book[]>((resolve, reject) => {
        updateBookDatabase()
            .then(() => {
                resolve(performSearch(searchQuery, viewHidden));
            })
            .catch((error) => {
                reject(error);
            });
    });
}

/**
 * @description Gets the books from the database and saves them to the bookDatabase global variable.
 * @param {Boolean} forced Determines if the function should force an update of the book database, or if it is allowed to use the cached version. Defaults to false.
 * @returns {Promise<void>} A promise that resolves when the book database has been updated.
 */
export function updateBookDatabase(forced = false) {
    return new Promise<void>((resolve, reject) => {
        if (!db) {
            throw new Error("Database is not initialized.");
        }
        if (timeLastSearched == null || timeLastSearched.getTime() + 1000 * 60 * 15 < Date.now() || forced) {
            // It hasn't searched since the page loaded, or it's been 15 mins since last search
            setTimeLastSearched(new Date());
            getDocs(query(collection(db, "books"), where("order", ">=", 0), orderBy("order", "asc")))
                .then((querySnapshot) => {
                    setBookDatabase([]);
                    querySnapshot.forEach((doc) => {
                        if (!doc.exists()) {
                            throw new Error("Document does not exist: " + (doc as DocumentData).id);
                        }
                        const documentObject = {
                            books: [] as Book[],
                            order: doc.data().order
                        };
                        doc.data().books.forEach((book: Book) => {
                            documentObject.books.push(Book.createFromObject(book));
                        });
                        if (!bookDatabase) {
                            throw new Error("bookDatabase is not initialized.");
                        }
                        bookDatabase.push(documentObject);
                    });
                    if (!bookDatabase) {
                        throw new Error("bookDatabase is not initialized.");
                    }
                    setBookDatabase(bookDatabase);
                    resolve(undefined);
                })
                .catch((error) => {
                    reject(error);
                });
        } else {
            resolve(undefined);
        }
    });
}

// Constants for the search algorithm
const AUTHOR_WEIGHT = 5;
const ILLUSTRATOR_WEIGHT = 1;
const KEYWORDS_WEIGHT = 10;
const PUBLISHER_WEIGHT = 1;
const SUBJECT_WEIGHT = 5;
const SUBTITLE_WEIGHT = 3;
const TITLE_WEIGHT = 15;
const BARCODE_WEIGHT = 50;
const ISBN_WEIGHT = 50;

/**
 * @description Performs a search on the book database and returns the results. Also updates the search cache.
 * @param {String} searchQuery The query to search
 * @param {Boolean} viewHidden A boolean representing if the function should return hidden books
 * @returns {Promise<Array<Book>>} A Promise containing an array of Book results.
 */
function performSearch(searchQuery: string, viewHidden = false) {
    return new Promise<Book[]>((resolve, reject) => {
        // Remove all punctuation and make it lowercase and split it into an array
        const searchQueryArray = searchQuery
            .replace(/-/g, " ")
            .replace(/[.,/#!$%^&*;:{}=\-_`~()]/g, "")
            .toLowerCase()
            .split(" ");
        const scoresArray: { book: Book; score: number }[] = [];

        isAdminCheck()
            .then((isAdmin) => {
                if (!bookDatabase) {
                    throw new Error("bookDatabase is not initialized.");
                }
                bookDatabase.forEach((document: BookDocument) => {
                    // Iterate through each of the 10-ish docs
                    for (let i = 0; i < document.books.length; i++) {
                        // Iterate through each of the 100 books in each doc
                        const book = document.books[i];
                        if (!book) {
                            console.error("Book is undefined in document " + document.order + " at index " + i);
                            continue;
                        }
                        if (book.isDeleted || (book.isHidden && !viewHidden && !isAdmin)) {
                            console.log("Skipping book " + book.barcodeNumber + " because it is deleted or hidden.");
                            continue;
                        }
                        if (searchQuery == "") {
                            scoresArray.push({ book: book, score: Math.random() * 99 + 1 }); // puts the books in a random order so that it's not the same every time
                            continue;
                        }
                        let score = 0;
                        // Authors
                        for (let j = 0; j < book.authors.length; j++) {
                            const arr1 = (book.authors[j].firstName ?? "").replace(/-/g, " ").split(" ");
                            const arr2 = (book.authors[j].lastName ?? "").replace(/-/g, " ").split(" ");
                            const arr1Ratio = countInArray(arr1, searchQueryArray) / arr1.length;
                            score += arr1Ratio * AUTHOR_WEIGHT;
                            const arr2Ratio = countInArray(arr2, searchQueryArray) / arr2.length;
                            score += arr2Ratio * AUTHOR_WEIGHT;
                        }
                        // Barcode Number
                        const barcodeString = book.barcodeNumber?.toString() ?? "";
                        const barcodeRatio = countInArray([barcodeString], searchQueryArray, true);
                        score += barcodeRatio * BARCODE_WEIGHT;
                        // DDC?
                        // Number of Pages?
                        // Publish Date?
                        // Description? (as opposed to just keywords)
                        // Illustrators
                        for (let j = 0; j < book.illustrators.length; j++) {
                            const arr1 = (book.illustrators[j].firstName ?? "").replace(/-/g, " ").split(" ");
                            const arr2 = (book.illustrators[j].lastName ?? "").replace(/-/g, " ").split(" ");
                            const arr1Ratio = countInArray(arr1, searchQueryArray) / arr1.length;
                            score += arr1Ratio * ILLUSTRATOR_WEIGHT;
                            const arr2Ratio = countInArray(arr2, searchQueryArray) / arr2.length;
                            score += arr2Ratio * ILLUSTRATOR_WEIGHT;
                        }
                        // ISBN 10 and ISBN 13
                        const compactQuery = searchQuery.replace(ISBN_SEPARATORS_REGEX, "").toLowerCase();
                        const isbn10String = (book.isbn10?.toString() ?? "")
                            .replace(ISBN_SEPARATORS_REGEX, "")
                            .toLowerCase();
                        const isbn13String = (book.isbn13?.toString() ?? "")
                            .replace(ISBN_SEPARATORS_REGEX, "")
                            .toLowerCase();
                        const isbnTokens = [isbn10String, isbn13String].filter(Boolean);
                        let ISBNRatio = countInArray(isbnTokens, searchQueryArray, true);
                        if (ISBNRatio === 0 && compactQuery && isbnTokens.includes(compactQuery)) {
                            ISBNRatio = 1;
                        }
                        score += ISBNRatio * ISBN_WEIGHT;
                        // Keywords
                        if (book.keywords && book.keywords.length != 0) {
                            const keywordsRatio =
                                countInArray(book.keywords, searchQueryArray) / (book.keywords.length * 0.1);
                            score += keywordsRatio * KEYWORDS_WEIGHT;
                        }
                        // Publishers
                        if (book.publishers && book.publishers.length != 0) {
                            for (let j = 0; j < book.publishers.length; j++) {
                                const arr = book.publishers[j].replace(/-/g, " ").split(" ");
                                score += countInArray(arr, searchQueryArray) * PUBLISHER_WEIGHT;
                            }
                        }
                        // Subjects
                        if (book.subjects && book.subjects.length != 0) {
                            for (let k = 0; k < book.subjects.length; k++) {
                                const arr = book.subjects[k].replace(/-/g, " ").split(" ");
                                score += countInArray(arr, searchQueryArray) * SUBJECT_WEIGHT;
                            }
                        }
                        // Subtitle
                        const subtitleString = book.subtitle?.replace(/-/g, " ").split(" ") ?? [];
                        score += countInArray(subtitleString, searchQueryArray) * SUBTITLE_WEIGHT;
                        // Title
                        const titleString = book.title?.replace(/-/g, " ").split(" ") ?? [];
                        score += countInArray(titleString, searchQueryArray) * TITLE_WEIGHT;
                        scoresArray.push({ book: book, score: score });
                    }
                });

                // Sort the array by score
                scoresArray.sort((a: { book: Book; score: number }, b: { book: Book; score: number }) => {
                    return b.score - a.score;
                });

                const returnArray: Book[] = [];
                scoresArray.forEach((item: { book: Book; score: number }) => {
                    if (item.score < 1) {
                        return;
                    }
                    if (isNaN(item.score)) {
                        console.error("A score for one of the books is NaN. Look into that.");
                        return;
                    }
                    returnArray.push(item.book);
                });

                if (!analytics) {
                    console.error("Analytics is not initialized.");
                    return;
                }
                logEvent(analytics, "search", {
                    search_term: searchQuery,
                    viewHidden: viewHidden
                });

                setSearchCache(returnArray);
                resolve(returnArray);
            })
            .catch((error) => {
                reject(new Error("Error in isAdminCheck or search: " + error));
            });
    });
}

/**
 * @description Counts the number of times that the items in an array occur in a second array.
 * @param {Array<String>} arr The array to search through
 * @param {Array<String>} searchQueryArray The array of items to search for
 * @param {Boolean} strict A boolean representing if the search should be strict. If true, the search will require strict equality, if false, the search will use searchCompare(). Defaults to false.
 * @returns {Number} The number of times that the items in searchQueryArray occur in arr.
 */
function countInArray(arr: string[], searchQueryArray: string[], strict = false) {
    let count = 0;
    for (let i = 0; i < arr.length; i++) {
        if (strict) {
            if (searchQueryArray.includes(arr[i])) {
                count++;
            }
        } else {
            for (let j = 0; j < searchQueryArray.length; j++) {
                count += searchCompare(arr[i], searchQueryArray[j]);
            }
        }
    }
    return count;
}

/**
 * @description Compares two strings and returns a number between 0 and 1 representing how similar the two strings are. Calls distance() to do the calculations.
 * @param {String} a The first string to compare
 * @param {String} b The second string to compare
 * @returns {Number} A number between 0 and 1 representing how similar the two strings are. 0 is not similar at all, 1 is identical.
 */
function searchCompare(a: string, b: string) {
    a = a.toString();
    b = b.toString();
    const max = Math.max(a.length, b.length);
    if (max == 0) {
        return 0;
    }
    const similarity = (max - distance(a.toLowerCase(), b.toLowerCase())) / max;
    // This threshold seems pretty good, it prevents things from showing up if they share one or two letters.
    if (similarity < 0.7) {
        return 0;
    } else {
        return similarity;
    }
}

/**
 * @description Calculates the Damerau-Levenshtein distance between two strings.
 * @param {String} source The first string to compare
 * @param {String} target The second string to compare
 * @returns {Number} The Damerau-Levenshtein distance between the two strings
 * @author Isaac Sukin
 * @link Source: https://gist.github.com/IceCreamYou/8396172
 */
function distance(source: string, target: string) {
    if (!source) {
        return target ? target.length : 0;
    } else if (!target) {
        return source.length;
    }

    const m = source.length,
        n = target.length,
        INF = m + n,
        score = new Array(m + 2),
        sd = {};
    for (let i = 0; i < m + 2; i++) {
        score[i] = new Array(n + 2);
    }
    score[0][0] = INF;
    for (let i = 0; i <= m; i++) {
        score[i + 1][1] = i;
        score[i + 1][0] = INF;
        (sd as Record<string, number>)[source[i]] = 0;
    }
    for (let j = 0; j <= n; j++) {
        score[1][j + 1] = j;
        score[0][j + 1] = INF;
        (sd as Record<string, number>)[target[j]] = 0;
    }

    for (let i = 1; i <= m; i++) {
        let DB = 0;
        for (let j = 1; j <= n; j++) {
            const i1 = (sd as Record<string, number>)[target[j - 1]],
                j1 = DB;
            if (source[i - 1] === target[j - 1]) {
                score[i + 1][j + 1] = score[i][j];
                DB = j;
            } else {
                score[i + 1][j + 1] = Math.min(score[i][j], Math.min(score[i + 1][j], score[i][j + 1])) + 1;
            }
            score[i + 1][j + 1] = Math.min(
                score[i + 1][j + 1],
                score[i1] ? score[i1][j1] + (i - i1 - 1) + 1 + (j - j1 - 1) : Infinity
            );
        }
        (sd as Record<string, number>)[source[i - 1]] = i;
    }
    return score[m + 1][n + 1];
}

/**********
END SEARCH
BEGIN UTILS
***********/

/**
 * @description Formats a date object into a string.
 * @param {Date} date The date object to format.
 * @returns {String} The formatted date string.
 */
export function formatDate(date: Date) {
    if (!date) {
        return "N/A";
    }
    return date.toLocaleString("en-US");
}

/**
 * @description Searches through a string for a value and returns the value that follows it using the formatting of a URL query.
 * @param {String} string The string of text to search through
 * @param {String} key The name of the value that you are searching for
 * @param {Boolean} mightReturnEmpty Could the key be missing from the URL? If true, the function will not log a warning if the key is not found. Defaults to false.
 * @returns {String} The value from string that matches key
 */
export function findURLValue(string: string, key: string, mightReturnEmpty = false) {
    let value;
    const keyNameIsNotComplete = string.indexOf("?" + key + "=") < 0 && string.indexOf("&" + key + "=") < 0;
    if (string.indexOf(key) < 0 || keyNameIsNotComplete || key == "") {
        if (!mightReturnEmpty) {
            console.warn('The key ("' + key + '") could not be found in the URL.');
        }
        return "";
    }

    const position = string.indexOf(key);
    if (string.substring(position).indexOf("&") > -1) {
        value = string.substring(string.indexOf("=", position) + 1, string.indexOf("&", position));
    } else {
        value = string.substring(string.indexOf("=", position) + 1);
    }

    return decodeURI(value);
}

/**
 * @description Sets the value of a parameter in the URL. If the parameter already exists, it will be replaced.
 * @param {String} param The parameter to set
 * @param {String} value The value to set the parameter to
 * @param {Boolean} append A boolean representing if the existing queries should be kept. Defaults to true.
 */
export function setURLValue(param: string, value: string, append = true) {
    // Get everything after the host
    const string = decodeURI(window.location.href.slice(window.location.href.indexOf(window.location.pathname) + 1));
    let answer = "";
    // does param already exist?
    if (append && string.indexOf("?") != -1) {
        const paramAlreadyExists = string.indexOf("?" + param + "=") >= 0 || string.indexOf("&" + param + "=") > 0;
        if (paramAlreadyExists) {
            // Edit it and return it.
            if (string.indexOf("?" + param + "=") >= 0) {
                answer = string.substring(0, string.indexOf("=") + 1);
                answer = answer + value;
                if (answer.indexOf("&") >= 0) {
                    answer += string.substring(answer.indexOf("&"), string.length);
                }
            } else if (string.indexOf("&" + param + "=") > 0) {
                answer = string.substring(0, string.indexOf("=", string.indexOf("&" + param + "=")) + 1);
                answer = answer + value;
                if (string.indexOf("&", string.indexOf(param + "=")) >= 0) {
                    answer += string.substring(string.indexOf("&"), string.length);
                }
            }
        } else {
            answer = string + "&" + param + "=" + value;
        }
    } else {
        answer = string + "?" + param + "=" + value;
    }

    // If the URL is different, push it to the history
    // if (!historyManager) {
    //     console.error("historyManager is not initialized.");
    //     return;
    // }
    // if (historyManager.get().name != "/" + answer) {
    //     historyManager.push(encodeURI(answer));
    // }
}

/**
 * @description Removes a parameter from the URL
 * @param {String} param The parameter to remove
 * @param {Boolean} mightReturnEmpty Could the key already be missing from the URL? If true, the function will not log a warning if the key is not found. Defaults to false.
 */
export function removeURLValue(param: string, mightReturnEmpty = false) {
    // Get everything after the "?" (query, hash, etc.)
    const string = decodeURI(window.location.href.slice(window.location.href.indexOf("?")));
    let answer = "";
    if (string.indexOf(param) < 0) {
        if (!mightReturnEmpty) {
            console.warn(
                'The key ("' + param + '") could not be be removed from the URL because it could not be found.'
            );
        }
        return;
    }
    if (string.indexOf("?" + param + "=") >= 0) {
        // If the parameter is the first one
        if (string.indexOf("&", string.indexOf("?")) >= 0) {
            // If there are more parameters after it
            answer = "?" + string.substring(string.indexOf("&"), string.length);
        } else {
            // If there are no more parameters after it
            answer = "";
        }
    } else if (string.indexOf("&" + param + "=") > 0) {
        // If the parameter is not the first one
        if (string.indexOf("&", string.indexOf(param + "=")) >= 0) {
            // If there are more parameters after it
            answer = string.substring(0, string.indexOf("&" + param));
            answer += string.substring(string.indexOf("&", string.indexOf(param + "=")), string.length);
        } else {
            // If there are no more parameters after it
            answer = string.substring(0, string.indexOf("&" + param));
        }
    }

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    answer = window.location.pathname + answer;
    // If the URL is different, push it to the history
    // if (!historyManager) {
    //     console.error("historyManager is not initialized.");
    //     return;
    // }
    // if (historyManager.get().name != "/" + answer) {
    //     historyManager.push(encodeURI(answer));
    // }
}

const entityMap = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
    "/": "&#x2F;",
    "`": "&#x60;",
    "=": "&#x3D;"
};

/**
 * @description Encodes HTML characters to prevent XSS attacks.
 * @param {String} string the string to encode
 * @returns {String} the encoded string
 */
export function encodeHTML(string: string) {
    return String(string).replace(/[&<>"'`=/]/g, (s) => {
        return (entityMap as Record<string, string>)[s];
    });
}

/**
 * @description Creates an onclick listener as well as a keyboard accessable listener (for the enter key) for an element that will call a function with the specified arguments.
 * @param {JQuery} element The element (or elements) to add the listener to
 * @param {Function} func The callback function to call when the element is clicked or the enter key is pressed
 * @param {...any} args Any arguments to pass to the callback function
 */
export function createOnClick(element: Element | null, func: (...args: unknown[]) => void, ...args: unknown[]) {
    if (!element) {
        console.error("Element is null");
        return;
    }
    // Handle regular click
    element.addEventListener("click", () => {
        func(...args);
    });

    // Handle enter key
    element.addEventListener("keydown", (event) => {
        if ((event as KeyboardEvent).key == "Enter") {
            func(...args);
        }
    });

    // Handle Keyboard slection
    element.setAttribute("tabindex", "0");
}

/**
 * @description Attempts to go back to the previous page, but if there is no history, it will go to the specified path.
 * @param {String} path the path to go to if there is no history to go back to
 */
// export function softBack(path = "") {
//     // If we can go back without refreshing the page, do so, otherwise, send us home.
//     if (!historyManager) {
//         console.error("historyManager is not initialized.");
//         return;
//     }
//     if (historyManager.currentIndex > 0) {
//         window.history.back();
//     } else {
//         goToPage(path);
//     }
// }

/**
 * @description Smoothly scrolls to a location on the page.
 * @param {Number} location the location (in pixels from the top) to scroll to on the page.
 * @param {Number} time the amount of time (in milliseconds) to take to scroll to the location. Defaults to 600.
 */
export function windowScroll(location: number, time = 600) {
    setIgnoreScroll(true);
    document.documentElement.style.scrollBehavior = "auto";
    window.scrollTo({ top: location, behavior: "smooth" });
    setTimeout(() => {
        document.documentElement.style.scrollBehavior = "smooth";
        setIgnoreScroll(false);
        // updateScrollPosition();
    }, time);
}

/**
 * @description sets up a container to have rate limits for the execution of a function
 */
export class Throttle {
    static count = 0;
    private readonly fn: () => void;
    private readonly delay: number;
    private timer: ReturnType<typeof setTimeout> | null = null;
    private resetTimer: ReturnType<typeof setTimeout> | null = null;
    private wait = false;
    readonly count: number;

    /**
     * @param {Function} fn the funciton that will be called after the delay (no delay for the first call)
     * @param {Number} delay an integer representing the number of milliseconds to wait before calling the function again
     */
    constructor(fn: () => void, delay: number) {
        this.fn = fn;
        this.delay = delay;
        this.count = Throttle.count;
        Throttle.count++;
    }

    /**
     * @description sets up a funciton that rate limits the execution of a function.
     * @returns {Function} a function that will call the function passed to it after the delay
     */
    get(): () => void {
        return () => {
            if (this.resetTimer !== null) {
                clearTimeout(this.resetTimer);
            }
            if (!this.timer) {
                if (!this.wait) {
                    this.wait = true;
                    this.fn();
                }
                this.timer = setTimeout(() => {
                    this.fn();
                    this.resetTimer = setTimeout(() => {
                        this.wait = false;
                    }, this.delay);
                    this.timer = null;
                }, this.delay);
            }
        };
    }
}

/**
 * @global
 * @type {Boolean}
 * @description The global variable ignoreScroll which determines whether or not to update the scroll position in the history stack
 */
export let ignoreScroll = false;

/**
 * @global
 * @param {Boolean} newIgnoreScroll The ignoreScroll value to set
 * @description Sets the global variable ignoreScroll to the new ignoreScroll value.
 */
export function setIgnoreScroll(newIgnoreScroll: boolean) {
    ignoreScroll = newIgnoreScroll;
}

/**
 * @description Updates the scroll position in the history stack
 */
// export const updateScrollPosition = new Throttle(() => {
//     if (ignoreScroll) {
//         return;
//     }
//     if (!historyManager) {
//         console.error("historyManager is not initialized.");
//         return;
//     }
//     const scrollPosition = document.documentElement.scrollTop || document.body.scrollTop;
//     const historyPage = historyManager.get(0);
//     let customData = historyPage?.customData;
//     if (!customData) {
//         customData = {};
//     }
//     (customData as Record<string, unknown>)["scrollRestoration"] = scrollPosition;
//     historyManager.update(null, customData);
// }, 200).get();

/**
 * @description Sends an email using the email service by adding a document to the mail collection in the database.
 * @param {String|Array<String>} to The email address(es) to send the email to
 * @param {String} subject The subject of the email
 * @param {String} text The plaintext content of the email
 * @param {String} html The HTML content of the email
 * @param {String|Array<String>} cc The email address(es) to cc
 * @param {String|Array<String>} bcc The email address(es) to bcc
 * @param {String} from The email address to send the email from
 * @param {String} replyTo The email address that will be listed as reply-to
 * @param {Object} headers An opject containing custom email headers
 * @param {Array<Object>} attachments An array of objects containing the attachments to send. See https://nodemailer.com/message/attachments/ for more information.
 */
export async function sendEmail(
    to: string | string[],
    subject: string,
    text: string | undefined = undefined,
    html: string | undefined = undefined,
    cc: string | string[] | undefined = undefined,
    bcc: string | string[] | undefined = undefined,
    from: string | undefined = undefined,
    replyTo: string | undefined = undefined,
    headers: Record<string, unknown> | undefined = undefined,
    attachments: Array<Record<string, unknown>> | undefined = undefined
): Promise<void> {
    if (!to || !subject || (!text && !html)) {
        throw new Error("Missing required parameters");
    }

    if (!auth || !auth.currentUser) {
        throw new Error("A signed-in user is required");
    }

    const response = await apiFetch("/mail/send", {
        method: "POST",
        requireAuth: true,
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ to, subject, text, html, cc, bcc, from, replyTo, headers, attachments })
    });
    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || "Email delivery failed.");
    }
}

/**
 * @description Sets an event listener for the window's beforeunload event that will call the checkForChanges function and display a confirmation dialog if there are changes.
 * @param {Function} checkForChanges A function that returns true if there are changes that need to be saved.
 * @param {...any} args Any arguments to pass to the checkForChanges function
 */
export function setupWindowBeforeUnload(checkForChanges: (...args: unknown[]) => boolean, ...args: unknown[]) {
    window.addEventListener("beforeunload", (event) => {
        if (checkForChanges(...args) && !confirm("You have unsaved changes. Are you sure you want to leave?")) {
            event.preventDefault();
        } else {
            window.removeEventListener("beforeunload", () => {});
        }
    });
}

/**********
END UTILS
BEGIN BUILD BOOK BOX
***********/

/**
 * @description Builds a book box out of HTML for a book object.
 * @param {Object<Book>} obj The Book object that is going to be created
 * @param {String} page The page this book box will be displayed on
 * @param {Number} num The number of days that the book is due in
 * @returns An HTMLDivElement with the book information
 */
export function buildBookBox(obj: Book, page: string, num = 0) {
    const a = document.createElement("a");
    const div = document.createElement("div");
    a.appendChild(div);
    switch (page) {
        case "view":
        case "search":
            div.classList.add("result-listing");
            break;
        case "account":
            div.classList.add("book-layout");

        default:
            div.classList.add("book");
    }
    const div1 = document.createElement("div");
    const div2 = document.createElement("div");
    div.appendChild(div1);
    div.appendChild(div2);
    const img = document.createElement("img");
    img.classList.add("bookimage");
    if (page == "edit-entry") {
        img.classList.add("edit-entry-book-image");
    }
    if (obj.iconImageLink) {
        img.src = obj.iconImageLink;
    } else if (obj.thumbnailImageLink) {
        img.src = obj.thumbnailImageLink;
    } else if (obj.coverImageLink) {
        img.src = obj.coverImageLink;
    } else {
        if (obj.medium == "av") {
            img.src = "../img/av-image.png";
        } else {
            img.src = "../img/default-book.png";
        }
    }
    img.onload = () => {
        div.style.opacity = "1";
    };
    img.onerror = () => {
        img.src = "../img/default-book.png";
        img.onerror = null;
    };
    div1.appendChild(img);
    const b = document.createElement("b");
    const title = document.createElement("p");
    title.classList.add("title");
    title.appendChild(document.createTextNode(obj.title ?? "Untitled"));
    const author = document.createElement("p");
    author.classList.add("author");
    let authorString = "";
    for (let i = 0; i < obj.authors.length; i++) {
        if (i == 1) {
            authorString += " & ";
        }
        authorString += obj.authors[i].lastName + ", " + obj.authors[i].firstName;
    }
    if (authorString == ", ") {
        authorString = "";
    }
    author.appendChild(document.createTextNode(authorString));
    b.appendChild(title);
    div2.appendChild(b);
    div2.appendChild(author);
    div2.classList.add("basic-info");
    if (page == "edit-entry" || page == "view") {
        a.href = "/admin/editEntry?new=false&id=" + obj.barcodeNumber;
        if (obj.isDeleted) {
            div.classList.add("deleted");
        }
        const barcode = document.createElement("p");
        barcode.classList.add("barcode");
        barcode.innerHTML = "Barcode: " + obj.barcodeNumber;
        div2.appendChild(barcode);
    } else {
        a.href = "result?id=" + obj.barcodeNumber;
    }
    if (page == "account") {
        let frontstr = "",
            boldstr = "" + num,
            backstr = "";
        if (num < 0) {
            boldstr = "Overdue";
        } else if (num == 0) {
            frontstr = "Due ";
            boldstr = "today";
        } else if (num > 0) {
            frontstr = "Due in ";
            backstr = " day";
        }
        if (num > 1) {
            backstr += "s";
        }
        const due = document.createElement("p");
        due.classList.add("due-date");
        due.appendChild(document.createTextNode(frontstr));
        const bold = document.createElement("b");
        bold.appendChild(document.createTextNode(boldstr));
        due.appendChild(bold);
        due.appendChild(document.createTextNode(backstr));
        div2.appendChild(due);
    }
    if ((page == "search" && num > 0) || page == "view") {
        div.id = "result-number-" + num;
        const number = document.createElement("div");
        number.classList.add("result-number");
        if (page == "search") {
            number.appendChild(document.createTextNode(num + "."));
        } else if (page == "view") {
            if (!obj.barcodeNumber || obj.barcodeNumber < 1171100000 || obj.barcodeNumber > 1171199999) {
                throw new Error("Barcode number is out of range: " + obj.barcodeNumber);
            }
            number.appendChild(document.createTextNode((obj.barcodeNumber % 1171100000) + "."));
        }
        div.appendChild(number);
        const medium = document.createElement("p");
        medium.classList.add("medium");
        let mediumString = "";
        switch (obj.medium) {
            case "paperback":
                mediumString = "Paperback";
                break;
            case "hardcover":
                mediumString = "Hardcover";
                break;
            case "av":
                mediumString = "Audio/Visual";
        }
        medium.appendChild(document.createTextNode(mediumString));
        div2.appendChild(medium);
        const audience = document.createElement("p");
        audience.classList.add("audience");
        let audienceString = obj.audience?.toString() ?? "";
        if (audienceString == "None") {
            audienceString = "";
        }
        audience.appendChild(document.createTextNode(audienceString));
        div2.appendChild(audience);
        const div3 = document.createElement("div");
        div3.classList.add("advanced-info");
        div.appendChild(div3);
        const subjects = document.createElement("p");
        subjects.classList.add("subjects");
        subjects.appendChild(document.createTextNode("Subjects: " + listSubjects(obj.subjects ?? [])));
        div3.appendChild(subjects);
        const description = document.createElement("p");
        description.classList.add("description");
        description.appendChild(
            document.createTextNode(shortenDescription(obj.description ?? "No description available."))
        );
        div3.appendChild(description);
    }
    isAdminCheck().then((isAdmin) => {
        if (isAdmin) {
            const a = document.createElement("a");
            a.classList.add("icon-link");
            const span = document.createElement("span");
            a.appendChild(span);
            span.classList.add("icon", "material-symbols-outlined");
            if (page == "edit-entry") {
                span.innerText = "description";
                a.href = "/result?id=" + obj.barcodeNumber;
            } else {
                span.innerText = "edit";
                a.href = "/admin/editEntry?new=false&id=" + obj.barcodeNumber;
            }
            div.appendChild(a);
        }
    });
    return a;
}

/**
 * @description A helper function to turn an array of subjects into a string.
 * @param {Array<String>} subj The array of subjects
 * @returns {String} The string of subjects
 */
function listSubjects(subj: string[]) {
    let str = "";
    for (let i = 0; i < subj.length; i++) {
        str += subj[i] + "; ";
    }
    return str.substring(0, str.length - 2);
}

/**
 * @description A helper function to shorten a description to a reasonable length.
 * @param {String} desc The description to shorten
 * @returns {String} The shortened description (including "..." at the end)
 */
function shortenDescription(desc: string) {
    const MIN_LEN = 300;
    const cutoff = desc.slice(MIN_LEN).search(/\.\s/g);
    //desc.replace("\n", "<br>");
    if (desc.length <= cutoff || cutoff == -1) {
        return desc;
    } else {
        return desc.substring(0, cutoff + MIN_LEN) + ". ...";
    }
}

/**********
END BUILD BOOK BOX
BEGIN GET DATABASE INFO
***********/

/**
 * @description Gets a book from the database using its barcode number.
 * @param {number} barcodeNumber 1171100000 through 1171199999
 * @param {boolean} forced If true, the local copy of the database will be updated before searching for the book.
 * @returns {Promise<Book>|Promise<number>} On success, a Book object containing the book's information. On failure, the barcode number.
 */
export function getBookFromBarcode(barcodeNumber: number | string, forced = false) {
    return new Promise<Book | number>((resolve, reject) => {
        if (typeof barcodeNumber === "string") {
            barcodeNumber = parseInt(barcodeNumber);
        }
        if (barcodeNumber < 1171100000 || barcodeNumber > 1171199999) {
            reject(barcodeNumber);
            return;
        }

        updateBookDatabase(forced)
            .then(() => {
                if (typeof barcodeNumber === "string") {
                    barcodeNumber = parseInt(barcodeNumber);
                }
                const documentNumber = Math.floor(barcodeNumber / 100) % 1000;
                const bookNumber = barcodeNumber % 100;
                if (!bookDatabase) {
                    reject("The book database is not initialized.");
                    return;
                }
                if (bookDatabase[documentNumber] && bookDatabase[documentNumber].books[bookNumber]) {
                    resolve(bookDatabase[documentNumber].books[bookNumber]);
                } else {
                    reject(barcodeNumber);
                }
            })
            .catch((error) => {
                console.error(error);
                reject("An error occurred when searching for barcode " + barcodeNumber);
            });
    });
}

/**
 * @description Gets a user's information from the database based on their barcode number, converts it to a User object, and returns it.
 * @param {String} barcode The barcode number of the user to get from the database.
 * @returns {User} The user object that was retrieved from the database.
 */
export function getUserFromBarcode(barcode: string) {
    return new Promise<User>((resolve, reject) => {
        if (!db) {
            reject("The database is not initialized.");
            return;
        }
        getDocs(query(collection(db, "users"), where("cardNumber", "==", barcode)))
            .then((querySnapshot) => {
                if (querySnapshot.size == 0) {
                    reject("No user found with barcode number " + barcode);
                    return;
                }
                if (querySnapshot.size > 1) {
                    reject("Multiple users found with barcode number " + barcode);
                    return;
                }
                const user = User.createFromObject(querySnapshot.docs[0].data());
                resolve(user);
            })
            .catch((error) => {
                reject(error);
            });
    });
}

/**
 * @description Gets a user's information from the database. If no uid is provided, the current user's uid is used.
 * @param {String} uid The uid of the user to get information for. If no uid is provided, the current user's uid is used.
 * @returns {Promise<User>} The user object from the database
 */
export function getUser(uid: string | null = null) {
    return new Promise<User>((resolve, reject) => {
        if (!uid) {
            if (!auth || !auth.currentUser) {
                reject("No user is currently signed in.");
                return;
            }
            uid = auth.currentUser.uid;
        }

        // Get the stored data from the database
        if (!db) {
            reject("The database is not initialized.");
            return;
        }
        getDoc(doc(db, "users", uid))
            .then((docSnap) => {
                if (!docSnap.exists()) {
                    throw new Error("The user document could not be found.");
                }

                const user = User.createFromObject(docSnap.data());
                resolve(user);
            })
            .catch((error) => {
                reject(new Error("Failed to get the database file for this user: " + error));
            });
    });
}

/**********
END GET DATABASE INFO
BEGIN ADD BARCODE SPACING
***********/

/**
 * @description Adds spaces to a barcode to make it easier to read.
 * @param {String|Number} barcode The (unspaced) barcode
 * @returns {String} The barcode with spaces added
 */
export function addBarcodeSpacing(barcode: string): string {
    barcode = barcode.toString();
    if (barcode.length != 10) {
        console.warn("The barcode is not 10 digits long");
        return "";
    }
    let str = "";
    for (let i = 0; i < barcode.length; i++) {
        str += barcode.charAt(i);
        if (i == 0 || i == 4) {
            str += " ";
        }
    }
    return str;
}

/**********
END ADD BARCODE SPACING
BEGIN ISBN UTILS
***********/

const ISBN_SEPARATORS_REGEX = /[-\u2010-\u2015\u2212\s]/g;

/**
 * Strips formatting separators from a string ISBN or converts a positive safe-integer
 * ISBN to its string representation (restoring leading zeros for ISBN-10 values).
 */
function cleanRawISBN(rawISBN: string | number, expectedLength?: 10 | 13): string | null {
    if (typeof rawISBN === "number") {
        if (!Number.isSafeInteger(rawISBN) || rawISBN <= 0) {
            return null;
        }
        const str = rawISBN.toString();
        if (str.length <= 10 && expectedLength !== 13) {
            return str.padStart(10, "0");
        }
        return str;
    }

    if (typeof rawISBN === "string") {
        return rawISBN.replace(ISBN_SEPARATORS_REGEX, "").toUpperCase();
    }

    return null;
}

/**
 * Calculates the ISBN check digit for a 9-digit ISBN-10 body or a 12-digit ISBN-13 body (978/979).
 */
export function calculateISBNCheckDigit(num: number | string): string | undefined {
    let clean: string;
    if (typeof num === "number") {
        if (!Number.isSafeInteger(num) || num < 0) {
            return undefined;
        }
        clean = num.toString();
    } else if (typeof num === "string") {
        clean = num.replace(ISBN_SEPARATORS_REGEX, "").toUpperCase();
    } else {
        return undefined;
    }

    if (clean.length === 13 || clean.length === 10) {
        console.warn("The ISBN number already has a check digit");
        return undefined;
    }

    if (clean.length === 12) {
        if (!/^(978|979)\d{9}$/.test(clean)) {
            return undefined;
        }
        let total = 0;
        for (let i = 0; i < 12; i++) {
            const digit = Number(clean[i]);
            total += i % 2 === 0 ? digit : digit * 3;
        }
        return ((10 - (total % 10)) % 10).toString();
    }

    if (clean.length === 9) {
        if (!/^\d{9}$/.test(clean)) {
            return undefined;
        }
        let total = 0;
        for (let i = 0; i < 9; i++) {
            total += Number(clean[i]) * (10 - i);
        }
        const answer = (11 - (total % 11)) % 11;
        return answer === 10 ? "X" : answer.toString();
    }

    return undefined;
}

/**
 * Normalizes and validates an ISBN-10 or ISBN-13 (including 978 and 979 prefixes).
 * Returns the canonical uppercase string without separators, or null if invalid.
 */
export function normalizeISBN(rawISBN: string | number, expectedLength?: 10 | 13): string | null {
    const clean = cleanRawISBN(rawISBN, expectedLength);
    if (!clean) {
        return null;
    }

    if (expectedLength != null && clean.length !== expectedLength) {
        return null;
    }

    if (clean.length === 10) {
        if (!/^\d{9}[\dX]$/.test(clean)) {
            return null;
        }
        return calculateISBNCheckDigit(clean.slice(0, 9)) === clean[9] ? clean : null;
    }

    if (clean.length === 13) {
        if (!/^(978|979)\d{10}$/.test(clean)) {
            return null;
        }
        return calculateISBNCheckDigit(clean.slice(0, 12)) === clean[12] ? clean : null;
    }

    return null;
}

/**
 * Verifies that an ISBN-10 or ISBN-13 (978 or 979) is syntactically valid and has a valid check digit.
 */
export function verifyISBN(rawISBN: string | number, expectedLength?: 10 | 13): boolean {
    return normalizeISBN(rawISBN, expectedLength) !== null;
}

/**
 * Converts a valid ISBN-10 to its equivalent 978-prefixed ISBN-13, or returns null if invalid.
 */
export function convertISBN10To13(rawISBN: string | number): string | null {
    const clean10 = normalizeISBN(rawISBN, 10);
    if (!clean10) {
        return null;
    }
    const body13 = "978" + clean10.slice(0, 9);
    const checkDigit = calculateISBNCheckDigit(body13);
    return checkDigit !== undefined ? body13 + checkDigit : null;
}

/**
 * Converts a valid 978-prefixed ISBN-13 to its equivalent ISBN-10.
 * Returns null if the input is invalid or starts with 979 (which has no ISBN-10 equivalent).
 */
export function convertISBN13To10(rawISBN: string | number): string | null {
    const clean13 = normalizeISBN(rawISBN, 13);
    if (!clean13 || !clean13.startsWith("978")) {
        return null;
    }
    const body10 = clean13.slice(3, 12);
    const checkDigit = calculateISBNCheckDigit(body10);
    return checkDigit !== undefined ? body10 + checkDigit : null;
}

/**
 * Switches a valid ISBN between 10-digit and 13-digit formats.
 * Returns null if the ISBN is invalid or is a 979-prefixed ISBN-13 (which cannot be converted to ISBN-10).
 */
export function switchISBNformats(rawISBN: string | number): string | null {
    const clean = normalizeISBN(rawISBN);
    if (!clean) {
        return null;
    }
    return clean.length === 10 ? convertISBN10To13(clean) : convertISBN13To10(clean);
}

/**
 * Checks whether two valid ISBNs refer to the same book identifier (either identical or 10/13 equivalents).
 */
export function areEquivalentISBNs(isbnA: string | number, isbnB: string | number): boolean {
    const normA = normalizeISBN(isbnA);
    const normB = normalizeISBN(isbnB);
    if (!normA || !normB) {
        return false;
    }
    if (normA === normB) {
        return true;
    }
    if (normA.length === 10 && normB.length === 13) {
        return convertISBN10To13(normA) === normB;
    }
    if (normA.length === 13 && normB.length === 10) {
        return convertISBN10To13(normB) === normA;
    }
    return false;
}

/**********
END ISBN UTILS
BEGIN AUTH
***********/

/**
 * @description Sends an email verification to the user.
 * @returns {Promise<void>} A promise that resolves when the email has been sent
 */
export function sendEmailVerificationToUser() {
    if (!auth || !auth.currentUser) {
        console.error("No user is currently signed in.");
        return Promise.reject("No user is currently signed in.");
    }
    const user = auth.currentUser;
    return sendEmailVerification(user)
        .then(() => {
            openModal("success", "Email Verification Sent! Please check your email!");
        })
        .catch((error) => {
            openModal("error", "There was an error sending the email verification. Please try again later.");
            console.error(error);
        });
}

/**
 * @description Updates the current user's email address in the database and the authentication system.
 * @param {String} newEmail The new email to update the user's email to
 * @returns {Promise<void>} A promise that resolves when the email has been updated
 */
export function updateUserEmail(newEmail: string) {
    return new Promise<void>((resolve, reject) => {
        if (!auth || !auth.currentUser) {
            reject("No user is currently signed in.");
            return;
        }
        const user = auth.currentUser;
        // Update the email in the authentication system
        updateEmail(user, newEmail)
            .then(() => {
                // Update the email in the database
                if (!db) {
                    reject("The database is not initialized.");
                    return;
                }
                updateDoc(doc(db, "users", user.uid), {
                    email: newEmail,
                    emailVerified: false
                })
                    .then(() => {
                        // Update the email in the UI
                        const email = user.email ?? "";
                        updateEmailinUI(email);
                        // Send an email verification to the user with the new email
                        sendEmailVerificationToUser().then(() => {
                            resolve(undefined);
                        });
                    })
                    .catch((error) => {
                        reject("Error updating email in the database: " + error);
                    });
            })
            .catch((error) => {
                if (error.code == "auth/requires-recent-login") {
                    // This will be handled by account.js
                    reject(error);
                    return;
                } else if (error.code == "auth/email-already-in-use") {
                    openModal(
                        "info",
                        "This email is already associated with another account. Please sign into that account, or try a different email."
                    );
                } else {
                    reject("Error updating email in the auth system: " + error);
                }
            });
    });
}

/**********
END AUTH
BEGIN MODALS
***********/

/**
 * @description Opens a modal that covers the screen and displays info to the user.
 * @param {String} type The type of modal to open. Can be "info", "warning", "issue", "error", or "success".
 * @param {String} message The message to display to the user.
 * @param {String} title The title of the modal. Will default to "Info", "Warning", "There was a Problem", "Error", or "Success" depending on the type.
 * @param {String} mainButtonText The text to display on the main button. Defaults to "OK".
 * @param {Function} mainCallback The function to call when the main button is clicked. Defaults to null.
 * @param {String} secondaryButtonText The text to display on the secondary button. Defaults to null.
 * @param {Function} secondaryCallback The function to call when the secondary button is clicked. Defaults to null.
 * @returns {Function} A function that closes the modal.
 */
export function openModal(
    type: string,
    message: string,
    title = "",
    mainButtonText = "OK",
    mainCallback: (() => void) | null = null,
    secondaryButtonText: string | null = null,
    secondaryCallback: (() => void) | null = null
): () => void {
    // Create HTML elements
    const modalContainer = document.createElement("div");
    modalContainer.classList.add("modal-container");
    const modal = document.createElement("div");
    modal.classList.add("modal");
    modalContainer.appendChild(modal);
    const modalIcon = document.createElement("span");
    modalIcon.classList.add("material-symbols-outlined");
    modal.appendChild(modalIcon);
    const modalTitle = document.createElement("h3");
    modal.appendChild(modalTitle);
    const modalMessage = document.createElement("p");
    modal.appendChild(modalMessage);
    const modalButtonContainer = document.createElement("div");
    modalButtonContainer.classList.add("modal-button-container");
    modal.appendChild(modalButtonContainer);
    const modalButtonMain = document.createElement("button");
    const modalButtonSecondary = document.createElement("button");
    modalButtonContainer.appendChild(modalButtonSecondary);
    modalButtonContainer.appendChild(modalButtonMain);

    // Set attributes
    switch (type) {
        case "success":
            modalIcon.innerHTML = "check";
            modalIcon.classList.add("success");
            modalTitle.innerHTML = "Success";
            break;
        case "error":
            modalIcon.innerHTML = "error";
            modalIcon.classList.add("error");
            modalTitle.innerHTML = "Error";
            break;
        case "warning":
            modalIcon.innerHTML = "warning";
            modalIcon.classList.add("warning");
            modalButtonMain.classList.add("warning");
            modalTitle.innerHTML = "Warning";
            break;
        case "issue":
            modalIcon.innerHTML = "help";
            modalIcon.classList.add("issue");
            modalTitle.innerHTML = "There was a Problem";
            break;
        case "info":
            modalIcon.innerHTML = "info";
            modalIcon.classList.add("info");
            modalTitle.innerHTML = "Info";
            break;
        default:
            console.warn("Invalid modal type: " + type);
            return () => {};
    }
    if (title) {
        modalTitle.innerHTML = title;
    }
    modalMessage.innerHTML = message;
    modalButtonMain.innerHTML = mainButtonText;
    if (mainButtonText == "") {
        modalButtonMain.style.display = "none";
    }
    if (secondaryButtonText) {
        modalButtonSecondary.innerHTML = secondaryButtonText;
        modalButtonContainer.style.justifyContent = "space-between";
    } else {
        modalButtonSecondary.style.display = "none";
    }

    // Button Event Listeners
    modalButtonMain.onclick = () => {
        modal.classList.remove("modal-show");
        modal.classList.add("modal-hide");
        modalContainer.style.opacity = "0";
        setTimeout(() => {
            modalContainer.remove();
        }, 500);
        if (mainCallback) {
            mainCallback();
        }
    };
    modalButtonSecondary.onclick = () => {
        modal.classList.remove("modal-show");
        modal.classList.add("modal-hide");
        modalContainer.style.opacity = "0";
        setTimeout(() => {
            modalContainer.remove();
        }, 500);
        if (secondaryCallback) {
            secondaryCallback();
        }
    };

    document.body.appendChild(modalContainer);

    modal.classList.add("modal-show");
    modalContainer.style.display = "block";
    setTimeout(() => {
        modalContainer.style.opacity = "1";
        modalButtonMain.focus();
        modalButtonMain.tabIndex = 1;
        modalButtonSecondary.tabIndex = 1;
    }, 50);

    // Returns a function that closes the modal
    return () => {
        modal.classList.remove("modal-show");
        modal.classList.add("modal-hide");
        modalContainer.style.opacity = "0";
        setTimeout(() => {
            modalContainer.remove();
        }, 500);
    };
}

/**********
END MODALS
***********/
