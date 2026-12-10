/**
 * 本文エディタのスキーマ（ノード・マークの定義）。
 *
 * React を含まないので、サーバーの保存処理（JSON → HTML）と
 * クライアントのエディタが同じ定義を共有できる。
 * エディタ側はここで作ったノードを `.extend({ addNodeView })` して見た目だけ足す。
 */
import { Node, mergeAttributes, type AnyExtension, type JSONContent } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import TextAlign from "@tiptap/extension-text-align";
import StarterKit from "@tiptap/starter-kit";
import {
  linkCardDisplayTitle,
  linkCardHost,
  readLinkCardElement,
  sanitizeLinkCardAttrs,
  type LinkCardAttrs,
} from "@/lib/editor/link-card";
import {
  isValidYoutubeId,
  youtubeEmbedSrc,
  youtubeIdFrom,
} from "@/lib/editor/youtube";

/** DOM 実装（ブラウザ / happy-dom / jsdom）に依存しない要素判定 */
function asElement(node: unknown): Element | null {
  if (!node || typeof node !== "object") return null;
  const el = node as Element;
  return typeof el.getAttribute === "function" &&
    typeof el.querySelector === "function"
    ? el
    : null;
}

/** autolink は維持しつつ、マーク終端で isActive が残り続けないようにする */
export const BodyLink = Link.extend({
  inclusive() {
    return false;
  },
});

/**
 * ブロック画像。title を注釈として保持する。
 * 保存 HTML は通常の `<img title>`（公開側で figure 化する）。
 */
export const BodyImage = Image.extend({
  atom: true,
  parseHTML() {
    return [
      {
        tag: "figure",
        getAttrs(node) {
          const el = asElement(node);
          if (!el) return false;
          const img = el.querySelector("img");
          if (!img) return false;
          const src = img.getAttribute("src");
          if (!src) return false;
          const caption = (
            img.getAttribute("title") ||
            el.querySelector("figcaption")?.textContent ||
            ""
          ).trim();
          return {
            src,
            alt: img.getAttribute("alt"),
            title: caption || null,
            width: img.getAttribute("width"),
            height: img.getAttribute("height"),
          };
        },
      },
      ...(this.parent?.() ?? []),
    ];
  },
});

export const BodyVideo = Node.create({
  name: "video",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      src: { default: null },
    };
  },
  parseHTML() {
    return [{ tag: "video[src]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "video",
      mergeAttributes(HTMLAttributes, {
        controls: "true",
        playsinline: "true",
        preload: "metadata",
        loop: "true",
      }),
    ];
  },
});

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    linkCard: {
      /** 現在位置にリンクカードを入れる（URL が不正なら何もしない） */
      insertLinkCard: (attrs: Partial<LinkCardAttrs> & { url: string }) => ReturnType;
    };
  }
}

/** URL の OGP をカードで見せるブロック */
export const LinkCard = Node.create({
  name: "linkCard",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      url: { default: "" },
      title: { default: "" },
      description: { default: "" },
      image: { default: "" },
      siteName: { default: "" },
    };
  },
  parseHTML() {
    return [
      {
        tag: "div[data-link-card]",
        getAttrs(node) {
          const el = asElement(node);
          if (!el) return false;
          return readLinkCardElement(el) ?? false;
        },
      },
    ];
  },
  renderHTML({ node }) {
    const attrs = sanitizeLinkCardAttrs(node.attrs as LinkCardAttrs);
    if (!attrs) return ["div", { "data-link-card-invalid": "" }];
    const site = attrs.siteName || linkCardHost(attrs.url);
    const body: unknown[] = [
      "span",
      { class: "body-link-card__body" },
      ["span", { class: "body-link-card__title" }, linkCardDisplayTitle(attrs)],
    ];
    if (attrs.description) {
      body.push(["span", { class: "body-link-card__description" }, attrs.description]);
    }
    body.push(["span", { class: "body-link-card__site" }, site]);
    const link: unknown[] = [
      "a",
      {
        class: "body-link-card__link",
        href: attrs.url,
        target: "_blank",
        rel: "noopener noreferrer",
      },
      body,
    ];
    if (attrs.image) {
      link.push([
        "span",
        { class: "body-link-card__thumb" },
        ["img", { src: attrs.image, alt: "", loading: "lazy", decoding: "async" }],
      ]);
    }
    return [
      "div",
      {
        class: "body-link-card",
        "data-link-card": "",
        "data-url": attrs.url,
        "data-title": attrs.title,
        "data-description": attrs.description,
        "data-image": attrs.image,
        "data-site-name": attrs.siteName,
      },
      link,
    ] as never;
  },
  addCommands() {
    return {
      insertLinkCard:
        (input) =>
        ({ commands }) => {
          const attrs = sanitizeLinkCardAttrs(input);
          if (!attrs) return false;
          return commands.insertContent({ type: this.name, attrs });
        },
    };
  },
});

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    youtube: {
      /** YouTube の URL / ID から埋め込みを入れる（取れなければ何もしない） */
      insertYoutube: (urlOrId: string) => ReturnType;
    };
  }
}

/**
 * YouTube 埋め込み。
 * 既存記事の `<iframe>`・`div.youtube-embed`・`[](youtube:ID)` を読み込める。
 */
export const YoutubeEmbed = Node.create({
  name: "youtube",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      videoId: { default: null },
    };
  },
  parseHTML() {
    const fromElement = (node: unknown) => {
      const el = asElement(node);
      if (!el) return false;
      const id =
        el.getAttribute("data-youtube-id") ||
        youtubeIdFrom(el.getAttribute("href")) ||
        youtubeIdFrom(el.getAttribute("src")) ||
        youtubeIdFrom(el.querySelector("iframe")?.getAttribute("src"));
      return isValidYoutubeId(id) ? { videoId: id } : false;
    };
    return [
      { tag: "div[data-youtube-id]", getAttrs: fromElement, priority: 1000 },
      { tag: "div.youtube-embed", getAttrs: fromElement, priority: 1000 },
      { tag: "iframe[src]", getAttrs: fromElement, priority: 1000 },
      // `[](youtube:ID)` を marked が HTML にしたもの（リンクより先に拾う）
      { tag: 'a[href^="youtube:"]', getAttrs: fromElement, priority: 1000 },
    ];
  },
  renderHTML({ node }) {
    const id = node.attrs.videoId as string | null;
    if (!isValidYoutubeId(id)) return ["div", { "data-youtube-invalid": "" }];
    return [
      "div",
      { class: "youtube-embed", "data-youtube-id": id },
      [
        "iframe",
        {
          src: youtubeEmbedSrc(id),
          title: "YouTube video",
          allow:
            "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share",
          allowfullscreen: "true",
          loading: "lazy",
          referrerpolicy: "strict-origin-when-cross-origin",
        },
      ],
    ];
  },
  addCommands() {
    return {
      insertYoutube:
        (urlOrId) =>
        ({ commands }) => {
          const videoId = isValidYoutubeId(urlOrId) ? urlOrId : youtubeIdFrom(urlOrId);
          if (!videoId) return false;
          return commands.insertContent({ type: this.name, attrs: { videoId } });
        },
    };
  },
});

export type BodyExtensionOverrides = {
  image?: typeof BodyImage;
  video?: typeof BodyVideo;
  linkCard?: typeof LinkCard;
  youtube?: typeof YoutubeEmbed;
  /** エディタだけで使う拡張（Placeholder・スラッシュメニューなど） */
  extra?: AnyExtension[];
};

/**
 * 本文のスキーマを作る拡張一式。
 * サーバーでは引数なし、エディタではノードビュー付きのノードを渡す。
 */
export function bodyExtensions(overrides: BodyExtensionOverrides = {}): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      // StarterKit 同梱の Link と二重登録しない
      link: false,
    }),
    BodyLink.configure({
      openOnClick: false,
      autolink: true,
      defaultProtocol: "https",
      // `[曲名](spotify:track/…)` / `[](youtube:…)` は公開時に埋め込みになる書き方なので、
      // リンクとして残す（既定では未知のスキームとして消される）
      isAllowedUri: (url, ctx) =>
        ctx.defaultValidate(url) || /^(?:spotify|youtube):[\w/:-]+$/i.test(url.trim()),
      HTMLAttributes: {
        // 色は親の [&_a] で制御。下線は付けない
        class: null,
      },
    }),
    overrides.video ?? BodyVideo,
    (overrides.image ?? BodyImage).configure({
      inline: false,
      allowBase64: false,
      HTMLAttributes: {
        class: "max-h-80 w-auto rounded-md",
      },
    }),
    overrides.linkCard ?? LinkCard,
    overrides.youtube ?? YoutubeEmbed,
    TextAlign.configure({
      types: ["heading", "paragraph"],
      alignments: ["left", "center", "right"],
      defaultAlignment: "left",
    }),
    ...(overrides.extra ?? []),
  ];
}

export type BodyJson = JSONContent & { type: "doc" };
