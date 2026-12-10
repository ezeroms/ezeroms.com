"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import css from "highlight.js/lib/languages/css";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import nginx from "highlight.js/lib/languages/nginx";
import shell from "highlight.js/lib/languages/shell";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
import "highlight.js/styles/atom-one-dark.css";
import { cn } from "@/lib/cn";
import { ImageLightbox, type LightboxImage } from "@/components/ImageLightbox";
import { lightboxPreviewInProseClass } from "@/lib/site/lightbox-preview";

hljs.registerLanguage("bash", bash);
hljs.registerLanguage("sh", bash);
hljs.registerLanguage("shell", shell);
hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("js", javascript);
hljs.registerLanguage("typescript", typescript);
hljs.registerLanguage("ts", typescript);
hljs.registerLanguage("json", json);
hljs.registerLanguage("nginx", nginx);
hljs.registerLanguage("css", css);
hljs.registerLanguage("html", xml);
hljs.registerLanguage("xml", xml);
hljs.registerLanguage("yaml", yaml);
hljs.registerLanguage("yml", yaml);

const LANG_LABELS: Record<string, string> = {
  bash: "Bash",
  sh: "Shell",
  shell: "Shell",
  javascript: "JavaScript",
  js: "JavaScript",
  typescript: "TypeScript",
  ts: "TypeScript",
  json: "JSON",
  nginx: "nginx",
  css: "CSS",
  html: "HTML",
  xml: "XML",
  yaml: "YAML",
  yml: "YAML",
  plaintext: "Text",
  text: "Text",
};

function languageLabel(lang: string | undefined): string {
  if (!lang) return "Code";
  return LANG_LABELS[lang.toLowerCase()] ?? lang;
}

/** Lucide `Copy` / `Check` 相当の SVG（DOM 生成用） */
const ICON_COPY = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`;

const ICON_CHECK = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`;

function readLanguage(code: HTMLElement): string | undefined {
  const fromClass = [...code.classList]
    .find((c) => c.startsWith("language-"))
    ?.replace(/^language-/, "");
  return fromClass || undefined;
}

function enhanceCodeBlocks(root: HTMLElement) {
  const codes = root.querySelectorAll<HTMLElement>("pre > code");
  codes.forEach((code) => {
    const pre = code.parentElement;
    if (!pre || pre.closest(".code-block")) return;

    const raw = code.textContent ?? "";
    let lang = readLanguage(code);

    try {
      if (lang && hljs.getLanguage(lang)) {
        const result = hljs.highlight(raw, { language: lang, ignoreIllegals: true });
        code.innerHTML = result.value;
      } else {
        const result = hljs.highlightAuto(raw, [
          "bash",
          "nginx",
          "javascript",
          "typescript",
          "json",
          "css",
          "html",
          "yaml",
        ]);
        code.innerHTML = result.value;
        lang = result.language || lang;
      }
    } catch {
      /* keep plain text */
    }

    code.classList.add("hljs");
    if (lang) {
      code.classList.add(`language-${lang}`);
    }

    const wrapper = document.createElement("div");
    wrapper.className = "code-block";

    const header = document.createElement("div");
    header.className = "code-block__header";

    const label = document.createElement("span");
    label.className = "code-block__lang";
    label.textContent = languageLabel(lang);

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "code-block__copy";
    copyBtn.innerHTML = ICON_COPY;
    copyBtn.setAttribute("aria-label", "コードをコピー");
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(raw);
        copyBtn.innerHTML = ICON_CHECK;
        copyBtn.setAttribute("aria-label", "コピーしました");
        window.setTimeout(() => {
          copyBtn.innerHTML = ICON_COPY;
          copyBtn.setAttribute("aria-label", "コードをコピー");
        }, 1600);
      } catch {
        copyBtn.innerHTML = ICON_COPY;
        copyBtn.setAttribute("aria-label", "コピーに失敗しました");
        window.setTimeout(() => {
          copyBtn.setAttribute("aria-label", "コードをコピー");
        }, 1600);
      }
    });

    header.appendChild(label);
    header.appendChild(copyBtn);

    pre.replaceWith(wrapper);
    wrapper.appendChild(header);
    wrapper.appendChild(pre);
    pre.classList.add("code-block__pre");
  });
}

const DESKTOP_VIDEO_QUERY = "(min-width: 1080px)";
const VIDEO_FRAME_CLASS = "article-video-frame";

function syncPortraitVideoFrame(video: HTMLVideoElement) {
  const parent = video.parentElement;
  const inFrame = parent?.classList.contains(VIDEO_FRAME_CLASS) ?? false;
  if (video.classList.contains("is-portrait")) {
    if (inFrame) return;
    const frame = document.createElement("div");
    frame.className = VIDEO_FRAME_CLASS;
    video.before(frame);
    frame.appendChild(video);
    return;
  }
  if (!inFrame || !parent) return;
  parent.before(video);
  parent.remove();
}

/** 本文動画はループ。縦型だけ PC で幅 60%、左右の空きは黒。 */
function enhanceBodyVideos(root: HTMLElement): () => void {
  const desktop = window.matchMedia(DESKTOP_VIDEO_QUERY);

  function applyAll() {
    for (const video of root.querySelectorAll("video")) {
      video.loop = true;
      const portrait =
        video.videoWidth > 0 && video.videoHeight > video.videoWidth;
      video.classList.toggle("is-portrait", portrait && desktop.matches);
      syncPortraitVideoFrame(video);
    }
  }

  applyAll();
  const onMeta = (event: Event) => {
    if (event.target instanceof HTMLVideoElement) applyAll();
  };
  root.addEventListener("loadedmetadata", onMeta, true);
  desktop.addEventListener("change", applyAll);
  // 本文 HTML の再適用で属性が戻ることがあるので、動画ノードの入れ替えも見る
  const observer = new MutationObserver(applyAll);
  observer.observe(root, { childList: true, subtree: true });

  return () => {
    root.removeEventListener("loadedmetadata", onMeta, true);
    desktop.removeEventListener("change", applyAll);
    observer.disconnect();
  };
}

function imageCaption(img: HTMLImageElement): string {
  const fromFig = img
    .closest("figure")
    ?.querySelector("figcaption")
    ?.textContent?.trim();
  if (fromFig) return fromFig;
  return (img.getAttribute("title") ?? "").trim();
}

function collectImages(root: HTMLElement): LightboxImage[] {
  return [...root.querySelectorAll("img")]
    // リンクカードの OGP 画像は本文の写真ではないので、拡大表示の対象にしない
    .filter((img) => !img.closest(".code-block") && !img.closest(".body-link-card"))
    .map((img) => ({
      src: img.currentSrc || img.src,
      alt: img.getAttribute("alt") ?? "",
      caption: imageCaption(img),
    }))
    .filter((item) => Boolean(item.src));
}

type Props = {
  html: string;
  className?: string;
};

/**
 * 記事本文 HTML。コードブロックに構文ハイライト・言語ラベル・コピーを付与する。
 * 画像クリックで Photos と同じ黒背景ライトボックスを開く。
 */
export function ArticleProse({ html, className }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [images, setImages] = useState<LightboxImage[]>([]);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    enhanceCodeBlocks(el);
    return enhanceBodyVideos(el);
  }, [html]);

  const closeLightbox = useCallback(() => {
    setActiveIndex(null);
  }, []);

  const showPrevious = useCallback(() => {
    setActiveIndex((current) => {
      if (current == null || images.length === 0) return current;
      return (current - 1 + images.length) % images.length;
    });
  }, [images.length]);

  const showNext = useCallback(() => {
    setActiveIndex((current) => {
      if (current == null || images.length === 0) return current;
      return (current + 1) % images.length;
    });
  }, [images.length]);

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const img = target.closest("img");
    const root = ref.current;
    if (!img || !root || !root.contains(img)) return;
    if (img.closest(".code-block") || img.closest(".body-link-card")) return;
    const src = img.currentSrc || img.src;
    if (!src) return;

    event.preventDefault();
    event.stopPropagation();

    const nextImages = collectImages(root);
    const index = nextImages.findIndex((item) => item.src === src);
    if (index < 0) return;
    setImages(nextImages);
    setActiveIndex(index);
  }

  return (
    <>
      <div
        ref={ref}
        className={cn(lightboxPreviewInProseClass, className)}
        dangerouslySetInnerHTML={{ __html: html }}
        onClickCapture={handleClick}
      />
      {mounted && activeIndex != null ? (
        <ImageLightbox
          images={images}
          index={activeIndex}
          onClose={closeLightbox}
          onShowPrevious={showPrevious}
          onShowNext={showNext}
        />
      ) : null}
    </>
  );
}
