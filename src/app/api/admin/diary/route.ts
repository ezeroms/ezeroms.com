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
    .from("diary")
    .select("id, slug, date, diary_tag, status, published_at, updated_at")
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
      date?: string;
      tags?: string;
      og_image?: string;
      status?: "draft" | "published" | "archived";
      slug?: string;
    };

    const resolved = resolveBodyInput(body);
    if (!resolved.ok) {
      return NextResponse.json({ error: resolved.error }, { status: 400 });
    }

    const dateInput = body.date?.trim() || new Date().toISOString();
    const dateIso = new Date(dateInput).toISOString();
    if (Number.isNaN(new Date(dateInput).getTime())) {
      return NextResponse.json({ error: "日付が不正です" }, { status: 400 });
    }

    const status = body.status === "published" ? "published" : "draft";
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
      date: dateIso,
      diary_month: [month],
      diary_tag: tags,
      og_image: ogImage,
      body_json: resolved.body_json,
      body_md: resolved.body_md,
      body_html: resolved.body_html,
      status,
      published_at: status === "published" ? dateIso : null,
      updated_at: now,
      is_deleted: false,
    };

    const { data, error } = await getSupabaseAdmin()
      .from("diary")
      .insert(row)
      .select("id, slug, date, status")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    revalidatePath("/diary");
    revalidatePath(`/diary/${slug}`);
    revalidatePath(`/diary_month/${month}`);

    return NextResponse.json({ ok: true, item: data });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Create failed" },
      { status: 500 },
    );
  }
}
