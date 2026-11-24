import ReactMarkdown from "react-markdown";
import { safeExternalUrl } from "./api";

export default function MarkdownText({ children }: { children: string }) {
  return <div className="community-markdown"><ReactMarkdown components={{
    a: ({ href, children: label }) => {
      const safe = safeExternalUrl(href);
      return safe ? <a href={safe} target="_blank" rel="noopener noreferrer">{label}</a> : <span>{label}</span>;
    },
    img: ({ src, alt }) => {
      const safe = safeExternalUrl(src);
      return safe ? <a className="community-markdown-image-link" href={safe} target="_blank" rel="noopener noreferrer">查看外部图片{alt ? `：${alt}` : ""}</a> : <span className="community-help">（外部图片已屏蔽）</span>;
    },
  }}>{children}</ReactMarkdown></div>;
}
