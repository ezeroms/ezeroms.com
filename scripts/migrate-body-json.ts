/**
 * diary / column の本文を Tiptap JSON（body_json）に移す。
 *
 *   npm run migrate:body-json                 # 確認だけ（DB は読むだけ）
 *   npm run migrate:body-json -- --apply      # body_json が空の行に書き込む
 *   npm run migrate:body-json -- --report out.json   # 行ごとの結果を書き出す
 *
 * 書き込むのは body_json だけ。公開中の body_html は変えない
 * （次に管理画面で保存したときに JSON から作り直される）。
 * 「保存し直すと文字・画像・リンクが変わる」行があれば一覧にし、--apply でも書き込まない。
 */
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import { htmlToEditableMarkdown } from "../src/lib/admin/content";
import { checkMigration, type MigrationCheck } from "../src/lib/editor/migration-check";

dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const force = args.includes("--force");
const reportIndex = args.indexOf("--report");
const reportPath = reportIndex >= 0 ? args[reportIndex + 1] : null;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}
const sb = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type Table = "diary" | "column";
type Row = { slug: string; body_html: string | null; body_md?: string | null; body_json: unknown };

/** 管理画面が今その記事を開くときと同じ Markdown */
function sourceMarkdown(table: Table, row: Row): string {
  const html = row.body_html ?? "";
  if (table === "diary") return (row.body_md ?? "").trim() || htmlToEditableMarkdown(html);
  return htmlToEditableMarkdown(html);
}

let hasBodyJsonColumn = true;

async function loadRows(table: Table): Promise<Row[]> {
  const base = table === "diary" ? "slug, body_html, body_md" : "slug, body_html";
  const columns = hasBodyJsonColumn ? `${base}, body_json` : base;
  const rows: Row[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await sb
      .from(table)
      .select(columns)
      .eq("is_deleted", false)
      .order("slug")
      .range(from, from + 499);
    if (error && hasBodyJsonColumn && error.message.includes("body_json")) {
      // マイグレーション前（列がまだ無い）でも確認だけはできるように
      if (apply) throw new Error("body_json 列がありません。先に supabase/migrations/20261210120000_body_json.sql を適用してください");
      console.warn("body_json 列がまだ無いので、全行を未移行として確認します\n");
      hasBodyJsonColumn = false;
      return loadRows(table);
    }
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...((data ?? []) as unknown as Row[]));
    if (!data || data.length < 500) break;
  }
  return rows;
}

type Result = { table: Table; slug: string; skipped: boolean; check: Omit<MigrationCheck, "json" | "nextHtml"> };

function isRisky(check: MigrationCheck): boolean {
  return Boolean(check.error) || check.textChanged || check.mediaChanged || check.linksChanged;
}

async function run() {
  const results: Result[] = [];
  let written = 0;

  for (const table of ["diary", "column"] as const) {
    const rows = await loadRows(table);
    for (const row of rows) {
      const skipped = row.body_json != null && !force;
      const check = checkMigration(sourceMarkdown(table, row), row.body_html ?? "");
      const { json, nextHtml: _nextHtml, ...summary } = check;
      results.push({ table, slug: row.slug, skipped, check: summary });

      if (apply && !skipped && json && !isRisky(check)) {
        const { error } = await sb.from(table).update({ body_json: json }).eq("slug", row.slug);
        if (error) throw new Error(`${table}/${row.slug}: ${error.message}`);
        written++;
      }
    }
  }

  const count = (pred: (r: Result) => boolean) => results.filter(pred).length;
  console.log(`対象: ${results.length} 行（diary ${count((r) => r.table === "diary")} / column ${count((r) => r.table === "column")}）`);
  console.log(`  すでに body_json あり（スキップ）: ${count((r) => r.skipped)}`);
  console.log(`  変換エラー: ${count((r) => Boolean(r.check.error))}`);
  console.log(`  保存し直すと本文の文字が変わる: ${count((r) => r.check.textChanged)}`);
  console.log(`  保存し直すと画像・動画が変わる: ${count((r) => r.check.mediaChanged)}`);
  console.log(`  保存し直すとリンク先が変わる: ${count((r) => r.check.linksChanged)}`);
  console.log(`  公開 HTML が保存済みと完全一致: ${count((r) => r.check.sameAsStored)}`);
  console.log(`  旧経路の再保存と異なる（文字化け修正の対象）: ${count((r) => !r.check.sameAsLegacyResave)}`);

  const risky = results.filter((r) => r.check.error || r.check.textChanged || r.check.mediaChanged || r.check.linksChanged);
  if (risky.length) {
    console.log("\n要確認（--apply でも書き込まない）:");
    for (const r of risky.slice(0, 50)) {
      const flags = [
        r.check.error && `error: ${r.check.error}`,
        r.check.textChanged && "文字",
        r.check.mediaChanged && "画像",
        r.check.linksChanged && "リンク",
      ].filter(Boolean);
      console.log(`  ${r.table}/${r.slug}: ${flags.join(", ")}`);
    }
    if (risky.length > 50) console.log(`  …ほか ${risky.length - 50} 行`);
  }

  if (reportPath) {
    fs.writeFileSync(reportPath, JSON.stringify(results, null, 2));
    console.log(`\n行ごとの結果: ${reportPath}`);
  }
  console.log(apply ? `\n書き込み: ${written} 行` : "\n（確認のみ。書き込むには --apply）");
}

run().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
