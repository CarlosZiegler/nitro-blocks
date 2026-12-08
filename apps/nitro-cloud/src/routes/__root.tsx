import { buttonVariants } from "../components/reui/button.tsx";
import { createRootRoute, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import { themeScript } from "../components/theme.tsx";
import { ToastProvider } from "../components/toast.tsx";
import { Empty } from "../components/ui.tsx";
import chartStylesheet from "../styles/charts.css?url";
import stylesheet from "../styles/app.css?url";

const copy = {
  notFound: "Not found",
  notFoundDescription: "This page does not exist, or your account cannot open it.",
  back: "Back to Nitro Cloud",
  skip: "Skip to content",
} as const;

function NotFound() {
  return (
    <main className="login" id="content">
      <div className="login-card">
        <Empty title={copy.notFound}>{copy.notFoundDescription}</Empty>
        <Link to="/" className={buttonVariants({ variant: "outline", className: "button-link" })}>
          {copy.back}
        </Link>
      </div>
    </main>
  );
}

function Root() {
  return (
    // The theme script may set data-theme before React hydrates.
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a constant string, see theme.tsx */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <HeadContent />
      </head>
      <body>
        <a className="skip-link" href="#content">
          {copy.skip}
        </a>
        <ToastProvider>
          <Outlet />
        </ToastProvider>
        <Scripts />
      </body>
    </html>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "robots", content: "noindex" },
      { name: "color-scheme", content: "light dark" },
      { title: "Nitro Cloud" },
    ],
    links: [
      { rel: "stylesheet", href: chartStylesheet },
      { rel: "stylesheet", href: stylesheet },
    ],
  }),
  component: Root,
  notFoundComponent: NotFound,
});
