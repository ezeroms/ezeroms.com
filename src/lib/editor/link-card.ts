/**
 * 本文のリンクカード（URL + OGP 情報）の共通処理。
 * エディタ（クライアント）と保存処理（サーバー）の両方から使う。
 */

export type LinkCardAttrs = {
  url: string;
  title: string;
  description: string;
  image: string;
  siteName: string;
};

const MAX_TEXT = 300;
const MAX_URL = 2048;

/** http(s) の絶対 URL だけを正規化して返す。それ以外は null。 */
export function normalizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_URL) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (!parsed.hostname) return null;
  return parsed.href;
}

/**
 * 貼り付けたテキストが「URL ひとつだけ」なら正規化した URL を返す。
 * 前後の空白は許すが、文中の空白や改行があれば null。
 */
export function standaloneUrl(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  return normalizeHttpUrl(trimmed);
}

function cleanText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const text = raw.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text;
}

/** 外部から来た属性を安全な形にそろえる。URL が不正なら null。 */
export function sanitizeLinkCardAttrs(
  raw: Partial<Record<keyof LinkCardAttrs, unknown>> | null | undefined,
): LinkCardAttrs | null {
  const url = normalizeHttpUrl(raw?.url);
  if (!url) return null;
  return {
    url,
    title: cleanText(raw?.title),
    description: cleanText(raw?.description),
    image: normalizeHttpUrl(raw?.image) ?? "",
    siteName: cleanText(raw?.siteName),
  };
}

export function linkCardHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** 表示用タイトル（OGP タイトルが無いときはホスト名） */
export function linkCardDisplayTitle(attrs: LinkCardAttrs): string {
  return attrs.title || linkCardHost(attrs.url) || attrs.url;
}

/**
 * HTML 属性・テキスト用のエスケープ。
 * 保存時の Markdown 前処理（バックスラッシュ解除・``` 正規化）や、公開時の
 * 「HTML に残った生 Markdown」検出（`![` `](` など）に巻き込まれないよう、
 * `\` `` ` `` `[` `]` も実体参照にする。
 */
export function escapeCardHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/\\/g, "&#92;")
    .replace(/`/g, "&#96;")
    .replace(/\[/g, "&#91;")
    .replace(/\]/g, "&#93;");
}

/**
 * 公開 HTML（と Markdown 中の生 HTML ブロック）としてのカード。
 * - 1 行で出す（Markdown の HTML ブロックは空行で終わるため）
 * - 中身は span だけにする（抜粋処理が `<div class="body-link-card">…</div>` を
 *   最短一致で取り除けるように、内側に div を入れない）
 */
export function linkCardHtml(input: LinkCardAttrs): string {
  const attrs = sanitizeLinkCardAttrs(input);
  if (!attrs) return "";
  const e = escapeCardHtml;
  const site = attrs.siteName || linkCardHost(attrs.url);
  const description = attrs.description
    ? `<span class="body-link-card__description">${e(attrs.description)}</span>`
    : "";
  const thumb = attrs.image
    ? `<span class="body-link-card__thumb"><img src="${e(attrs.image)}" alt="" loading="lazy" decoding="async"></span>`
    : "";
  return (
    `<div class="body-link-card" data-link-card="" data-url="${e(attrs.url)}" data-title="${e(attrs.title)}" data-description="${e(attrs.description)}" data-image="${e(attrs.image)}" data-site-name="${e(attrs.siteName)}">` +
    `<a class="body-link-card__link" href="${e(attrs.url)}" target="_blank" rel="noopener noreferrer">` +
    `<span class="body-link-card__body">` +
    `<span class="body-link-card__title">${e(linkCardDisplayTitle(attrs))}</span>` +
    description +
    `<span class="body-link-card__site">${e(site)}</span>` +
    `</span>` +
    thumb +
    `</a></div>`
  );
}

/** `<div data-link-card>` 要素から属性を読む（DOM がある環境用） */
export function readLinkCardElement(el: Element): LinkCardAttrs | null {
  return sanitizeLinkCardAttrs({
    url: el.getAttribute("data-url") ?? el.querySelector("a")?.getAttribute("href"),
    title: el.getAttribute("data-title"),
    description: el.getAttribute("data-description"),
    image: el.getAttribute("data-image"),
    siteName: el.getAttribute("data-site-name"),
  });
}

/** 公開 HTML からリンクカードを取り除く（抜粋・サムネイル抽出用） */
export function stripLinkCards(html: string): string {
  return html.replace(
    /<div\b[^>]*\bclass="body-link-card"[^>]*>[\s\S]*?<\/div>/gi,
    " ",
  );
}
