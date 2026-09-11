# Triển khai lên Cloud Run (bản chạy thử)

Bản này để **mời người khác vào test**, không phải bản chạy thật cho giáo xứ.
Xem quyết định #10 trong README: Cloud Run bị loại cho production vì
scale-to-zero bắt phải bù warm-up cron + Cloud Scheduler cho ba lịch nhắc.
Ở giai đoạn này chưa có lịch nhắc nào — `@nestjs/schedule` còn chưa được cài —
nên lý do đó chưa áp dụng, và cái giá phải trả (cold start ~10 giây cho người
mở đầu tiên) là chuyện người đi test chịu được, còn GLV giữa sân nhà thờ thì
không. Khi nào lên thật, quay lại đúng bảng ở mục Deployment của README.

| Thành phần | Nơi chạy | Chi phí |
|---|---|---|
| `apps/api` + `apps/web` (một container) | Cloud Run `asia-southeast1` | ~0đ trong free tier |
| PostgreSQL | Neon Singapore | 0đ |
| Image | Artifact Registry | ~2k/tháng |

Tài liệu này là **runbook**: làm từ trên xuống, tick từng ô. Mỗi bước có lý do
đi kèm, vì mục đích là hiểu quy trình chứ không phải dán lệnh cho nhanh.

---

## Frontend deploy ở đâu? — Ở bước 15, cùng với backend

Không có bước deploy riêng cho FE. Đây là câu hỏi hay gặp nhất với repo này,
nên ghi rõ chuỗi ba mắt xích:

1. **Dockerfile build nó** cùng lượt với API:
   `pnpm --filter @benhai/shared build && ... @benhai/api build && ... @benhai/web build`
2. **Runtime stage copy nguyên khối** `COPY --from=build /app /app`, nên
   `apps/web/dist` đi theo vào image.
3. **Nest phục vụ nó.** `main.ts` tính
   `WEB_DIST = join(__dirname, '..', '..', 'web', 'dist')` — lúc chạy
   `__dirname` là `/app/apps/api/dist`, ra đúng `/app/apps/web/dist`.

Kiểm chứng bất cứ lúc nào bằng cách mở image ra xem:

```bash
docker run --rm --entrypoint sh benhai:test -c "ls /app/apps/web/dist"
```

Phải thấy `index.html`, `ph.html`, `assets/`, `sw.js`, `manifest.webmanifest`.

### ⚠️ Cạm bẫy im lặng — đọc trước khi debug bất cứ thứ gì

`main.ts` bọc toàn bộ phần serve FE trong `if (existsSync(WEB_DIST))`. Nếu vì
lý do gì `apps/web/dist` không có trong image, khối đó bị **bỏ qua mà không
một dòng log nào**. Hậu quả: `/api/health` và `/api/ready` xanh hết, còn mở `/`
thì 404 — và bạn sẽ đi tìm lỗi ở Cloud Run trong khi lỗi nằm ở bước build.

Vì vậy **bước 17 (mở trang web) mới là bước xác nhận FE**, không phải hai lệnh
curl trước đó.

## Vì sao một container, không phải hai dịch vụ

`apps/web/src/lib/api.ts` gọi `fetch('/api' + path)` — **đường dẫn tương đối**.
Trình duyệt phân giải nó theo host đã phục vụ trang. Nghĩa là web và API bắt
buộc cùng một origin, nếu không thì web ở `app.x.org` sẽ gọi `app.x.org/api`
và chẳng bao giờ chạm tới `api.x.org`.

Cùng origin còn khiến cookie refresh thành first-party và CORS không tham gia
vào đâu cả — rắc rối với Safari trên iPhone mà README lo *biến mất*, chứ không
phải được né. `apps/api/src/main.ts` phục vụ `apps/web/dist` cho mọi đường dẫn
không bắt đầu bằng `/api`.

Monorepo + pnpm không hề cản trở chuyện này — nó chính là thứ làm cho
one-container gọn được. `@benhai/shared` khai `workspace:*` ở cả api lẫn web và
**không** publish lên registry, nên bất kỳ bên nào build cũng phải có cả cây
workspace. Docker build một lần là xong cả ba.

---

# ✅ Giai đoạn 0 — Chuẩn bị local

Không đụng gì tới tài khoản đám mây. Làm hết giai đoạn này trước khi cài
`gcloud`, vì đây là chỗ bắt lỗi rẻ nhất: build hỏng trên Cloud Build mất 5–10
phút mỗi vòng và phải chờ log stream về.

### ✅ Bước 1 — Add hai đường dẫn còn thiếu vào git

Cổng phụ huynh sinh sau đợt `git add` đầu tiên nên vẫn đang untracked:

```bash
git status --short | grep '^??'
```

Nếu thấy `apps/web/ph.html` và `apps/web/src/parent/` thì add chúng:

```bash
git add apps/web/ph.html apps/web/src/parent
```

Bỏ qua bước này thì deploy **vẫn chạy** — `--source .` upload theo
`.gcloudignore` chứ không theo git index, nên file untracked vẫn lên. Nhưng
`main.ts` trả `ph.html` cho mọi path `/ph`, nên bản trên Cloud Run sẽ có tính
năng mà repo không có. Đó là kiểu sai lệch chỉ lộ ra khi máy khác clone về.

### ✅ Bước 2 — Commit

Repo phải có ít nhất một commit trước khi đẩy lên đám mây, nếu không bản trên
Cloud Run không ứng với code nào cả và hỏng thì không có mốc nào để quay về.

```bash
git add -A && git commit -m "Khởi tạo hệ thống quản lý giáo lý"
```

### ✅ Bước 3 — Typecheck và test

```bash
pnpm typecheck && pnpm --filter @benhai/api test
```

### ✅ Bước 4 — Build Docker local

```bash
docker build -t benhai:test .
```

Trên máy Mac arm64, đừng thêm `--platform linux/amd64`: mục đích ở đây chỉ là
"code hôm nay còn build được không", mà ép amd64 sẽ chạy qua QEMU và phần biên
dịch `argon2` (native addon, không có prebuild) sẽ lâu gấp nhiều lần. Cloud
Build vốn chạy amd64 sẵn, nên đường `--source .` không bị ảnh hưởng.

### ✅ Bước 5 — Mở image ra xem FE có trong đó không

```bash
docker run --rm --entrypoint sh benhai:test -c "ls /app/apps/web/dist"
```

Thiếu `ph.html` nghĩa là Vite không nhận entry thứ hai — xem `build.rollupOptions.input`
trong `apps/web/vite.config.ts`. Thiếu cả thư mục nghĩa là bước build web
đã hỏng, và nếu cứ thế deploy thì bạn rơi đúng vào cạm bẫy `existsSync` ở trên.

---

# 🔲 Giai đoạn 1 — Database trên Neon

### 🔲 Bước 6 — Tạo project

Tại https://neon.tech, chọn region **Singapore (ap-southeast-1)**. Cùng region
với Cloud Run `asia-southeast1` — khác region là mỗi query cộng thêm vài chục
ms, mà trang danh sách lớp gọi nhiều query.

### 🔲 Bước 7 — Copy connection string

Dạng:

```
postgresql://user:pass@ep-xxx.ap-southeast-1.aws.neon.tech/benhai?sslmode=require
```

Giữ trong một file tạm ngoài repo — các bước sau dùng lại nhiều lần. **Đừng**
dán vào `.env` rồi commit.

---

# 🔲 Giai đoạn 2 — Dựng schema, chạy từ máy bạn

Cloud Run không có "release phase" như Heroku, nên migration chạy từ máy.
`NODE_ENV` phải là `production` vì `data-source.ts` chỉ bật SSL ở chế độ đó, mà
Neon thì bắt buộc SSL. Biến đặt ngay trên dòng lệnh sẽ thắng `.env` — `dotenv`
không ghi đè biến đã có sẵn.

### 🔲 Bước 8 — Chạy migration

```bash
NODE_ENV=production DATABASE_URL='<chuỗi Neon>' pnpm migration:run
```

⚠️ Project khai `engines: node >= 20` và dùng `ts-node` + TypeORM. Nếu máy bạn
đang chạy Node mới hơn nhiều (v26 chẳng hạn) và bước này văng lỗi lạ ở tầng
loader thì đó là lý do — `nvm use 20` rồi chạy lại. Container không dính, nó cố
định `node:20-bookworm-slim`.

### 🔲 Bước 9 — Seed dữ liệu mẫu

```bash
NODE_ENV=production DATABASE_URL='<chuỗi Neon>' pnpm seed:dev
```

Seed tạo `admin` và vài GLV mẫu, mật khẩu đều là `matkhau123`. Chấp nhận được
vì dữ liệu là giả — nhưng URL `.run.app` thì công khai, nên **đừng bao giờ đổ
dữ liệu thật của giáo xứ vào database này**.

---

# 🔲 Giai đoạn 3 — Chuẩn bị Google Cloud

### 🔲 Bước 10 — Cài SDK và đăng nhập

```bash
brew install --cask google-cloud-sdk
```

```bash
gcloud auth login
```

### 🔲 Bước 11 — Tạo project

ID project là **duy nhất toàn cầu** trên khắp GCP, `benhai-test` nhiều khả năng
đã có người lấy. Thêm hậu tố cho chắc:

```bash
gcloud projects create benhai-test-$RANDOM --name="Benhai test"
```

Lệnh in ra ID thật sự được tạo. Dùng đúng ID đó cho mọi bước sau.

### 🔲 Bước 12 — Đặt project và region mặc định

```bash
gcloud config set project <PROJECT_ID>
```

```bash
gcloud config set run/region asia-southeast1
```

### 🔲 Bước 13 — Bật billing rồi bật API

Billing phải làm trong Console: https://console.cloud.google.com/billing —
chọn project, gắn thẻ. Free tier vẫn đòi có thẻ. Với cấu hình ở bước 15
(`min-instances 0`, tối đa 2 instance) thực tế nằm gọn trong free tier, tốn
thêm ~2k/tháng cho Artifact Registry lưu image.

```bash
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
```

---

# 🔲 Giai đoạn 4 — Cất bí mật vào Secret Manager

Đừng truyền chuỗi Neon qua `--set-env-vars`: nó nằm lại trong lịch sử shell và
hiện nguyên văn trong Console cho bất kỳ ai mở service ra xem.

### 🔲 Bước 14a — Chuỗi kết nối Neon

```bash
printf '%s' '<chuỗi Neon>' | gcloud secrets create benhai-db --data-file=-
```

### 🔲 Bước 14b — Secret cho access token

```bash
openssl rand -base64 48 | tr -d '\n' | gcloud secrets create benhai-jwt-access --data-file=-
```

### 🔲 Bước 14c — Secret cho refresh token

```bash
openssl rand -base64 48 | tr -d '\n' | gcloud secrets create benhai-jwt-refresh --data-file=-
```

### 🔲 Bước 14d — Secret THỨ BA, cho cookie của cổng phụ huynh

Bắt buộc phải **khác** hai cái trên: `JwtAuthGuard` verify bằng
`JWT_ACCESS_SECRET` rồi ép kiểu payload mà không kiểm tra hình dạng, nên một
token phụ huynh ký bằng cùng khóa sẽ qua được xác thực ở mọi endpoint thường —
mang theo `person id` của một đứa trẻ. Thiếu biến này thì `/api/parent` trả
500, cố ý, để nó không bao giờ âm thầm rơi về một khóa khác.

```bash
openssl rand -base64 48 | tr -d '\n' | gcloud secrets create benhai-jwt-parent --data-file=-
```

### 🔲 Bước 14e — Cho service account mặc định của Cloud Run quyền đọc

```bash
PROJECT_NUMBER=$(gcloud projects describe <PROJECT_ID> --format='value(projectNumber)') && for s in benhai-db benhai-jwt-access benhai-jwt-refresh benhai-jwt-parent; do gcloud secrets add-iam-policy-binding "$s" --member="serviceAccount:${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" --role=roles/secretmanager.secretAccessor; done
```

---

# 🔲 Giai đoạn 5 — Deploy

### 🔲 Bước 15 — Deploy

Chạy ở thư mục gốc repo. `--source .` thấy `Dockerfile` thì dùng nó, không đụng
tới buildpack. Lần đầu gcloud sẽ hỏi tạo Artifact Registry repo — trả lời `y`.
Đây là lệnh deploy **cả FE lẫn BE**, xem mục đầu tài liệu.

```bash
gcloud run deploy benhai --source . --region asia-southeast1 --allow-unauthenticated --memory 512Mi --cpu 1 --min-instances 0 --max-instances 2 --set-env-vars NODE_ENV=production,APP_TIMEZONE=Asia/Ho_Chi_Minh,JWT_ACCESS_TTL=15m,JWT_REFRESH_TTL=90d --set-secrets DATABASE_URL=benhai-db:latest,JWT_ACCESS_SECRET=benhai-jwt-access:latest,JWT_REFRESH_SECRET=benhai-jwt-refresh:latest,JWT_PARENT_SECRET=benhai-jwt-parent:latest
```

Xong sẽ in ra một URL dạng `https://benhai-xxxxx-as.a.run.app`. Đó là thứ gửi
cho người test.

### ⚠️ `COOKIE_DOMAIN` phải để TRỐNG

Đừng đặt biến này. `refreshCookieOptions()` trong `auth.controller.ts` gắn
`domain` vào cookie khi đang ở production; nếu domain là `.giaoxubenhai.org`
mà trang lại chạy trên `.run.app` thì **trình duyệt vứt cookie đi im lặng** —
đăng nhập được, nhưng vừa tải lại trang là văng ra màn hình login. Không đặt
biến thì cookie thành host-only và tự khớp với bất kỳ domain nào đang chạy.

`CORS_ORIGIN` cũng để trống: cùng origin thì CORS không tham gia.

Toàn bộ biến môi trường mà code đọc: `NODE_ENV`, `PORT`, `DATABASE_URL`,
`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_PARENT_SECRET`,
`JWT_ACCESS_TTL`, `JWT_REFRESH_TTL`, `COOKIE_DOMAIN`, `CORS_ORIGIN`. Lệnh trên
phủ đủ — `PORT` do Cloud Run tự tiêm, hai cái cuối cố ý để trống.

---

# 🔲 Giai đoạn 6 — Kiểm tra

### 🔲 Bước 16 — Lấy URL và gọi hai probe

```bash
URL=$(gcloud run services describe benhai --region asia-southeast1 --format='value(status.url)') && echo $URL
```

```bash
curl -s "$URL/api/health"
```

Liveness, không chạm DB, phải trả về ngay: `{"status":"ok",...}`.

```bash
curl -s "$URL/api/ready"
```

Có `SELECT 1`. Lần đầu chậm vài trăm ms là **bình thường** — nghĩa là Neon vừa
ngủ dậy, và response sẽ kèm `note: "database was probably asleep"`.

### 🔲 Bước 17 — Mở web (đây mới là bước xác nhận FE)

```bash
open "$URL"
```

Hai lệnh curl ở bước 16 xanh **không** chứng minh FE hoạt động — xem cạm bẫy
`existsSync` ở đầu tài liệu. Trang trắng hoặc 404 ở đây nghĩa là
`apps/web/dist` không có trong image, quay lại bước 5.

### 🔲 Bước 18 — Đăng nhập rồi F5

Đăng nhập `admin` / `matkhau123`. Rồi **tải lại trang** — đây là phép thử thật
sự: nếu vẫn còn đăng nhập thì cookie refresh đã đúng. Đây là bước duy nhất bắt
được lỗi `COOKIE_DOMAIN`; mọi thứ khác đều xanh kể cả khi nó sai.

### 🔲 Bước 19 — Thử cổng phụ huynh

Mở `$URL/ph`. Phải ra `ph.html` (giao diện phụ huynh), **không phải** màn hình
"hãy cài app vào màn hình chính" của `App.tsx`. Nếu ra nhầm màn hình đó thì
`ph.html` không có trong `web/dist` — quay lại bước 5.

---

## Những chỗ đã xử lý sẵn, ghi lại để khỏi gỡ nhầm

**`app.set('trust proxy', 1)` trong `main.ts`.** Cloud Run cắt TLS ở front end
rồi chuyển tiếp HTTP thường, nên mọi request đều đến từ IP của proxy. Thiếu
dòng này, `ThrottlerGuard` thấy cả thế giới là một IP duy nhất.

Kể cả khi có `trust proxy`, hạn mức vẫn tính **theo IP** — mà WiFi nhà thờ NAT
cả ba mươi GLV về một IP công cộng, nên đó là ngân sách dùng chung cho cả giáo
xứ chứ không phải cho từng người. Vì vậy các hạn mức đã được nâng: login 50,
refresh 100, toàn cục 600 (mỗi phút). Cách xử lý đúng về lâu dài là đếm theo
username thay vì IP cho riêng endpoint login — làm trước khi dữ liệu thật của
giáo xứ vào hệ thống.

**CSP cho `style-src`.** `helmet()` mặc định đặt `style-src 'self'`, chặn sạch
~170 chỗ dùng `style={{...}}` trong `apps/web/src` cộng thẻ `<style>` inline
trong `index.html`. Ở dev không thấy vì Vite phục vụ frontend từ origin riêng.
Không nới chỗ này thì lên production là trang trắng với chữ xếp chồng.
`script-src` vẫn khóa ở `'self'` — `vite-plugin-pwa` xuất `registerSW.js` thành
file thật chứ không phải script inline, nên không phải nới gì thêm.

**`ENV CI=true` trong Dockerfile.** pnpm hỏi xác nhận trước khi xóa thư mục
modules; trong build không có TTY thì không ai trả lời và `install --prod` âm
thầm không làm gì cả — devDependencies đi thẳng vào image production.

**`COPY --from=build /app /app` nguyên khối.** `node_modules` của pnpm là một
mạng symlink trỏ vào `.pnpm/`; bốc riêng vài thư mục ra là gãy hết. Đây cũng là
lý do FE đi kèm vào image mà không cần dòng COPY riêng nào.

**Cache header.** Chỉ `/assets` (đã có fingerprint của Vite) mới được
`immutable`. `sw.js` và manifest bắt buộc `no-cache`, nếu không một service
worker cũ sẽ cứ đưa bundle của tháng trước cho cái điện thoại không hề yêu cầu.

**Startup probe.** Cloud Run mặc định chỉ dò cổng TCP, không gọi HTTP — nên
vòng lặp restart mà README cảnh báo không xảy ra ở đây. Nếu sau này có cấu hình
health check bằng HTTP thì trỏ vào `/api/health`, **tuyệt đối không phải**
`/api/ready`.

## Cập nhật bản deploy

Chạy lại đúng bước 15. Nếu entity có thay đổi thì chạy migration trước:

```bash
NODE_ENV=production DATABASE_URL='<chuỗi Neon>' pnpm migration:run
```

## Còn thiếu

`apps/web/public/` đang rỗng, nhưng `vite.config.ts` khai báo `/icon-192.png`
và `/icon-512.png` trong manifest. Cài PWA vẫn được, chỉ là icon trống — mà vì
`App.tsx` **bắt buộc** cài PWA mới vào được màn hình điểm danh, ai test trên
iPhone cũng sẽ thấy ô icon trắng. Thêm hai file đó vào `apps/web/public/` khi
nào có logo.

---

# Phụ lục — Warm-up cho cold start: vì sao KHÔNG bật mặc định

Câu hỏi tự nhiên khi thấy `--min-instances 0`: sao không cắm một cron ping cho
đỡ 10 giây chờ? Câu trả lời không phải "lười", mà là **warm-up kiểu ngây thơ
gây hại nhiều hơn lợi**.

## Hai thứ ngủ, không phải một

| Ngủ | Đánh thức bằng | Tốn |
|---|---|---|
| Container Cloud Run | `--min-instances 1` | tính tiền liên tục, ra khỏi free tier |
| Compute của Neon | một **query thật** (`/api/ready`) | CU-hours |

`--min-instances 1` **không** đánh thức Neon — nó chỉ giữ tiến trình Node sống.
Người mở đầu tiên vẫn chờ Neon dậy. Muốn hâm nóng thật thì phải chạm DB.

## Vì sao không ping 24/7 — con số cụ thể

Neon Free cho **100 CU-hours mỗi tháng mỗi project**, compute mặc định
**0,25 CU**. Ping `/api/ready` mỗi 4 phút không nghỉ:

```
730 giờ/tháng × 0,25 CU = 182,5 CU-hours   →   quota là 100
```

Cạn quota ở mốc `100 / 0,25 = 400` giờ, tức **khoảng ngày 17 mỗi tháng**, và
Neon **suspend compute cho tới kỳ tính cước sau**. Đổi 10 giây cold start lấy
hai tuần cuối tháng app chết hẳn — đó là một vụ đổi chác tệ.

Đây cũng chính là điều quyết định #10 trong README cảnh báo, chỉ là ở dạng cụ
thể hơn: warm-up không miễn phí, nó chỉ chuyển chi phí từ "người dùng chờ" sang
"quota cạn".

## Cách làm đúng, nếu muốn bật

Nhắm đúng cửa sổ dùng thật. README ghi rõ: **dùng chủ yếu Chúa nhật 8h–9h**.
Hâm nóng 7h00–9h59 Chúa nhật là đủ và rẻ:

```
~3 giờ/tuần × 4,3 tuần × 0,25 CU ≈ 3,2 CU-hours/tháng
```

Chưa tới 4% quota. Cách làm:

```bash
gcloud services enable cloudscheduler.googleapis.com
```

```bash
gcloud scheduler jobs create http benhai-warmup --location asia-southeast1 --schedule "*/4 7-9 * * 0" --time-zone "Asia/Ho_Chi_Minh" --uri "<URL>/api/ready" --http-method GET
```

Chu kỳ 4 phút là cố ý: Neon suspend sau 5 phút nhàn rỗi, nên khoảng cách phải
**ngắn hơn** cửa sổ đó, cùng lý do với `idleTimeoutMillis: 30_000` trong
`data-source.ts`.

### ⚠️ Cron trỏ vào `/api/ready`, health check thì TUYỆT ĐỐI KHÔNG

Nghe mâu thuẫn nhưng không phải. Warm-up cron **cần** chạm DB — đó là toàn bộ
mục đích của nó, và nếu Neon chưa dậy kịp thì cron chỉ đơn giản là thất bại một
lần, không ai chết. Health check của nền tảng thì ngược lại: nó chạm DB đang
ngủ → timeout → nền tảng kết luận máy hỏng → restart → gọi lại DB đang ngủ →
**vòng lặp restart**, xảy ra đúng sáng Chúa nhật sau một tuần nhàn rỗi. Xem
`health.controller.ts`.

Cùng một endpoint, hai vai trò khác hẳn nhau: cron được phép thất bại, health
check thì không.

## Quyết định (05/09/2026): CHẤP NHẬN 10 GIÂY, không bật warm-up

Cho bản chạy thử này, cold start được chấp nhận. Không tạo Cloud Scheduler job.

Lý do: đường đi quan trọng nhất — điểm danh — **không gọi mạng lần nào** (xem
`offline-db.ts`). Cold start chỉ chạm được vào việc tải dữ liệu trước và đồng
bộ sau, cả hai đều đã có retry. Với người đi test, 10 giây ở lần mở đầu tiên là
phiền chứ không hỏng. Đổi lại: 0đ, và hai mảnh ghép thay vì ba.

**Xét lại khi nào** — chỉ hai tình huống:

1. Mời một nhóm test có **hẹn giờ cụ thể** (kiểu "8h sáng Chúa nhật cả nhóm
   cùng vào"). Lúc đó bật cron đúng cửa sổ đã hẹn, và **pause ngay khi xong** —
   một cron bị bỏ quên là cách quota cạn mà không ai để ý.
2. Lên chạy thật cho giáo xứ. Lúc đó đọc lại quyết định #10 trước đã: thêm
   Cloud Scheduler chính là mảnh ghép thứ ba mà quyết định đó muốn tránh, và
   câu trả lời đúng có thể là đổi nền tảng chứ không phải vá thêm cron.

Ngoài hai tình huống đó thì không có lý do gì bật.
