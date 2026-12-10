/**
 * 保存 API に来た本文（body_json か、旧クライアントの body_md）を、
 * DB に書く body_json / body_md / body_html にそろえる。
 */
import { markdownToHtml } from "@/lib/admin/content";
import {
  isBodyJsonEmpty,
  markdownToBodyJson,
  parseBodyJson,
  renderBody,
} from "@/lib/editor/body-json";
import type { BodyJson } from "@/lib/editor/extensions";

export type BodyInput = {
  body_json?: unknown;
  body_md?: unknown;
};

export type ResolvedBody =
  | { ok: true; body_json: BodyJson; body_md: string; body_html: string }
  | { ok: false; error: string };

const EMPTY_BODY = "本文を入力してください";

export function resolveBodyInput(input: BodyInput): ResolvedBody {
  if (input.body_json !== undefined && input.body_json !== null) {
    const parsed = parseBodyJson(input.body_json);
    if (!parsed.ok) return parsed;
    if (isBodyJsonEmpty(parsed.doc)) return { ok: false, error: EMPTY_BODY };
    return { ok: true, ...renderBody(parsed.doc) };
  }

  // 旧クライアント（Markdown だけ送ってくる）向け。公開 HTML は以前と同じ経路で作る
  const bodyMd = typeof input.body_md === "string" ? input.body_md.trim() : "";
  if (!bodyMd) return { ok: false, error: EMPTY_BODY };
  return {
    ok: true,
    body_json: markdownToBodyJson(bodyMd),
    body_md: bodyMd,
    body_html: markdownToHtml(bodyMd),
  };
}

/** 編集画面の初期値: 保存済み JSON があればそれを、なければ null（エディタが Markdown から開く） */
export function storedBodyJson(raw: unknown): BodyJson | null {
  if (!raw) return null;
  const parsed = parseBodyJson(raw);
  return parsed.ok ? parsed.doc : null;
}
