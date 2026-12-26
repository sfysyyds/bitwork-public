import ResourceArticle from "../components/ResourceArticle";
import ResourceFrame from "../components/ResourceFrame";
import { sitePath } from "../site-path";
import snapshot from "../data/resources.json";
import type { ResourceItem } from "../types";

export default function ResourceDetail({ id }: { id: string }) {
  const active = (snapshot.items as ResourceItem[]).find(item => item.id === id);
  return <ResourceFrame detail>
    {active ? <ResourceArticle resource={active}/> : <div className="resources-state">
      <h1>未找到这项资源</h1><p>作品不存在，或尚未公开发布。</p>
      <a href={sitePath("resources/")} className="resources-home">← 返回作品目录</a>
    </div>}
  </ResourceFrame>;
}
