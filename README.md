# GitHub MCP Server (Next.js + Vercel)

Server Model Context Protocol (MCP) berbasis **Next.js App Router** untuk menghubungkan klien AI (Cursor, VS Code, Claude Desktop) ke GitHub REST API secara aman di **Vercel**.

Token GitHub hanya dibaca di sisi server melalui Environment Variables / Secrets Vercel (`GITHUB_TOKEN`) dan tidak pernah diekspos ke browser atau kode frontend.

## Endpoint

- `POST /api/mcp` — Endpoint utama MCP Streamable HTTP (JSON-RPC 2.0)
- `GET /api/mcp` — Informasi metadata dan daftar nama tool MCP
- `GET /api/health` — Status konfigurasi environment variable (hanya boolean & hitungan, tanpa nilai secret)
- `POST /api/verify-github` — Uji koneksi `GITHUB_TOKEN` ke GitHub API

## Environment Variables di Vercel

Buka **Vercel Dashboard → Project Settings → Environment Variables**, lalu tambahkan:

| Key | Wajib | Keterangan |
| --- | --- | --- |
| `GITHUB_TOKEN` | Ya | Fine-grained Personal Access Token dari GitHub (tandai sebagai *Sensitive / Encrypted*). |
| `MCP_API_KEY` | Disarankan | Kunci Bearer acak (minimal 32 karakter) untuk melindungi `/api/mcp` dan `/api/verify-github`. |
| `GITHUB_ALLOWED_REPOS` | Opsional | Batasi repositori dipisah koma, contoh: `user/repo-a,org/repo-b`. |
| `ALLOWED_ORIGINS` | Opsional | Daftar origin CORS yang diizinkan untuk klien berbasis browser. |

## Deploy via Vercel CLI

```bash
npx vercel login
npx vercel link
npx vercel env add GITHUB_TOKEN production
npx vercel env add MCP_API_KEY production
npx vercel --prod
```

## Tool GitHub yang Tersedia

1. `get_authenticated_user` — Profil pemilik token dan sisa rate limit GitHub.
2. `list_repositories` — Daftar repositori yang bisa diakses token.
3. `get_repository` — Detail lengkap repositori.
4. `search_repositories` — Pencarian repositori di GitHub.
5. `get_file_contents` — Membaca isi file teks (Base64 otomatis didekode) atau daftar folder.
6. `list_issues` — Daftar issue pada repositori.
7. `create_issue` — Membuat issue baru.
8. `list_pull_requests` — Daftar pull request pada repositori.

## Menjalankan Unit Test

```bash
npx --yes tsx --test lib/mcp.test.ts
```
