import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import {
  generateContentSlug,
  monthKeyFromDate,
  parseTagList,
} from "@/lib/admin/content";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { requireAdminSession } from "@/lib/admin/require-admin";
import { resolveBodyInput, type BodyInput } from "@/lib/admin/body-input";

export async function GET() {
  const auth = await requireAdminSession();
  if (auth.error) return auth.error;

  const { data, error } = await getSupabaseAdmin()
    .from("column")
    .select(
      "id, slug, title, date, column_tag, status, published_at, updated_at",
    )
    .eq("is_deleted", false)
    .order("date", { ascending: false })
    .limit(40);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ items: data ?? [] });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminSession();
  if (auth.error) return auth.error;

  try {
    const body = (await request.json()) as BodyInput & {
      title?: string;
      date?: string;
      tags?: string;
      og_image?: string;
      status?: "draft" | "published" | "archived";
      slug?: string;
    };

    const title = (body.title ?? "").trim();
    if (!title) {
      return NextResponse.json({ error: "タイトルを入力してください" }, { status: 400 });
    }

    const resolved = resolveBodyInput(body);
    if (!resolved.ok) {
      return NextResponse.json({ error: resolved.error }, { status: 400 });
    }

    const dateInput = body.date?.trim() || new Date().toISOString();
    const dateIso = new Date(dateInput).toISOString();
    if (Number.isNaN(new Date(dateInput).getTime())) {
      return NextResponse.json({ error: "日付が不正です" }, { status: 400 });
    }

    const status = body.status === "draft" ? "draft" : "published";
    const slug =
      (body.slug?.trim() && /^[a-z0-9-]+$/i.test(body.slug.trim())
        ? body.slug.trim()
        : null) || generateContentSlug();
    const month = monthKeyFromDate(dateIso);
    const tags = parseTagList(body.tags ?? "");
    const ogImage = (body.og_image ?? "").trim();
    const now = new Date().toISOString();

    const row = {
      slug,
      title,
      date: dateIso,
      column_month: [month],
      column_tag: tags,
      og_image: ogImage,
      // column には body_md 列が無いので JSON と公開 HTML だけ持つ
      body_json: resolved.body_json,
      body_html: resolved.body_html,
      status,
      published_at: status === "published" ? dateIso : null,
      updated_at: now,
      is_deleted: false,
    };

    const { data, error } = await getSupabaseAdmin()
      .from("column")
      .insert(row)
      .select("id, slug, title, date, status")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    revalidatePath("/column");
    revalidatePath(`/column/${slug}/`);

    return NextResponse.json({ ok: true, item: data });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Create failed" },
      { status: 500 },
    );
  }
}
