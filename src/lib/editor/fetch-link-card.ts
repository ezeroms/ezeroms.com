/**
 * 管理画面からリンクカードの OGP を取りに行く（クリップと同じ API を使う）。
 */
import {
  linkCardHost,
  sanitizeLinkCardAttrs,
  type LinkCardAttrs,
} from "@/lib/editor/link-card";

export const LINK_CARD_OGP_ENDPOINT = "/api/admin/clips/ogp/";

type OgpResponse = {
  ok?: boolean;
  title?: unknown;
  description?: unknown;
  image?: unknown;
  siteName?: unknown;
  error?: unknown;
};

export type FetchLinkCardResult =
  | { ok: true; attrs: LinkCardAttrs }
  | { ok: false; attrs: LinkCardAttrs; error: string };

/**
 * OGP を取ってカードの属性にする。
 * 失敗してもカードは作れるよう、タイトルにホスト名を入れた属性を返す
 * （タイトルが空のままだと、開くたびに取り直してしまうため）。
 */
export async function fetchLinkCardAttrs(
  url: string,
  fetchImpl: typeof fetch = fetch,
): Promise<FetchLinkCardResult | null> {
  const base = sanitizeLinkCardAttrs({ url });
  if (!base) return null;
  const fallback: LinkCardAttrs = { ...base, title: base.title || linkCardHost(base.url) };

  try {
    const res = await fetchImpl(
      `${LINK_CARD_OGP_ENDPOINT}?url=${encodeURIComponent(base.url)}`,
      { credentials: "same-origin" },
    );
    const data = (await res.json().catch(() => ({}))) as OgpResponse;
    if (!res.ok || data.ok === false) {
      return {
        ok: false,
        attrs: fallback,
        error: typeof data.error === "string" ? data.error : `HTTP ${res.status}`,
      };
    }
    const attrs = sanitizeLinkCardAttrs({
      url: base.url,
      title: data.title,
      description: data.description,
      image: data.image,
      siteName: data.siteName,
    })!;
    return { ok: true, attrs: { ...attrs, title: attrs.title || fallback.title } };
  } catch (e) {
    return {
      ok: false,
      attrs: fallback,
      error: e instanceof Error ? e.message : "network error",
    };
  }
}
