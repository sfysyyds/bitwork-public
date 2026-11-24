import { lazy, Suspense, useEffect, useRef, useState } from "react";

const ResourceComments = lazy(() => import("./ResourceComments"));

export default function ResourceDiscussion({ resourceId }: { resourceId: string }) {
  const targetRef = useRef<HTMLElement>(null), [visible, setVisible] = useState(false);
  useEffect(() => {
    const target = targetRef.current;
    if (!target) return;
    if (!("IntersectionObserver" in window)) { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: "320px 0px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [resourceId]);
  return <section className="resource-discussion" id="comments" ref={targetRef} aria-labelledby="comments-title">
    <h2 id="comments-title">作品讨论</h2>
    {visible ? <Suspense fallback={<p className="community-help">正在载入讨论…</p>}><ResourceComments resourceId={resourceId}/></Suspense> : <p className="community-help">滚动到此处后载入 GitHub 讨论。</p>}
  </section>;
}
