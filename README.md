# UTC2 Reshare

Website giúp sinh viên Trường Đại học Giao thông Vận tải – Phân hiệu tại TP. Hồ Chí Minh (UTC2) **trao đổi đồ cũ** và **tìm đồ thất lạc** trong cộng đồng. Đồ án cuối kỳ môn Thiết kế Web.

## Chức năng

| Trang | Dành cho | Chức năng chính |
|---|---|---|
| **Trang chủ** (`index.html`) | Mọi người | Giới thiệu website, tin trao đổi và tin thất lạc nổi bật, điều hướng đến các trang |
| **Đăng nhập / Đăng ký** (`login.html`) | Mọi người | Đăng ký (sinh viên UTC2 hoặc khách / cựu sinh viên), đăng nhập, nhớ email. Quản trị viên được chuyển đến trang quản trị, người dùng khác về trang chủ |
| **Trao đổi đồ cũ** (`item-exchange.html`) | Khách xem; sinh viên đăng | Xem danh sách và ảnh món đồ, tìm kiếm, lọc theo danh mục và trạng thái, xem chi tiết, đăng tin, sửa và xóa tin của mình |
| **Tin thất lạc** (`lost-found.html`) | Khách xem; sinh viên đăng | Tin báo mất / nhặt được kèm ảnh, tìm kiếm, lọc theo loại, danh mục, trạng thái, xem chi tiết và liên hệ. Sinh viên đăng tin, sửa, xóa, đánh dấu "đã trao trả" và xem lại ở mục **Tin của tôi**. Khách không xem được thông tin liên hệ |
| **Tổng quan** (`dashboard.html`) | Quản trị viên | Thống kê số tài khoản, số tin theo loại và trạng thái, danh sách tin chờ duyệt |

Tin mới đăng chỉ hiển thị công khai sau khi quản trị viên duyệt.

## Cách chạy / Deploy

### 1. Chạy local (phát triển) / Deploy

### 1. Chạy local (phát triển)

Cần cài [Node.js](https://nodejs.org) **22.0 trở lên**. Mở Terminal trong thư mục dự án và chạy:

```bash
npm install
npm run dev
```

Mở giao diện Vite tại **(https://utc2reshare-gdvh.vercel.app/)**. Lệnh này đồng thời chạy API Node.js (`script/server.js` dùng SQLite tại `data/reshare.db`) tại cổng `3000` và proxy các yêu cầu `/api` qua server đó.

> Đây là địa chỉ local, chỉ truy cập được trên máy đang chạy dự án; chưa phải link công khai để gửi cho người khác. Không mở trực tiếp file `.html`, vì đăng ký và đăng nhập cần API.

Để tạo bản build Vite chạy thử:

```bash
npm run build
npm run preview
```

Mặc định bản preview chạy tại **(https://utc2reshare-gdvh.vercel.app/)**.
Để các chức năng gọi API hoạt động khi preview, mở terminal thứ hai và chạy `npm start`.

### 2. Deploy lên Vercel (Production)

Dự án dùng Vite MPA (`dist/`) cho frontend, Vercel Serverless Functions (`api/`) cho backend và **Turso (libSQL)** cho cơ sở dữ liệu tài khoản.

1. Tạo database trên [Turso](https://turso.tech), lấy `TURSO_DATABASE_URL` và `TURSO_AUTH_TOKEN` (xem mẫu trong `.env.example`).
2. Push mã nguồn lên GitHub (không commit `.env*` và `data/*.db`).
3. Vào [Vercel](https://vercel.com) → **Add New… → Project** → Import repository từ GitHub.
4. Giữ **Framework Preset** là **Vite** (hoặc để Vercel đọc từ `vercel.json`: Build Command `npm run build`, Output Directory `dist`).
5. Trong mục **Environment Variables**, thêm 2 biến:
   - `TURSO_DATABASE_URL`
   - `TURSO_AUTH_TOKEN`
6. Nhấn **Deploy**. Bảng `users` và 3 tài khoản mẫu sẽ được khởi tạo tự động (idempotent) ở lần gọi API đầu tiên.

> Nếu thêm hoặc sửa biến sau khi đã deploy, hãy tạo deployment mới. Biến cần được bật cho đúng môi trường đang dùng (Production hoặc Preview).

### 2. Deploy lên Vercel (Production)

Bản deploy trên Vercel dùng **Vite** cho frontend (MPA 5 trang) và **Vercel Serverless Functions** (`api/`) kết hợp cơ sở dữ liệu **Turso (libSQL)** cho phần tài khoản:

1. **Tạo database trên Turso:**
   - Đăng ký/đăng nhập tại [turso.tech](https://turso.tech) và tạo một database mới (ví dụ `utc2-reshare`).
   - Lấy **Database URL** (`libsql://...`) và tạo **Auth Token** trong dashboard của Turso (hoặc qua Turso CLI: `turso db show <tên-db> --url` và `turso db tokens create <tên-db>`).
2. **Push mã nguồn lên GitHub:**
   - Đảm bảo không commit `.env*` và `data/*.db` (đã được cấu hình trong `.gitignore`).
3. **Import vào Vercel:**
   - Vào [vercel.com](https://vercel.com) → **Add New Project** → chọn repository GitHub.
   - **Framework Preset**: chọn **Vite** (`vercel.json` đã cấu hình sẵn `buildCommand: "npm run build"`, `outputDirectory: "dist"`, `cleanUrls: true`).
   - Tại mục **Environment Variables**, thêm 2 biến:
     - `TURSO_DATABASE_URL`: URL database Turso (`libsql://...`)
     - `TURSO_AUTH_TOKEN`: Auth token của database Turso
   - Nhấn **Deploy**. Khi API được gọi lần đầu, bảng `users` và 3 tài khoản mẫu sẽ tự động được khởi tạo (idempotent).

## Tài khoản dùng thử

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Quản trị viên | `admin@st.utc2.edu.vn` | `admin123**` |
| Sinh viên | `nguyenvanan@gmail.com` | `utc2@123` |
| Sinh viên | `tranvanbinh@gmail.com` | `utc2@12345` |

Bạn cũng có thể tự đăng ký tài khoản mới ở trang đăng nhập.

## Cách lưu dữ liệu và bảo mật

- **Tài khoản** lưu trong SQLite (`data/reshare.db`). Mật khẩu được băm bằng `scrypt` kèm muối riêng, không lưu dạng chữ thường.
- **Tin đăng và trạng thái duyệt** lưu trong `localStorage` của trình duyệt, nên tin ở máy này không hiện ở máy khác. Khi dùng thử, hãy mở cả tài khoản sinh viên và quản trị viên trên **cùng một trình duyệt** để quản trị viên thấy và duyệt được tin vừa đăng.
- Nội dung người dùng nhập luôn hiển thị dạng văn bản thuần để chống chèn mã. Tài khoản bị khóa không đăng tin được.
- Hạn chế: tin đăng chưa có API ở server, nên việc kiểm tra quyền trên tin đăng chỉ ở phía giao diện.

## Cấu trúc thư mục

```
├── index.html, login.html, ...   Các trang HTML
├── style/                        CSS của từng trang
├── script/                       JavaScript của từng trang
│   └── server.js                 Server Node.js (đăng ký, đăng nhập, tài khoản)
├── assets/                       Logo và hình ảnh
├── data/reshare.db               Cơ sở dữ liệu SQLite
└── package.json
```

Công nghệ: HTML5, CSS3 (Grid, Flexbox), JavaScript ES6+, Node.js, SQLite. Giao diện responsive cho mobile, tablet và desktop.

## Thành viên nhóm

| Thành viên | MSSV | Phụ trách |
|---|---|---|
| Đinh Thị Thảo Duyên (TV1) | 6651071009 | Trang chủ và giao diện chung |
| Nguyễn Ngọc Phương Lam (TV2, nhóm trưởng) | 6651071037 | Chức năng trao đổi đồ cũ |
| Hồ Gia Huệ (TV3) | 6651071026 | Chức năng tìm đồ thất lạc |
| Nguyễn Thành Đạt (TV4) | 6651071013 | Tài khoản, đăng ký và đăng nhập |
| Hoàng Thị Mỹ Trang (TV5) | 6651071079 | Trang quản trị và thống kê |
