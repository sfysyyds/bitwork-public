import type { ReactNode } from "react";
import { ArrowLeft, MessageSquare } from "lucide-react";
import { sitePath } from "../site-path";
import AccountMenu from "./AccountMenu";
import { Brand } from "./Brand";
import "../styles/community.css";
import "../styles/resources.css";

export default function ResourceFrame({ detail = false, children }: { detail?: boolean; children: ReactNode }) {
  return <main className="resources-page">
    <header className="resources-header">
      <Brand/>
      <nav className="resource-header-actions" aria-label="站点导航">
        <a href={sitePath("feedback/")} className="resources-home"><MessageSquare size={16} aria-hidden/>反馈</a>
        {detail && <a href={sitePath("resources/")} className="resources-home"><ArrowLeft size={16} aria-hidden/>作品目录</a>}
        <AccountMenu/>
      </nav>
    </header>
    {children}
  </main>;
}
