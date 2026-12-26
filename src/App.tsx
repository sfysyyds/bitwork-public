import ResourceDetail from "./pages/ResourceDetail";
import Home from "./pages/Home";
import Resources from "./pages/Resources";
import PageFrame from "./components/PageFrame";
import { pageRoute } from "./page-route";
import AccountPage from "./pages/Account";
import FeedbackPage from "./pages/Feedback";
import ProfilePage from "./pages/Profile";

export default function App({ pathname }: { pathname: string }) {
  const route = pageRoute(pathname);
  return <PageFrame home={route.kind === "home"}>{route.kind === "home" ? <Home/> : route.kind === "account" ? <AccountPage/> : route.kind === "feedback" ? <FeedbackPage/> : route.kind === "profile" ? <ProfilePage/> : route.kind === "resources" ? <Resources/> : <ResourceDetail id={route.id}/>}</PageFrame>;
}
