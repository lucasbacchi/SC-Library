export default function NotFoundPage() {
    return (
        <div id="error-box">
            <h2 className="text-3xl my-2">404</h2>
            <h3 className="text-xl mb-4 font-semibold">Page Not Found</h3>
            <p>
                The page you requested could not be found.
                <br />
                <br />
                Please check the URL for mistakes and try again.
            </p>
        </div>
    );
}
