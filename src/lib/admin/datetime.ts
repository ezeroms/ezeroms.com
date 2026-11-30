/** 管理画面のフォームで使う日付・日時の変換 */

/** ISO 日時を datetime-local 用の文字列（ローカル時刻）にする */
export function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** いまのローカル時刻を datetime-local 用文字列にする（新規作成フォームの初期値向け） */
export function nowDatetimeLocalValue(d = new Date()): string {
  return toDatetimeLocalValue(d.toISOString());
}

/** date / date-only フィールド用。先頭 10 文字（YYYY-MM-DD）だけ残す。 */
export function dateOnlyValue(raw?: string | null): string {
  if (!raw?.trim()) return "";
  return raw.trim().slice(0, 10);
}
