import { buttonVariants } from "../components/reui/button.tsx";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { BrandMark, BuildIcon, GitHubIcon, LaunchIcon, StoreIcon, UpdateIcon } from "../components/icons.tsx";
import { Frame, FrameFooter, FramePanel } from "../components/reui/frame.tsx";
import { getSession } from "../server/fns.ts";

export const Route = createFileRoute("/login")({
  loader: async () => {
    const session = await getSession();
    if (session.viewer) throw redirect({ to: "/" });
    return session;
  },
  head: () => ({ meta: [{ title: copy.pageTitle }] }),
  component: Login,
});

const copy = {
  pageTitle: "Sign in · Nitro Cloud",
  brand: "Nitro Cloud",
  title: "Sign in",
  description: "Follow each release of your NitroUI apps from the build to the first screen on a device, and every crash after it.",
  github: "Sign in with GitHub",
  githubMissing: "GitHub sign-in is not configured on this installation.",
  devLogin: "Local developer sign-in",
  steps: ["Builds and their artifacts", "Store submissions", "Over-the-air rollouts", "Launch health and crashes on devices"],
} as const;

const stepIcons = [BuildIcon, StoreIcon, UpdateIcon, LaunchIcon] as const;

function Login() {
  const { devLogin, github } = Route.useLoaderData();
  return (
    <main className="login" id="content">
      <Frame className="login-frame">
        <FramePanel className="login-card">
          <div className="brand" style={{ padding: 0 }}>
            <BrandMark />
            {copy.brand}
          </div>
          <div>
            <h1>{copy.title}</h1>
            <p className="muted" style={{ marginTop: 6 }}>
              {copy.description}
            </p>
          </div>
          {github ? (
            <a className={buttonVariants({ className: "button-link" })} href="/auth/github/login">
              <GitHubIcon />
              {copy.github}
            </a>
          ) : (
            <p className="callout" data-tone="warn">
              {copy.githubMissing}
            </p>
          )}
          {devLogin ? (
            <a className={buttonVariants({ variant: "outline", className: "button-link" })} href="/auth/dev-login">
              {copy.devLogin}
            </a>
          ) : null}
        </FramePanel>
        <FrameFooter className="login-steps-wrap">
          <ul className="login-steps">
            {copy.steps.map((step, index) => {
              const Icon = stepIcons[index]!;
              return (
                <li key={step}>
                  <Icon /> {step}
                </li>
              );
            })}
          </ul>
        </FrameFooter>
      </Frame>
    </main>
  );
}
