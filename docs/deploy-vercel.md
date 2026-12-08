# Deploy lên Vercel (bản thử)

Một dự án Vercel phục vụ cả web (tĩnh) và API (một serverless function) trên cùng tên miền,
nên trình duyệt gọi `/api/v1/...` trực tiếp, không cần cấu hình CORS hay `VITE_API_URL`.
`scripts/vercel/build.mjs` tạo thư mục `.vercel/output` theo Build Output API.

## Biến môi trường trên Vercel (Production và Preview)

| Biến | Giá trị |
| --- | --- |
| `VITE_SUPABASE_URL` | Project URL của Supabase |
| `VITE_SUPABASE_ANON_KEY` | anon / publishable key |
| `SUPABASE_URL` | giống `VITE_SUPABASE_URL` |
| `SUPABASE_ANON_KEY` | giống `VITE_SUPABASE_ANON_KEY` |
| `SUPABASE_SERVICE_ROLE_KEY` | tuỳ chọn, chỉ cần cho chức năng xoá tài khoản |
| `NODE_ENV` | `production` |

## Các bước

1. Vercel → Add New → Project → Import `chinese-learning-platform`. Root Directory để mặc định (gốc repo),
   Framework Preset: Other. Build/Install command lấy từ `vercel.json`.
2. Thêm các biến ở trên rồi Deploy.
3. Supabase → Authentication → URL Configuration: đặt Site URL là tên miền Vercel và thêm
   `https://<tên-miền>/**` vào Redirect URLs, để link xác nhận email trỏ về đúng app.

Kiểm tra cục bộ: `VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... node scripts/vercel/build.mjs`.
