/**
 * 本文 JSON（Tiptap ドキュメント）の検証と変換。サーバーで使う。
 *
 * 公開 HTML（body_html）は、これまでの保存経路と同じ
 *   JSON → エディタ HTML → Markdown（turndown）→ 公開 HTML（marked）
 * で作る。既存ブロックの公開 HTML は以前の保存結果と一致する
 * （例外は、以前の経路で書いた文字が化けていた箇所の修正だけ。テスト参照）。
 * 編集の正本は JSON なので、読み込み時の変換ロスは起きない。
 */
import { getSchema } from "@tiptap/core";
import { generateHTML, generateJSON } from "@tiptap/html/server";
import { editorMarkdownToHtml } from "@/lib/admin/content";
import {
  editorHtmlToMarkdown,
  markdownToEditorHtml,
} from "@/lib/admin/rich-text";
import { bodyExtensions, type BodyJson } from "@/lib/editor/extensions";

/** JSON 文字列としての上限（画像は URL なので本文だけならこれで十分） */
export const BODY_JSON_MAX_BYTES = 2 * 1024 * 1024;

const extensions = bodyExtensions();
const schema = getSchema(extensions);

export type ParseBodyJsonResult =
  | { ok: true; doc: BodyJson }
  | { ok: false; error: string };

/**
 * クライアントから来た body_json を検証する。
 * スキーマに無いノード・マーク、入れ子のルール違反、大きすぎる本文を弾く。
 */
export function parseBodyJson(input: unknown): ParseBodyJsonResult {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "本文の形式が不正です" };
  }
  let size: number;
  try {
    size = new TextEncoder().encode(JSON.stringify(input)).length;
  } catch {
    return { ok: false, error: "本文の形式が不正です" };
  }
  if (size > BODY_JSON_MAX_BYTES) {
    return { ok: false, error: "本文が大きすぎます" };
  }
  const doc = input as BodyJson;
  if (doc.type !== "doc") {
    return { ok: false, error: "本文の形式が不正です" };
  }
  try {
    const node = schema.nodeFromJSON(doc);
    node.check();
    // スキーマを通したものを正本にする（未知の属性などは落ちる）
    // ProseMirror の attrs は null プロトタイプのオブジェクト。Server Component から
    // Client Component に渡せず、jsonb にも素直に入らないので、ふつうのオブジェクトにする
    return { ok: true, doc: JSON.parse(JSON.stringify(node.toJSON())) as BodyJson };
  } catch (e) {
    return {
      ok: false,
      error: `本文の形式が不正です（${e instanceof Error ? e.message : "unknown"}）`,
    };
  }
}

/** 中身が空（空段落だけ）かどうか */
export function isBodyJsonEmpty(doc: BodyJson): boolean {
  const node = schema.nodeFromJSON(doc);
  let hasContent = false;
  node.descendants((child) => {
    if (hasContent) return false;
    if (child.isText) {
      if (child.text?.trim()) hasContent = true;
    } else if (child.isAtom) {
      // 画像・動画・カード・区切り線など
      hasContent = true;
    }
    return !hasContent;
  });
  return !hasContent;
}

export function bodyJsonToEditorHtml(doc: BodyJson): string {
  return generateHTML(doc, extensions);
}

/**
 * 末尾の空段落を落とす。エディタは末尾がカード・コードなどのとき
 * 自動で空段落を足す（TrailingNode）が、公開ページの末尾の空行にはしない。
 */
export function trimTrailingEmptyParagraphs(doc: BodyJson): BodyJson {
  const content = [...(doc.content ?? [])];
  while (content.length > 1) {
    const last = content[content.length - 1]!;
    if (last.type !== "paragraph" || (last.content?.length ?? 0) > 0) break;
    content.pop();
  }
  return { ...doc, content };
}

export function bodyJsonToMarkdown(doc: BodyJson): string {
  return editorHtmlToMarkdown(
    bodyJsonToEditorHtml(trimTrailingEmptyParagraphs(doc)),
  ).trim();
}

/** 公開 HTML */
export function bodyJsonToHtml(doc: BodyJson): string {
  return editorMarkdownToHtml(bodyJsonToMarkdown(doc));
}

/** 既存の Markdown 本文を、エディタで開いたときと同じ JSON にする */
export function markdownToBodyJson(md: string): BodyJson {
  const html = markdownToEditorHtml(md);
  const json = generateJSON(html || "<p></p>", extensions) as BodyJson;
  return pruneEmptyParagraphsBeforeMedia(json);
}

/**
 * エディタは読み込み時に「画像・動画の直前の空段落」を消している
 * （AdminRichTextEditor の pruneEmptyParagraphsBeforeImages）。移行でも同じにする。
 */
export function pruneEmptyParagraphsBeforeMedia(doc: BodyJson): BodyJson {
  const content = doc.content ?? [];
  const next = content.filter((node, index) => {
    if (node.type !== "paragraph" || (node.content?.length ?? 0) > 0) return true;
    const following = content[index + 1];
    return !(following?.type === "image" || following?.type === "video");
  });
  return { ...doc, content: next };
}

export type RenderedBody = {
  body_json: BodyJson;
  body_md: string;
  body_html: string;
};

/** 保存用に JSON から Markdown と公開 HTML をまとめて作る */
export function renderBody(doc: BodyJson): RenderedBody {
  const md = bodyJsonToMarkdown(doc);
  return { body_json: doc, body_md: md, body_html: editorMarkdownToHtml(md) };
}
