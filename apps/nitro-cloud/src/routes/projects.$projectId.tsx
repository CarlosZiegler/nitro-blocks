import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import {
  BrandMark,
  BuildIcon,
  ChevronDownIcon,
  CrossIcon,
  CrashIcon,
  HealthIcon,
  MenuIcon,
  OverviewIcon,
  PlusIcon,
  SettingsIcon,
  SignOutIcon,
  SlashIcon,
  StoreIcon,
  UpdateIcon,
} from "../components/icons.tsx";
import { CreateProjectDialog, projectCreationCopy } from "../components/project-creation.tsx";
import { Button } from "../components/reui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../components/reui/dropdown-menu.tsx";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "../components/reui/sheet.tsx";
import { NowProvider } from "../components/now.tsx";
import { ThemeSwitch } from "../components/theme.tsx";
import { loadProject } from "../server/fns.ts";

export const Route = createFileRoute("/projects/$projectId")({
  loader: ({ params }) => loadProject({ data: { projectId: params.projectId } }),
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData?.project.name ?? "Project"} · Nitro Cloud` }],
  }),
  component: ProjectLayout,
});

const copy = {
  brand: "Nitro Cloud",
  project: "Project",
  switchProject: (name: string) => `Switch project, current project: ${name}`,
  navigation: "Project navigation",
  release: "Release",
  settings: "Settings",
  breadcrumb: "Breadcrumb",
  openNav: "Open navigation",
  closeNav: "Close navigation",
  signOut: "Sign out",
} as const;

// The release flows top to bottom: build, submit, update over the air, launch.
const sections = [
  { to: "/projects/$projectId", path: "", label: "Overview", Icon: OverviewIcon, exact: true },
  { to: "/projects/$projectId/builds", path: "/builds", label: "Builds", Icon: BuildIcon },
  {
    to: "/projects/$projectId/submissions",
    path: "/submissions",
    label: "Submissions",
    Icon: StoreIcon,
  },
  { to: "/projects/$projectId/updates", path: "/updates", label: "Updates", Icon: UpdateIcon },
  { to: "/projects/$projectId/health", path: "/health", label: "Launch health", Icon: HealthIcon },
  { to: "/projects/$projectId/crashes", path: "/crashes", label: "Crashes", Icon: CrashIcon },
  { to: "/projects/$projectId/settings", path: "/settings", label: "Settings", Icon: SettingsIcon },
] as const;

function initials(value: string): string {
  return (
    value
      .split(/[\s-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0]!.toUpperCase())
      .join("") || "?"
  );
}

/** The section the current URL is in, for the top bar's breadcrumb. */
function useSection(projectId: string) {
  const { pathname } = useLocation();
  const rest = pathname.slice(`/projects/${projectId}`.length).replace(/\/$/, "");
  const section =
    sections.find(
      (entry) => entry.path !== "" && (rest === entry.path || rest.startsWith(`${entry.path}/`)),
    ) ?? sections[0];
  return { section, nested: rest !== section.path };
}

function ProjectLayout() {
  const { project, projects, viewer, now } = Route.useLoaderData();
  const navigate = useNavigate();
  const [navOpen, setNavOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const { section, nested } = useSection(project.id);
  const navToggleRef = useRef<HTMLButtonElement>(null);
  const switcherRef = useRef<HTMLButtonElement>(null);
  const createReturnFocus = useRef<HTMLButtonElement | null>(null);
  const admin = viewer.role === "admin";
  const closeNav = () => setNavOpen(false);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 861px)");
    const closeOnDesktop = () => {
      if (desktop.matches) setNavOpen(false);
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  const release = sections.filter((entry) => entry.path !== "/settings");
  const settings = sections.at(-1)!;
  const sidebar = (mobile: boolean) => (
    <div className="sidebar-inner">
      <Link to="/" className="brand" onClick={closeNav}>
        <BrandMark />
        <span>{copy.brand}</span>
      </Link>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          ref={mobile ? undefined : switcherRef}
          render={<Button variant="outline" className="project-switch" />}
          aria-label={copy.switchProject(project.name)}
        >
          <span className="project-initial" aria-hidden="true">
            {initials(project.name)}
          </span>
          <span className="project-name">{project.name}</span>
          <ChevronDownIcon className="icon chevron" />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="project-menu">
          <DropdownMenuRadioGroup
            value={project.id}
            onValueChange={(projectId) => {
              closeNav();
              void navigate({ to: "/projects/$projectId", params: { projectId } });
            }}
          >
            {projects.map((entry) => (
              <DropdownMenuRadioItem
                className="project-menu-item"
                key={entry.id}
                value={entry.id}
                label={entry.name}
              >
                <span className="project-initial" aria-hidden="true">
                  {initials(entry.name)}
                </span>
                <span className="project-name">{entry.name}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {admin ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="project-menu-item"
                onClick={() => {
                  createReturnFocus.current = mobile ? navToggleRef.current : switcherRef.current;
                  closeNav();
                  setCreateOpen(true);
                }}
              >
                <span className="project-menu-add" aria-hidden="true">
                  <PlusIcon />
                </span>
                {projectCreationCopy.title}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <nav className="nav" aria-label={copy.project}>
        <span className="nav-label">{copy.release}</span>
        {release.map(({ to, label, Icon, ...entry }) => (
          <Link
            key={to}
            to={to}
            params={{ projectId: project.id }}
            activeOptions={{ exact: "exact" in entry }}
            onClick={closeNav}
          >
            <Icon />
            {label}
          </Link>
        ))}
      </nav>
      <div className="sidebar-foot">
        <nav className="nav" aria-label={copy.settings}>
          <Link to={settings.to} params={{ projectId: project.id }} onClick={closeNav}>
            <settings.Icon />
            {settings.label}
          </Link>
        </nav>
        <div className="viewer">
          <span className="avatar" aria-hidden="true">
            {initials(viewer.login)}
          </span>
          <span className="viewer-name">
            <span>{viewer.login}</span>
            <span>{viewer.role}</span>
          </span>
          <form method="post" action="/auth/logout">
            <Button
              type="submit"
              variant="ghost"
              size="icon-sm"
              aria-label={copy.signOut}
              title={copy.signOut}
            >
              <SignOutIcon />
            </Button>
          </form>
        </div>
      </div>
    </div>
  );

  return (
    <NowProvider serverNow={now}>
      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        <div className="shell">
          <aside className="sidebar" aria-label={copy.project}>
            {sidebar(false)}
          </aside>
          <div className="main-column">
            <header className="topbar">
              <SheetTrigger
                ref={navToggleRef}
                render={<Button variant="ghost" size="icon-sm" className="topbar-toggle" />}
                aria-label={copy.openNav}
              >
                <MenuIcon />
              </SheetTrigger>
              <nav className="topbar-crumbs" aria-label={copy.breadcrumb}>
                <Link
                  to="/projects/$projectId"
                  params={{ projectId: project.id }}
                  className="topbar-project"
                >
                  {project.name}
                </Link>
                <SlashIcon className="icon crumb-sep" />
                {nested ? (
                  <Link to={section.to} params={{ projectId: project.id }}>
                    {section.label}
                  </Link>
                ) : (
                  <span aria-current="page">{section.label}</span>
                )}
              </nav>
              <div className="topbar-actions">
                <ThemeSwitch />
              </div>
            </header>
            <main className="main" id="content">
              <Outlet />
            </main>
          </div>
        </div>
        <SheetContent
          side="left"
          className="sidebar-sheet"
          showCloseButton={false}
          finalFocus={() => (createOpen ? false : navToggleRef.current)}
        >
          <SheetTitle className="visually-hidden">{copy.navigation}</SheetTitle>
          <SheetClose
            aria-label={copy.closeNav}
            render={<Button variant="ghost" size="icon-sm" className="sidebar-close" />}
          >
            <CrossIcon />
          </SheetClose>
          {sidebar(true)}
        </SheetContent>
      </Sheet>
      {admin ? (
        <CreateProjectDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          finalFocus={createReturnFocus}
        />
      ) : null}
    </NowProvider>
  );
}
