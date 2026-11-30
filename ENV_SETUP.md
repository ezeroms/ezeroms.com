# 環境変数セットアップ（Supabase）

## 1. ファイル

```bash
cp .env.example .env.local
```

既存の Contentful 用 `.env` がある場合は `CONTENTFUL_*` を転記してよい（移行用）。

## 2. Supabase

1. https://supabase.com でプロジェクト作成
2. **Project Settings → API**
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon` `public` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`（管理画面ログイン用）
   - `service_role` secret → `SUPABASE_SERVICE_ROLE_KEY`（**公開しない**）
3. **Account → Access Tokens** で Personal Access Token を発行 → `SUPABASE_ACCESS_TOKEN`（`npm run db:apply` 用。Vercel には不要）
4. **SQL Editor** で次を順に実行
   - [`supabase/migrations/20260716120000_init_content_schema.sql`](supabase/migrations/20260716120000_init_content_schema.sql)
   - [`supabase/migrations/20260716120001_fix_triggers_rls.sql`](supabase/migrations/20260716120001_fix_triggers_rls.sql)（必要なら）
   - [`supabase/migrations/20260716120100_storage_media.sql`](supabase/migrations/20260716120100_storage_media.sql)
   - [`supabase/migrations/20260717010000_top_image.sql`](supabase/migrations/20260717010000_top_image.sql)
   - [`supabase/migrations/20260717020000_diary_body_md.sql`](supabase/migrations/20260717020000_diary_body_md.sql)（Notes 編集用）
   - [`supabase/migrations/20260717030000_clip.sql`](supabase/migrations/20260717030000_clip.sql)（Clips）
5. トップ画像を Storage + DB へ投入
   ```bash
   npm run migrate:top-images
   ```
6. **管理ユーザー作成**（Supabase Auth）
   ```bash
   npm run admin:create-user -- you@example.com 'your-password'
   ```
   または Dashboard → Authentication → Users → Add user  
   Authentication → Providers で Email を有効に。公開サインアップはオフ推奨。

## 3. その他

```bash
# ISR 用（未設定なら生成）
openssl rand -hex 32   # → REVALIDATE_SECRET

NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

## 4. 確認

```bash
npm install
npm run migrate:supabase
npm run dev
```

## タスク・ノート・人・カレンダー（移転済み）

管理画面にあった Workspace（Tasks / Docs / Tags / Contacts / Friends / Activities / Calendar / AI 相談）は、
非公開の別システム ezeroms.studio（別リポジトリ・別ドメイン・別 DB）に移した。このサイトには持たない。

## Google Analytics

### 公開サイトの測定タグ

Hugo 時代の測定 ID を再開する。

```bash
NEXT_PUBLIC_GA_ID=G-K021MTL6NX
```

`src/app/layout.tsx` が gtag を挿入する（`/admin` 配下では出さない）。Vercel の Production / Preview / Development にも同値を設定する。

### Admin Analytics（Data API）

測定 ID（`G-...`）とは別に、**数字のプロパティ ID** とサービスアカウントが必要。

1. [Google Analytics](https://analytics.google.com/) → **管理 → プロパティ設定** で **プロパティ ID**（例: `123456789`）を控える → `GA_PROPERTY_ID`
2. [Google Cloud Console](https://console.cloud.google.com/)
   - **API とサービス → ライブラリ** で **Google Analytics Data API** を有効化
   - **IAM と管理 → サービスアカウント** を作成（例: `ezeroms-analytics`）
   - キー（JSON）を作成し、`client_email` → `GA_SERVICE_ACCOUNT_EMAIL`、`private_key` → `GA_SERVICE_ACCOUNT_PRIVATE_KEY`
3. GA4 プロパティ → **プロパティ アクセス管理** で、そのサービスアカウントに **閲覧者** を付与
4. `.env.local` / Vercel に 3 変数を設定し、サーバー再起動

```bash
GA_PROPERTY_ID=123456789
GA_SERVICE_ACCOUNT_EMAIL=ezeroms-analytics@....iam.gserviceaccount.com
GA_SERVICE_ACCOUNT_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
```

管理画面: `/admin/analytics/`

## Vercel に載せる変数

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `REVALIDATE_SECRET`
- `NEXT_PUBLIC_SITE_URL=https://ezeroms.com`
- `ADMIN_EMAILS=you@example.com`（管理画面・admin API の許可リスト）
- `NEXT_PUBLIC_GA_ID=G-K021MTL6NX`
- （Analytics 利用時）`GA_PROPERTY_ID` / `GA_SERVICE_ACCOUNT_EMAIL` / `GA_SERVICE_ACCOUNT_PRIVATE_KEY`

`CONTENTFUL_*` / `VERCEL_TOKEN` / `SUPABASE_ACCESS_TOKEN` は本番に不要。

## 管理画面

- ログイン: `/admin/login/`
- ホーム: `/admin/diary/`（ログイン後の標準遷移先。`/admin/` からもリダイレクト）
- Site Settings: `/admin/site/` · Analytics: `/admin/analytics/`
- Diary: `/admin/diary/` · `/admin/diary/new/`
- Clips: `/admin/clips/` · `/admin/clips/new/`

ナビ定義: `src/lib/admin/nav.ts`

## スタイル

- 新 UI: Tailwind + [`src/styles/design-tokens.css`](src/styles/design-tokens.css) + [`src/components/ui/`](src/components/ui/)
- 旧公開サイト CSS: [`src/styles/legacy/`](src/styles/legacy/)（移行完了まで残す。中身は極力触らない）
- 追加コンポーネント: `npx shadcn@latest add <name>`（`components.json` 参照）
