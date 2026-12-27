# Rupa Studio

WebUI lokal Windows untuk membuat gambar promosi, prompt video Flow, dan caption affiliate. Menggunakan akses ChatGPT melalui Codex CLI.

## Pemasangan di PC baru

1. Pasang Node.js 24 LTS atau lebih baru dan Chrome.
2. Pasang Codex CLI dengan `npm install -g @openai/codex`, lalu jalankan `codex login` dan masuk menggunakan akun ChatGPT masing-masing.
3. Untuk fitur Clone Pose, pasang FFmpeg dan pastikan `ffmpeg -version` serta `ffprobe -version` berjalan di terminal.
4. Unduh atau clone [repo Rupa Studio](https://github.com/KakRos112/Rupa-Studio), lalu buka foldernya.
5. Klik dua kali **Jalankan.bat**. Dependensi akan dipasang melalui npm pada pemakaian pertama. Jika browser tidak muncul, buka http://127.0.0.1:3211.

Agar berjalan tanpa jendela hitam, klik dua kali `tray\build.bat` sekali untuk membuat **Rupa Studio.exe**, lalu gunakan file itu untuk membuka Studio. Aplikasinya diam di dekat jam. Klik dua kali ikonnya untuk membuka Studio, atau klik kanan untuk memulai ulang server, melihat `server.log`, menjalankannya saat Windows menyala, dan keluar. **Keluar** mematikan server beserta Codex miliknya. Codex yang menganggur juga ditutup sekitar 1,5 menit setelah semua tab Studio ditutup.

Bila memakai Jalankan.bat, biarkan jendela server terbuka saat bekerja. Pembuatan gambar dan teks memakai akun serta kuota Codex di PC masing-masing. Akses internet diperlukan untuk AI.

Data contoh tersedia di `example-data/`, termasuk riwayat generate, galeri wajah dan referensi, Clone Pose, produk Shopee, caption, serta prompt. Pada pemakaian pertama, aplikasi menyalinnya ke `data/` secara otomatis. Setelah itu seluruh pekerjaan baru tersimpan di `data/`. Data kerja tidak ikut perubahan Git. Repo publik berisi foto contoh dan tautan afiliasi dari penggunaan sebelumnya, sehingga periksa dan ganti tautan dengan tautan milik sendiri sebelum menggunakan caption untuk promosi.

## Membuat gambar dan prompt

1. Klik kotak tujuan sampai garis ungu muncul, lalu tekan Ctrl+V atau klik Tempel. Untuk memilih file, klik Unggah atau seret foto ke kotak. Klik × untuk melepas foto.
2. Tambahkan hingga lima foto produk, satu referensi, dan satu foto tempat bila perlu. Foto tempat menjadi latar gambar dan menggantikan pilihan Latar tempat, sedangkan referensi hanya dipakai untuk pose dan komposisi. Referensi bisa berupa rangkaian capture gerakan. Format JPG, PNG dan WebP, maksimum 16 MB per file. Klik ikon gembok pada wajah, referensi, atau tempat agar foto tetap terpasang saat Reset dan saat server dijalankan lagi. Untuk mengganti, klik gembok lagi lalu × dan unggah foto baru. Kunci lagi untuk menyimpannya. Foto terkunci disimpan di IndexedDB pada profil browser dan alamat lokal yang sama. Menghapus data situs juga menghapus kunci. Membuka kunci tidak menghapus foto dari riwayat pekerjaan.
3. Pilih jumlah hasil, rasio, latar, pencahayaan, arahan tambahan dan durasi Flow. Pilih Tulis sendiri untuk latar atau lampu khusus.
4. Nyalakan **Buat Sekaligus** agar tiap gambar mendapat prompt. Untuk hasil yang sudah ada, buka Riwayat, tentukan gaya dan durasi saat ini, lalu klik **Buat prompt saja**. Prompt baru memakai pengaturan terbaru.
5. **Buat lagi** memakai foto dan pengaturan awal, kecuali **Tampilan model** dan **Ruang di atas kepala** yang mengikuti pilihan terbaru. Default sampai tengah paha dengan ruang atas 12% dari tinggi gambar. Persentase adalah target untuk AI. Saat subjek banyak bergerak, coba 16%. Setiap hasil baru menyimpan komposisinya untuk pembuatan prompt Flow. **Unduh** menyimpan PNG terpilih. **Salin** menyalin prompt Inggris untuk ditempel ke Flow. Aplikasi ini tidak merender video.
6. **Riwayat** membuka hasil lama. **Baru** mengosongkan kanvas dan **Reset** mengembalikan pengaturan. Klik Pilih di Riwayat untuk memilih dan menghapus pekerjaan beserta folder hasil secara permanen.
7. **Edit gambar** membuat varian dari gambar terpilih. Pilih jenis perubahan, masukkan referensi baru, dan pilih elemen yang dipertahankan.

## Pengaturan otomatis

Studio mengingat pengaturan, judul dan prompt tambahan di profil browser dan alamat lokal yang sama. Kiriman Shopee baru mengganti judul dan foto tanpa mengubah kategori manual. Pilih Otomatis bila sering berganti jenis produk. Kiriman terpilih dimuat lagi selama tersedia, kecuali setelah foto produk diubah manual. Wajah, referensi, dan foto tempat yang diunggah otomatis disimpan dalam galeri lokal. Klik Galeri untuk memilih ulang foto. Gunakan gembok pada wajah, referensi, atau tempat untuk mempertahankan foto aktif setelah refresh atau mulai ulang. Reset mengembalikan pengaturan awal dan mengosongkan isian tanpa melepas foto terkunci.

## Clone Pose

Unggah video, beri nama gaya, pilih durasi, model dan penalaran, lalu klik Analisis & simpan gaya. Aplikasi memakai FFmpeg untuk mendeteksi kandidat cut, mengambil frame, dan memperkirakan ketukan audio. ChatGPT membuat template gerakan yang masuk ke Prompt tersimpan bersama preview video. Pilih gaya tersebut di Studio dan buat prompt untuk gambar produk. Format Outfit Cut menyusun satu aksi sederhana per detik, dengan pola NEAR dan FAR serta instruksi hard jump cut.

## Daftar produk

Buka **Daftar produk** untuk melihat semua kiriman yang masih ada di database. Setiap kiriman baru membuat satu baris, sehingga dua varian yang dikirim terpisah dapat memiliki tag dan caption masing-masing. Tidak ada lagi penghapusan otomatis setelah 20 kiriman. Dropdown Studio tetap menampilkan 20 kiriman terbaru.

Di Shopee Analyzer 1.4.0, buat link afiliasi di halaman produk lalu buka **Buat Konten Promosi** pada tab yang sama. Periksa link dan tag sebelum mengirim. Data yang sudah ada sebelum pembaruan tidak memiliki link atau tag. Isi melalui ikon pensil. Mengubah teks tag di Studio tidak membuat ulang tautan pelacakan Shopee.

**Buat caption** menggunakan judul produk dan koneksi Codex saat tombol ditekan. Centang beberapa produk untuk membuat caption massal. Format teks, hashtag, atau link afiliasi dengan tag bisa dipilih. Pengaturan gaya penulisan ada di ikon gerigi, bagian Prompt caption. Edit melalui ikon pensil atau salin dengan tombol salin. **Ekspor XLS** mengekspor pilihan saat ada centang, atau semua baris yang cocok dengan pencarian. Foto berupa tautan lokal untuk tiap gambar. Buka tautan pada komputer yang menjalankan server Studio selama produk masih tersimpan.

### Label produk

Ikon label di kolom Aksi memberi teks dan warna pada satu produk, misalnya **Skip** kuning. Seluruh barisnya ikut berwarna tipis. Ada sembilan warna siap pakai dan satu warna bebas. Label yang sudah dipakai bisa dipilih lagi dengan satu klik, dan teksnya ikut dalam pencarian.

### Video produk

Setiap produk punya kode tetap, misalnya **P007**, di bawah namanya. Ekspor video dari aplikasi edit ke folder video (bawaan `D:\Konten\Siap Posting`) dengan nama diawali kode itu: `P007.mp4`, `P007-2.mp4`, atau `P007 tas.mp4`. Video terpasang otomatis saat daftar dibuka atau saat kembali ke halaman ini. Nama lain bisa dipasang lewat **Tambah video**. File video juga bisa diseret ke kolom Video: file yang sudah ada di folder video langsung dipasang, file dari tempat lain disalin ke folder itu dengan nama kode produk. Boleh memakai subfolder per halaman, misalnya `Siap Posting\Nona Risa\P007.mp4`; nama subfolder tampil di bawah video. **Pilih video** menyediakan tombol saring per subfolder, mengingat pilihan terakhir, dan hanya menampilkan video yang belum terpasang. Folder diganti di jendela yang sama.

Studio hanya menyimpan lokasi file. Melepas video atau menghapus produk tidak menghapus file aslinya, dan video yang dilepas tidak dipasang otomatis lagi. File yang dipindah atau diganti nama ditandai **File tidak ditemukan**. Gambar kecil dan durasi memerlukan FFmpeg.

Kode ada di integrations/shopee/videos.js dan public/products/videos.js. Tes: `node tests/videos.cjs`.

### Kirim ke FB Autofill

Pilih produk lalu klik **Tambahkan ke FB Autofill** untuk mengirim video, caption, dan link ke ekstensi FB Autofill di Chrome tertentu, tanpa xlsx dan tanpa menyalin video. Persiapan sekali per Chrome: di ekstensi buka **Pengaturan**, isi **Nama Chrome ini**. Bila namanya sama dengan nama folder FP, misalnya `Nona Risa`, video dari folder itu otomatis diarahkan ke sana.

Satu video menjadi satu baris posting. Produk tanpa video atau caption dilewati. Kiriman tidak langsung diposting: jalankan atau jadwalkan dari ekstensi. Chrome yang tertutup menerima kiriman saat dibuka lagi. Kolom **Posting** menampilkan hasil per Chrome dan diperbarui sekitar tiap menit; tombol silang membatalkan kiriman yang belum terbit. Perubahan caption atau link ikut diperbarui selama belum terbit. Video yang sama tidak dikirim dua kali ke Chrome yang sama kecuali **Kirim ulang** dicentang.

Ekstensi melapor lewat `POST /api/shopee/autofill/sync`. Akses lintas asal hanya untuk ID ekstensi FB Autofill (`RUPA_AUTOFILL_ID` untuk ID lain). Kode ada di integrations/shopee/autofill.js dan public/products/posting.js. Tes: `node tests/autofill.cjs`.

Kotak centang di kepala tabel memilih seluruh hasil pencarian. Hapus satu atau beberapa produk hanya setelah memeriksa konfirmasi. Penghapusan mencakup foto kiriman dalam database dan data afiliasi, tanpa menghapus riwayat hasil generate. Cadangkan data/shopee.sqlite saat server mati jika diperlukan.

Modul archive.js, products.js dan export.js di integrations/shopee menangani penyimpanan, rute produk dan ekspor. Tampilan berada di public/products. Tes memakai database sementara di tests/products.cjs.

## Produk dari GetShopee

Gunakan Shopee Analyzer 1.3.0 atau lebih baru dari folder `D:\GetShopee V2\dist`. Buka chrome://extensions dan muat ulang ekstensi jika folder itu sudah terpasang. Untuk pemasangan pertama, aktifkan Mode developer dan pilih Load unpacked. Muat ulang halaman produk setelah pembaruan. Gunakan profil Chrome yang menyimpan wajah dan referensi terkunci.

1. Di halaman produk Shopee, klik **Buat Konten Promosi** di dekat judul. Edit judul bila perlu, pilih 1–5 foto dengan varian yang sama dan klik **Tambahkan ke Rupa Studio**.
2. Saat Studio belum berjalan, Chrome menyimpan judul dan foto di IndexedDB ekstensi. Buka Jalankan.bat. Selama Chrome dan ekstensi aktif, pengiriman dicoba lagi saat tab Studio selesai dimuat dan secara berkala sekitar 30 detik selama masih ada antrean.
3. Studio memilih kiriman terbaru. Pilih ulang kiriman lain lewat **Kiriman Shopee**. Database lokal `data/shopee.sqlite` menyimpan hingga 20 kiriman terakhir. Foto disesuaikan hingga sisi terpanjang 2560 piksel. Mengirim produk tidak memulai generate.
4. Periksa judul, kategori dan gaya gerakan. Otomatis mempertimbangkan judul dan foto. Gunakan kategori manual bila judul ambigu. Kombinasi menyatukan tempo referensi dengan gerakan promosi. Pilihan lain mengutamakan produk, referensi, aktivitas harian atau demonstrasi detail. Untuk sandal, pilih Seluruh badan agar kaki terlihat. Untuk kacamata, perhatikan apakah filter penyamaran menutupi detail produk.
5. Pilih **Buat gambar** atau **Buat gambar + prompt** untuk produk baru. Tombol **Buat lagi** menggunakan produk dan judul dari hasil lama. Judul dan foto juga dapat diisi manual tanpa ekstensi.

Ekstensi mengakses jaringan lokal melalui service worker. Endpoint impor hanya menerima unggahan produk dan tidak menjalankan AI. Server mendengarkan di 127.0.0.1 port 3211. Tidak ada layanan Windows tambahan. Browser mengizinkan akses host localhost per alamat tanpa membatasi port, sedangkan kode integrasi hanya memakai port 3211. Berkas integrasi ada di `integrations/shopee`, `public/shopee.js` dan `prompts/product-context.js`.

## Identitas wajah

Ketiga saklar aktif saat pertama dibuka dan setelah Reset. **Pertahankan identitas wajah** memperkuat instruksi agar hanya foto Wajah model yang menentukan identitas. Saat dimatikan, instruksi dasar untuk mempertahankan wajah tetap berlaku. Tombol Kunci di kotak foto hanya menyimpan pilihan di browser.

Saklar produk dan pose bekerja terpisah. Sebelum mengirim permintaan gambar, server memakai YuNet secara lokal untuk mendeteksi dan menyamarkan wajah pada salinan referensi yang dipilih. Foto utama tidak diproses oleh detektor. Hasil Flow menggunakan gambar hasil dan referensi pose asli untuk membaca ekspresi. Tombol Buat lagi mengikuti posisi saklar terbaru, termasuk saat membuka riwayat lama.

Periksa ringkasan di bawah kanvas. Bila tidak ada wajah terdeteksi, aplikasi memakai foto tersebut tanpa penyamaran. Deteksi bisa melewatkan wajah kecil atau tertutup, dan bisa menyamarkan aksesori di sekitar mata. Matikan penyamaran produk bila detail produk di wajah harus terlihat. Fitur ini membantu konsistensi visual dan tidak menjamin anonimitas atau kemiripan sempurna.

Salinan bernama `*-masked.png` ada di folder pekerjaan. Model lokal [YuNet 2023mar](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) dan lisensinya ada di `models/yunet`. Implementasi deteksi, persiapan foto dan pembagian peran gambar ada di `identity/`.

## Prompt tersimpan

Di Studio, klik Simpan di sebelah Salin pada prompt video Flow. Periksa judul dan isi sebelum menyimpan. Di tab Prompt tersimpan, gunakan Tambah prompt untuk menulis manual. Pencarian mencakup judul dan isi. Edit atau Hapus hanya mengubah koleksi. Hasil di Riwayat tetap utuh.

Koleksi disimpan lokal dalam `data/prompts.sqlite`. Tutup server sebelum menyalin file ini untuk cadangan. Gunakan Node.js 24 yang mendukung modul bawaan `node:sqlite`.

Kode penyimpanan ada di `prompts/store.js`, validasi dan rute HTTP di `prompts/router.js`. Folder `public/prompts/` memisahkan akses API, logika tampilan dan CSS. Uji alur koleksi ada di `tests/prompts.cjs` dan dijalankan lewat `npm test` memakai direktori sementara.

## Penyimpanan dan koneksi

Tampilan memakai aset lokal. Saat membuka aplikasi, server mengecek login Codex. Pembuatan gambar dan teks memerlukan internet serta memakai akses dan batas akun ChatGPT lewat Codex App Server. Setiap hasil dibuat berurutan. Gunakan foto yang boleh dikirim ke OpenAI. Server hanya mendengarkan alamat lokal.

Folder data menyimpan setiap pekerjaan, salinan input yang dinormalisasi, hasil PNG dan file flow-N.txt. Foto input dibatasi sisi panjang 2560 piksel. Hasil disesuaikan menjadi 1080 × 1920, 1920 × 1080 atau 1024 × 1024. Jika rasio berbeda, aplikasi mempertahankan tepi atas dan memangkas bagian bawah atau kedua sisi sesuai kebutuhan. Untuk memindahkan pekerjaan terbaru ke PC lain, tutup server dan salin folder data ke folder aplikasi di PC tujuan. Codex juga dapat menyimpan salinan gambar di profil pengguna.

## Teknis

Lingkungan yang diuji memakai Node.js 24, Codex CLI 0.164 dan Chrome di Windows. Dependensi sudah dipasang. Jika dipindah ke PC lain, pasang Node.js dan Codex CLI, jalankan codex login dengan ChatGPT, lalu npm ci. Klik indikator koneksi untuk cek ulang. RUPA_MODEL dapat diatur sebelum menjalankan server bila model bawaan aplikasi tidak tersedia. Panduan AI ada di instructions. npm test menjalankan simulasi lokal di Chrome tanpa memakai akun AI.
