import { createRoot, hydrateRoot } from "react-dom/client";
import PageFrame from "./components/PageFrame";
import { pageRoute } from "./page-route";
import "./styles/base.css";
import "./styles/mosaic.css";
import "./styles/control-reveal.css";

async function start() {
  const route = pageRoute(window.location.pathname);
  const root = document.getElementById("root")!;
  let page;
  if (route.kind === "home") { const { default: Page } = await import("./pages/Home"); page = <Page/>; }
  else if (route.kind === "account") { const { default: Page } = await import("./pages/Account"); page = <Page/>; }
  else if (route.kind === "feedback") { const { default: Page } = await import("./pages/Feedback"); page = <Page/>; }
  else if (route.kind === "profile") { const { default: Page } = await import("./pages/Profile"); page = <Page/>; }
  else if (route.kind === "resources") { const { default: Page } = await import("./pages/Resources"); page = <Page/>; }
  else { const { default: Page } = await import("./pages/ResourceDetail"); page = <Page id={route.id}/>; }
  const app = <PageFrame home={route.kind === "home"}>{page}</PageFrame>;
  if (root.dataset.prerendered === "true") hydrateRoot(root, app);
  else createRoot(root).render(app);
}
void start();
