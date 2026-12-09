# Milestone v1.2

Milestone adalah web pencatat target tabungan dari SIDAPS. HTML ini memakai Supabase Auth dan tabel `public.milestone_data` dari proyek Milestone.

## Menjalankan secara lokal

Jalankan `node serve-local.mjs` dari folder ini. Buka `http://localhost:8000/Milestone-Supabase-v1.2.html` secara konsisten. Jalankan `node --test milestone.test.mjs` untuk tes lokal dengan Supabase tiruan.

Di dashboard Supabase, buka **Authentication → URL Configuration**. Tambahkan `http://localhost:8000/Milestone-Supabase-v1.2.html` ke **Redirect URLs**. Tambahkan `http://localhost:8000/` hanya jika memakai halaman root lokal. Alamat `127.0.0.1` dan `localhost` berbeda. Pertahankan Site URL yang sudah digunakan, atau set ke URL lokal jika proyek memang hanya untuk pengembangan.

Di **Authentication → Users**, buka akun pengembangan dan periksa status/tanggal konfirmasi. Jika belum dikonfirmasi, gunakan **Kirim ulang email verifikasi** dari aplikasi setelah memeriksa SMTP dan redirect. Untuk akun pengembangan yang sudah dipastikan milik sendiri, admin berwenang dapat memakai tindakan konfirmasi akun individual yang tersedia di dashboard. Pertahankan **Confirm email** untuk semua pendaftaran. Cek **Logs → Auth** dan log penyedia SMTP jika email tidak sampai.

## Mengaktifkan Masuk dengan Google

1. Di [Google Auth Platform](https://console.cloud.google.com/auth/overview), pilih atau buat proyek Google Cloud untuk Milestone. Jika belum dikonfigurasi, klik **Get started**, isi nama aplikasi **Milestone**, email dukungan dan kontak, lalu pilih **External** agar akun Gmail pribadi bisa dipakai. Di **Data Access**, gunakan cakupan identitas dasar `openid`, `userinfo.email`, dan `userinfo.profile`.
2. Di **Clients → Create client**, pilih **Web application**. Masukkan `http://localhost:8000` di **Authorized JavaScript origins** dan `https://jzvuqjulrsufhhziaysw.supabase.co/auth/v1/callback` di **Authorized redirect URIs**. Google kembali ke Supabase, lalu Supabase mengarahkan browser ke URL Milestone.
3. Di [Supabase → Google](https://supabase.com/dashboard/project/jzvuqjulrsufhhziaysw/auth/providers?provider=Google), aktifkan Google. Masukkan **Client ID** dan **Client Secret** dari Google Cloud langsung di dashboard Supabase, lalu simpan. Di **URL Configuration**, pastikan daftar **Redirect URLs** memuat `http://localhost:8000/Milestone-Supabase-v1.2.html`. Jika akun penguji ditolak saat mode Testing, tambahkan email tersebut di **Audience → Test users**.
4. Keluar dari Milestone lokal jika masih masuk, lalu klik **Masuk dengan Google**. Pilih alamat Google yang sama dengan akun Milestone yang sudah memiliki catatan. Setelah kembali ke localhost, cek email di **Info akun** dan catatan di **Goals**. Muat ulang halaman untuk memeriksa bahwa sesi tetap tersedia. Supabase mengelola penautan identitas dan UUID akun.

Saat URL publik dipilih, tambahkan origin HTTPS final dan URL redirect yang sesuai sebelum menguji login Google di hosting. Client Secret hanya disimpan pada konfigurasi provider Supabase.

## Menyiapkan hosting publik

1. Milestone tersedia sebagai aset statis di [Cloudflare Workers](https://milestone-savings.sidaps.workers.dev/). Untuk pembaruan, siapkan direktori yang hanya berisi `index.html` dari paket hosting dan deploy ke Worker `milestone-savings`.
2. Di Supabase **Authentication → URL Configuration**, tambahkan `https://milestone-savings.sidaps.workers.dev/` ke **Redirect URLs** sebelum menguji tautan email dan Google pada hosting. Pertahankan URL localhost untuk pengujian lokal. Atur **Site URL** ke alamat publik tersebut setelah menyetujui URL final. Jika Google dipakai, tambahkan juga origin `https://milestone-savings.sidaps.workers.dev` di OAuth Client Google.
3. Pertahankan verifikasi email. Konfigurasikan SMTP produksi agar pengunjung di luar tim Supabase dapat menerima tautan. Uji template daftar dan recovery, asal pengiriman, batas pengiriman, serta tautan pada browser/HP sebelum membagikan alamat.
4. Periksa RLS di `public.milestone_data`. SELECT, INSERT, UPDATE, dan DELETE harus dibatasi sesuai kepemilikan akun (`auth.uid() = user_id`, termasuk `WITH CHECK` untuk penulisan). Browser hanya memakai publishable key. Uji akses dengan dua akun berbeda pada lingkungan pengujian yang diizinkan.

## Data dan sinkronisasi

Simpan sejak v1.2 memakai pemeriksaan versi `updated_at` di database. Saat ada konflik, aplikasi mempertahankan perubahan lokal di tab dan menampilkan tombol untuk mengunduh salinan atau memuat versi cloud. Gabungkan perubahan yang masih dibutuhkan setelah meninjau kedua versi. Semua perangkat yang menulis harus memakai v1.2. Klien v1.1 masih memakai penulisan tanpa pemeriksaan versi.

Impor tersedia di menu Akun ketika cloud belum memiliki catatan. Aplikasi menawarkan data dari `celengan` atau `pulang` pada origin browser yang sama, atau cadangan JSON yang dipilih. Periksa jumlah goal dan transaksi, unduh salinan sumber bila perlu, lalu konfirmasi. Data lokal lama tetap ada. Browser memisahkan penyimpanan halaman `file://` dari `localhost`, jadi gunakan salinan JSON jika data lama masih tersimpan pada origin lama.

Tes lokal menyimulasikan Auth dan database. Konfirmasi email nyata, status akun, RLS, dan konfigurasi dashboard perlu diperiksa di Supabase sebelum membuka akses publik.
