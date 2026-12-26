import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, BookOpen, LayoutGrid, List, Search, X } from "lucide-react";
import ResourceFrame from "../components/ResourceFrame";
import { sitePath } from "../site-path";
import { trackPublicView } from "../site-analytics";
import type { ResourceItem } from "../types";
import snapshot from "../data/resources.json";
import { resourceCoverStyle, resourceImageProps, resourceMediaUrl } from "../resource-images";

const normalize = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
const items = (snapshot.items as ResourceItem[]).map(resource => ({
  resource,
  text: normalize([resource.title, resource.english, resource.genre, resource.version].join(" ")),
}));
const cardSizes = "(max-width: 640px) calc(100vw - 34px), (max-width: 999px) 44vw, (max-width: 1380px) 30vw, 402px";
const views = [["grid", "网格视图", LayoutGrid], ["list", "列表视图", List]] as const;

export default function Resources() {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  useEffect(() => trackPublicView("catalog"), []);
  useEffect(() => {
    try { if (localStorage.getItem("bw-catalog-view") === "list") setView("list"); } catch { /* optional preference */ }
  }, []);
  const terms = normalize(query).split(" ").filter(Boolean);
  const matches = terms.length ? items.filter(({ text }) => terms.every(term => text.includes(term))) : items;
  function reset() { setQuery(""); input.current?.focus(); }

  return <ResourceFrame>
    <section className="resources-intro">
      <div><h1>汉化资源</h1><p>团队齐心合力之作</p></div>
      {items.length > 0 && <div className="catalog-search" role="search">
        <Search size={18} aria-hidden/>
        <input ref={input} type="search" aria-label="搜索作品、类型或版本" placeholder="搜索作品、类型或版本"
          value={query} maxLength={100} onChange={event => setQuery(event.target.value)}/>
        {query && <button type="button" aria-label="清空搜索" onClick={reset}><X size={17}/></button>}
      </div>}
    </section>
    <div className="resources-list-heading">
      <h2>作品目录 <span role="status">{terms.length ? `${matches.length} / ${items.length}` : items.length} 项</span></h2>
      {items.length > 0 && <div className="catalog-view" role="group" aria-label="目录布局">
        {views.map(([mode, label, Icon]) => <button type="button" key={mode} title={label} aria-label={label} aria-pressed={view === mode}
          onClick={() => { setView(mode); try { localStorage.setItem("bw-catalog-view", mode); } catch { /* optional */ } }}>
          <Icon size={17}/>
        </button>)}
      </div>}
    </div>
    {matches.length ? <section className="resources-grid" data-view={view} aria-label="汉化游戏列表">
      {matches.map(({ resource }, index) => <a className="resources-card" key={resource.id}
        href={sitePath(`resources/${encodeURIComponent(resource.id)}/`)}
        aria-label={`查看${resource.title}${resource.english ? `（${resource.english}）` : ""}汉化补丁 ${resource.version || ""}`}>
        <div className="resources-card-cover" style={resourceCoverStyle(resource.id)}>
          {resourceMediaUrl(resource.coverUrl)
            ? <img {...resourceImageProps(resource.coverUrl, view === "grid" ? cardSizes : "(max-width: 640px) 104px, 200px")}
                alt={`${resource.title}封面`} loading={index === 0 ? "eager" : "lazy"} fetchPriority={index === 0 ? "high" : "auto"}/>
            : <span aria-hidden>{resource.title.slice(0, 1) || "?"}</span>}
        </div>
        <div className="resources-card-copy">
          <div className="catalog-title"><h3>{resource.title}</h3><ArrowUpRight size={20} aria-hidden/></div>
          {resource.english && <p className="resources-original">{resource.english}</p>}
          {resource.intro?.trim() && <p className="resources-card-summary">{resource.intro.trim()}</p>}
          <div className="resources-card-meta"><span>{resource.genre || "汉化作品"}</span>{resource.version && <span className="catalog-version">{resource.version}</span>}</div>
        </div>
      </a>)}
    </section> : <div className="resources-empty">
      {items.length ? <><Search size={28}/><h2>没有匹配的作品</h2><button className="resources-home" onClick={reset}>清空搜索</button></>
        : <><BookOpen size={28}/><h2>暂无已发布资源</h2><p>公开发布的汉化作品会展示在这里。</p></>}
    </div>}
    <footer className="resources-footer"><span>新位元汉化组 · THE NEW BIT</span><a href={sitePath()}>返回首页 ↑</a></footer>
  </ResourceFrame>;
}
