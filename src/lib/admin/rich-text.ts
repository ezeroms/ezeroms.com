import { marked } from "marked";
import TurndownService from "turndown";
import { linkCardHtml, readLinkCardElement } from "@/lib/editor/link-card";
import { youtubeIdFrom, youtubeShortcode } from "@/lib/editor/youtube";

const turndown = new TurndownService({
  headingStyle: "atx",
  bulletListMarker: "-",
  codeBlockStyle: "fenced",
  emDelimiter: "*",
  strongDelimiter: "**",
});

/**
 * 本文の `<` や `&lt;` のような文字列は、そのまま Markdown に書くと
 * marked が HTML として扱って消してしまう。実体参照にして文字として残す。
 */
const baseEscape = turndown.escape.bind(turndown);
turndown.escape = (text: string) =>
  baseEscape(text)
    .replace(/&(?=#?[0-9A-Za-z]+;)/g, "&amp;")
    .replace(/</g, "&lt;");

/** 打ち消し線（GFM の `~~`。marked は既定で `<del>` にする） */
turndown.addRule("strikethrough", {
  filter(node) {
    return ["S", "DEL", "STRIKE"].includes(node.nodeName);
  },
  replacement(content) {
    return content.trim() ? `~~${content}~~` : content;
  },
});

function markdownImageTitle(title: string): string {
  return title.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function markdownFromImage(
  img: HTMLImageElement,
  captionOverride?: string,
): string {
  const src = img.getAttribute("src") ?? "";
  if (!src) return "";
  const alt = img.getAttribute("alt") ?? "";
  const caption = (
    captionOverride ??
    img.getAttribute("title") ??
    ""
  ).trim();
  const titlePart = caption ? ` "${markdownImageTitle(caption)}"` : "";
  return `\n\n![${alt}](${src}${titlePart})\n\n`;
}

turndown.addRule("figures", {
  filter: "figure",
  replacement(_content, node) {
    const el = node as HTMLElement;
    const img = el.querySelector("img");
    if (!img) return _content;
    const caption = (
      img.getAttribute("title") ||
      el.querySelector("figcaption")?.textContent ||
      ""
    ).trim();
    return markdownFromImage(img, caption);
  },
});

turndown.addRule("videos", {
  filter: "video",
  replacement(_content, node) {
    const src = (node as HTMLElement).getAttribute("src") ?? "";
    if (!src) return "";
    const safe = src.replace(/"/g, "%22");
    return `\n\n<video src="${safe}" controls playsinline preload="metadata" loop></video>\n\n`;
  },
});

/**
 * リンクカードは Markdown に記法が無いので、公開 HTML のまま 1 行の
 * HTML ブロックとして残す（marked はそのまま通し、エディタは data-* から復元する）。
 */
turndown.addRule("linkCards", {
  filter(node) {
    return (
      node.nodeName === "DIV" &&
      (node as HTMLElement).hasAttribute("data-link-card")
    );
  },
  replacement(_content, node) {
    const attrs = readLinkCardElement(node as HTMLElement);
    return attrs ? `\n\n${linkCardHtml(attrs)}\n\n` : "";
  },
});

/**
 * YouTube 埋め込み（エディタのブロック・既存記事の iframe）は、
 * 公開時に埋め込みへ展開される `[](youtube:ID)` にする。
 * ルールが無いと turndown は iframe を捨て、保存し直すと動画が消えていた。
 */
function youtubeIdOfElement(el: HTMLElement): string | null {
  if (el.nodeName === "IFRAME") return youtubeIdFrom(el.getAttribute("src"));
  if (el.nodeName !== "DIV") return null;
  const isEmbed =
    el.hasAttribute("data-youtube-id") ||
    (el.getAttribute("class") ?? "").split(/\s+/).includes("youtube-embed");
  if (!isEmbed) return null;
  const dataId = el.getAttribute("data-youtube-id");
  return (
    (dataId ? youtubeIdFrom(`youtube:${dataId}`) : null) ??
    youtubeIdFrom(el.querySelector("iframe")?.getAttribute("src"))
  );
}

turndown.addRule("youtubeEmbeds", {
  filter(node) {
    return youtubeIdOfElement(node as HTMLElement) != null;
  },
  replacement(_content, node) {
    const id = youtubeIdOfElement(node as HTMLElement);
    return id ? `\n\n${youtubeShortcode(id)}\n\n` : "";
  },
});

turndown.addRule("images", {
  filter(node) {
    return (
      node.nodeName === "IMG" &&
      !(node as HTMLElement).closest("figure")
    );
  },
  replacement(_content, node) {
    return markdownFromImage(node as HTMLImageElement);
  },
});

function readBlockAlign(node: HTMLElement): "center" | "right" | null {
  const style = node.getAttribute("style") ?? "";
  const match = style.match(/text-align\s*:\s*(center|right)/i);
  if (!match) return null;
  return match[1].toLowerCase() as "center" | "right";
}

turndown.addRule("alignedBlock", {
  filter(node) {
    if (node.nodeType !== 1) return false;
    const name = (node as HTMLElement).nodeName;
    if (name !== "P" && name !== "H1" && name !== "H2" && name !== "H3") {
      return false;
    }
    return readBlockAlign(node as HTMLElement) != null;
  },
  replacement(content, node) {
    const align = readBlockAlign(node as HTMLElement);
    const name = (node as HTMLElement).nodeName;
    let body = content.trim();
    if (name === "H1") body = `# ${body}`;
    else if (name === "H2") body = `## ${body}`;
    else if (name === "H3") body = `### ${body}`;
    return `\n\n:::align-${align}\n${body}\n:::\n\n`;
  },
});

turndown.addRule("horizontalRule", {
  filter: "hr",
  replacement() {
    return "\n\n---\n\n";
  },
});

/**
 * TipTap の空段落（Enter 連打の空白行）は通常の Markdown 往復で消える。
 * `&nbsp;` だけの段落として残し、再編集・公開 HTML でも行間を保つ。
 *
 * Turndown の HTML パーサは空の `<p></p>` / `<p>&nbsp;</p>` を捨てるため、
 * 先に `<p><br></p>` へ正規化してから変換する。
 */
function normalizeEmptyParagraphsForTurndown(html: string): string {
  return html
    .replace(
      /<p\b[^>]*class=["'][^"']*\brt-blank\b[^"']*["'][^>]*>[\s\S]*?<\/p>/gi,
      "<p><br></p>",
    )
    // TextAlign が `style="text-align: left;"` を付けるので、属性付きの段落も対象にする
    .replace(/<p\b[^>]*>(?:\s|&nbsp;|\u00a0)*<\/p>/gi, "<p><br></p>")
    .replace(
      /<p\b[^>]*>(?:\s|&nbsp;|\u00a0)*(?:<br\b[^>]*>\s*)+<\/p>/gi,
      "<p><br></p>",
    );
}

/** 空段落だけの HTML（エディタが空のときの getHTML） */
function isOnlyEmptyParagraphs(html: string): boolean {
  return /^(?:<p\b[^>]*>(?:\s|&nbsp;|\u00a0|<br\b[^>]*>)*<\/p>\s*)+$/i.test(html);
}

function isVisuallyEmptyParagraph(node: HTMLElement): boolean {
  if (node.nodeName !== "P") return false;
  const children = Array.from(node.childNodes);
  for (const child of children) {
    if (child.nodeName === "BR") continue;
    if (child.nodeType === 3) {
      const text = (child.textContent ?? "")
        .replace(/\u00a0/g, " ")
        .replace(/\u200b/g, "")
        .trim();
      if (text) return false;
      continue;
    }
    // テキスト／BR 以外の要素があれば空ではない
    return false;
  }
  return true;
}

/** TipTap のブロック画像、または画像だけの段落 */
function isImageLikeNode(node: ChildNode | null): boolean {
  if (!node || node.nodeType !== 1) return false;
  const el = node as HTMLElement;
  if (el.nodeName === "IMG" || el.nodeName === "FIGURE" || el.nodeName === "VIDEO") {
    return true;
  }
  // リンクカードも画像と同じく、隣の空段落を空行として残さない
  if (el.nodeName === "DIV" && el.hasAttribute("data-link-card")) return true;
  if (el.nodeName === "IFRAME" || (el.nodeName === "DIV" && el.hasAttribute("data-youtube-id"))) return true;
  if (el.nodeName !== "P") return false;
  const text = (el.textContent ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\u200b/g, "")
    .trim();
  if (text) return false;
  const elements = Array.from(el.children).filter((c) => c.nodeName !== "BR");
  return elements.length === 1 && elements[0]!.nodeName === "IMG";
}

function adjacentElementSibling(
  node: HTMLElement,
  direction: "previous" | "next",
): Element | null {
  let sibling: ChildNode | null =
    direction === "previous" ? node.previousSibling : node.nextSibling;
  while (sibling) {
    if (sibling.nodeType === 1) return sibling as Element;
    if (sibling.nodeType === 3 && (sibling.textContent ?? "").trim()) {
      return null;
    }
    sibling =
      direction === "previous" ? sibling.previousSibling : sibling.nextSibling;
  }
  return null;
}

/**
 * TipTap はブロック画像の直前・直後に空段落を残すことがある。
 * これを空白行として保存すると「写真の上に空行」になるので捨てる。
 */
function isEmptyParagraphBesideImage(node: HTMLElement): boolean {
  return (
    isImageLikeNode(adjacentElementSibling(node, "previous")) ||
    isImageLikeNode(adjacentElementSibling(node, "next"))
  );
}

turndown.addRule("emptyParagraph", {
  filter(node) {
    return (
      node.nodeType === 1 && isVisuallyEmptyParagraph(node as HTMLElement)
    );
  },
  replacement(_content, node) {
    const el = node as HTMLElement;
    if (isEmptyParagraphBesideImage(el)) {
      return "\n\n";
    }
    return "\n\n&nbsp;\n\n";
  },
});

/** `&nbsp;` / rt-blank スペーサーを TipTap の空段落へ */
function spacerParagraphsToEditorHtml(html: string): string {
  return html
    .replace(
      /<p\b[^>]*class=["'][^"']*\brt-blank\b[^"']*["'][^>]*>[\s\S]*?<\/p>/gi,
      "<p><br></p>",
    )
    .replace(/<p>(?:&nbsp;|\u00a0|\s)*<\/p>/gi, "<p><br></p>");
}

/** Markdown 上で画像直前・直後の `&nbsp;` スペーサーを除去 */
function stripNbspBesideImagesInMarkdown(md: string): string {
  return md
    .replace(/(?:^|\n)&nbsp;\n+(?=!\[[^\]]*\]\()/g, "\n")
    .replace(/(!\[[^\]]*\]\([^)]+\))\n+&nbsp;(?=\n|$)/g, "$1");
}

/**
 * TipTap / marked が画像の前後に残す空段落を HTML から除去。
 * marked は `![](...)` を `<p><img></p>` にしやすく、TipTap（block image）は
 * それを空の `<p></p>` + `<img>` に分解して「写真の上の空行」になる。
 */
export function stripEmptyParagraphsBesideImagesInHtml(html: string): string {
  return (
    html
      // 画像だけの段落 → ブロック画像（空段落を残さない）
      .replace(
        /<p\b[^>]*>(?:\s|&nbsp;|\u00a0)*<img\b([^>]*)>(?:\s|&nbsp;|\u00a0)*<\/p>/gi,
        "<img$1>",
      )
      .replace(
        /<p\b[^>]*>(?:\s|&nbsp;|\u00a0)*(<video\b[\s\S]*?<\/video>)(?:\s|&nbsp;|\u00a0)*<\/p>/gi,
        "$1",
      )
      // 画像直前の空段落
      .replace(
        /<p>(?:\s|&nbsp;|\u00a0)*(?:<br\b[^>]*>\s*)*<\/p>\s*(?=<img\b|<figure\b|<video\b)/gi,
        "",
      )
      // 画像直後の空段落（保存・再読込時の余分なスペーサー）
      .replace(
        /(<img\b[^>]*>)\s*<p>(?:\s|&nbsp;|\u00a0)*(?:<br\b[^>]*>\s*)*<\/p>/gi,
        "$1",
      )
      .replace(
        /(<\/video>)\s*<p>(?:\s|&nbsp;|\u00a0)*(?:<br\b[^>]*>\s*)*<\/p>/gi,
        "$1",
      )
      .replace(
        /(<\/figure>)\s*<p>(?:\s|&nbsp;|\u00a0)*(?:<br\b[^>]*>\s*)*<\/p>/gi,
        "$1",
      )
      .replace(
        /<p\b[^>]*>\s*(<figure\b[\s\S]*?<\/figure>)\s*<\/p>/gi,
        "$1",
      )
  );
}

/**
 * 公開 HTML 用: スペーサー段落を rt-blank にし、通常の段落マージンと
 * 行の高さが二重に乗らないようにする。
 */
export function applyBlankParagraphClass(html: string): string {
  return html.replace(
    /<p>(?:&nbsp;|\u00a0)<\/p>/gi,
    '<p class="rt-blank"><br></p>',
  );
}

/**
 * `:::align-center` ブロックを `style="text-align"` 付き HTML にする。
 * 中の Markdown（太字・リンクなど）は先に HTML へ展開する。
 */
export function expandAlignBlocks(md: string): string {
  return md.replace(
    /^:::align-(center|right)\n([\s\S]*?)\n:::$/gm,
    (_match, align: string, inner: string) => {
      const html = marked.parse(inner.trim(), { async: false }) as string;
      return html.replace(
        /<(p|h[1-3])\b([^>]*)>/gi,
        (full, tag: string, rest: string) => {
          if (/text-align\s*:/i.test(rest)) return full;
          return `<${tag}${rest} style="text-align: ${align}">`;
        },
      );
    },
  );
}

/**
 * 1 段落まるごとの `[](youtube:ID)`（marked では空のリンク段落）を、
 * エディタの YouTube ブロックとして読める要素にする（段落の殻を残さない）。
 */
function youtubeShortcodeParagraphsToBlocks(html: string): string {
  return html.replace(
    /<p>\s*<a\b[^>]*\bhref=(["'])youtube:([\w-]{11})\1[^>]*>[^<]*<\/a>\s*<\/p>/gi,
    (_m, _q, id: string) => `<div data-youtube-id="${id}"></div>`,
  );
}

/** Markdown → HTML for TipTap initial / sync content. */
export function markdownToEditorHtml(md: string): string {
  const trimmed = stripNbspBesideImagesInMarkdown(expandAlignBlocks(md.trim()));
  if (!trimmed) return "";
  const parsed = marked.parse(trimmed, { async: false }) as string;
  return stripEmptyParagraphsBesideImagesInHtml(
    spacerParagraphsToEditorHtml(youtubeShortcodeParagraphsToBlocks(parsed)),
  );
}

/** TipTap HTML → Markdown for bio_md storage. */
export function editorHtmlToMarkdown(html: string): string {
  const trimmed = html.trim();
  if (!trimmed || isOnlyEmptyParagraphs(trimmed)) {
    return "";
  }
  const normalized = normalizeEmptyParagraphsForTurndown(trimmed);
  return turndown.turndown(normalized).trim();
}

function looksLikeHtml(value: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(value);
}

/**
 * Google Calendar の description（多くは HTML）→ エディタ用 Markdown。
 * 素のテキストはそのまま扱う。
 */
export function googleDescriptionToMarkdown(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (looksLikeHtml(trimmed)) {
    return editorHtmlToMarkdown(trimmed);
  }
  return trimmed;
}

/** エディタ Markdown → Google Calendar に渡す HTML。 */
export function markdownToGoogleDescription(md: string): string {
  return markdownToEditorHtml(md);
}
