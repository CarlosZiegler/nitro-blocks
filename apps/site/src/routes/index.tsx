import { createFileRoute } from "@tanstack/react-router";
import { pageHead, resolvePage, SitePage } from "../components/SitePage";
export const Route = createFileRoute("/")({
  loader: () => resolvePage("/"),
  head: ({ loaderData }) => pageHead(loaderData),
  component: () => <SitePage data={Route.useLoaderData()} />,
});
