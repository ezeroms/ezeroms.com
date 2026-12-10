/**
 * 既存記事を本文 JSON に移すときの検証。
 * 「JSON にして保存し直したら、公開ページの文字・画像・リンクが変わるか」を行ごとに調べる。
 */
import { markdownToHtml } from "@/lib/admin/content";
import {
  bodyJsonToHtml,
  bodyJsonToMarkdown,
  markdownToBodyJson,
  parseBodyJson,
} from "@/lib/editor/body-json";
import type { BodyJson } from "@/lib/editor/extensions";
import { htmlToPlainText } from "@/lib/content/html-plain";
import { sanitizeBody } from "@/lib/html";

export type MigrationCheck = {
  json: BodyJson | null;
  error: string | null;
  /** 新しい経路で保存し直したときの公開 HTML */
  nextHtml: string;
  /** 新しい経路の HTML が保存済みの body_html と完全に同じ */
  sameAsStored: boolean;
  /** 旧経路で保存し直した場合と同じ（違いは旧経路の文字化けの修正だけのはず） */
  sameAsLegacyResave: boolean;
  /** 公開ページに出る文字（タグを除いた中身）が今と変わる */
  textChanged: boolean;
  /** 公開ページの画像・動画・埋め込みの URL の並びが今と変わる */
  mediaChanged: boolean;
  /** 公開ページのリンク先 URL の並びが今と変わる */
  linksChanged: boolean;
};

function attrValues(html: string, tag: string, attr: string): string[] {
  const re = new RegExp(`<${tag}\\b[^>]*\\s${attr}=["']([^"']*)["']`, "gi");
  return [...html.matchAll(re)].map((m) => m[1]!.replace(/&amp;/g, "&"));
}

function mediaSources(html: string): string[] {
  return [
    ...attrValues(html, "img", "src"),
    ...attrValues(html, "video", "src"),
    ...attrValues(html, "iframe", "src"),
  ];
}

function normalizedText(html: string): string {
  return htmlToPlainText(html).replace(/\s+/g, "");
}

export function checkMigration(sourceMd: string, storedHtml: string): MigrationCheck {
  let json: BodyJson;
  try {
    json = markdownToBodyJson(sourceMd);
  } catch (e) {
    return failed(e instanceof Error ? e.message : String(e));
  }
  const parsed = parseBodyJson(json);
  if (!parsed.ok) return failed(parsed.error);

  const nextHtml = bodyJsonToHtml(parsed.doc);
  const legacyHtml = markdownToHtml(bodyJsonToMarkdown(parsed.doc));
  // 比べるのは「読者に見えるもの」= 公開ページの表示処理（sanitizeBody）を通した後
  const shownNow = sanitizeBody(storedHtml);
  const shownNext = sanitizeBody(nextHtml);
  return {
    json: parsed.doc,
    error: null,
    nextHtml,
    sameAsStored: nextHtml.trim() === storedHtml.trim(),
    sameAsLegacyResave: nextHtml === legacyHtml,
    textChanged: normalizedText(shownNext) !== normalizedText(shownNow),
    mediaChanged: mediaSources(shownNext).join("\n") !== mediaSources(shownNow).join("\n"),
    linksChanged: attrValues(shownNext, "a", "href").join("\n") !== attrValues(shownNow, "a", "href").join("\n"),
  };

  function failed(error: string): MigrationCheck {
    return {
      json: null,
      error,
      nextHtml: "",
      sameAsStored: false,
      sameAsLegacyResave: false,
      textChanged: true,
      mediaChanged: true,
      linksChanged: true,
    };
  }
}
