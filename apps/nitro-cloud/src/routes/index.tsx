import { createFileRoute, redirect } from "@tanstack/react-router";
import { BrandMark } from "../components/icons.tsx";
import { Frame, FramePanel } from "../components/reui/frame.tsx";
import { ProjectForm, projectCreationCopy } from "../components/project-creation.tsx";
import { AccountTokens } from "../components/account-tokens.tsx";
import { getSession, loadAccountTokens } from "../server/fns.ts";

export const Route = createFileRoute("/")({
  loader: async () => {
    const session = await getSession();
    if (!session.viewer) throw redirect({ to: "/login" });
    const [first] = session.projects;
    if (first) throw redirect({ to: "/projects/$projectId", params: { projectId: first.id } });
    return { ...session, accountTokens: await loadAccountTokens() };
  },
  component: Onboarding,
});

const copy = {
  brand: "Nitro Cloud",
  title: "Create your first project",
  askAdmin: "Ask an administrator to create a project.",
} as const;

function Onboarding() {
  const { viewer, accountTokens } = Route.useLoaderData();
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
              {projectCreationCopy.description}
            </p>
          </div>
          {viewer?.role === "admin" ? <><ProjectForm /><AccountTokens tokens={accountTokens} /></> : <p className="muted">{copy.askAdmin}</p>}
        </FramePanel>
      </Frame>
    </main>
  );
}
