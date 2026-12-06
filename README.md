# CAT FEEDER

Web React + Vite untuk firmware `../mqtt/feeder/feeder.ino`. Pengguna menekan tombol atau mengatur jadwal; web mengambil token sekali pakai otomatis. Upload ulang firmware MQTT terbaru untuk mengaktifkan recovery dari website.

## Menjalankan

Dari PowerShell:

```powershell
cd "D:\Code\Pembelajaran Kelas 12\Pelajaran - Pak Kokok\cat-feeder"
npm.cmd ci
npm.cmd test
npm.cmd run build
npm.cmd run dev
```

Buka alamat Local di laptop atau Network di HP pada jaringan yang sama. Jalankan server dari folder ini, bukan salinan lama `D:\cat-feeder`. Alamat `192.168.0.152:5173` tidak otomatis menyajikan perubahan dari folder baru.

## Pengaturan EMQX

| Kolom | Nilai |
|---|---|
| Broker URL | `he11801e.ala.us-east-1.emqxsl.com` |
| WebSocket Port | `8084` |
| Path | `/mqtt` |
| Username/password | Kredensial MQTT dari Authentication EMQX |
| Device ID | `feeder01`, sama dengan firmware |
| Format pesan | Firmware ESP32 feeder01 (perintah teks) |
| Topic khusus | Kosongkan untuk memakai bawaan |

Pengaturan yang sudah tersimpan di browser tidak ditimpa oleh nilai default baru. Jika sebelumnya memakai port 8884, ganti manual menjadi 8084. Klik Connect. Simpan saja memutus koneksi lama agar konfigurasi topic tidak tercampur; hubungkan kembali setelah menyimpan.

EMQX Serverless dapat dipakai dalam kuota gratis dengan Spend Limit 0. Browser memakai WSS; ESP32 memakai MQTT TLS 8883. Password tidak ditanam di sumber. Pilihan ingat password memakai localStorage; jika tidak dicentang, sessionStorage. Keduanya dapat dibaca pemilik browser.

## Alur kontrol

1. Web subscribe `/status`, `/reply`, `/availability`, dan topic riwayat opsional.
2. Sebelum setiap perubahan, web meminta `status` baru dan menunggu balasan `OK: status diperbarui.` beserta token baru. Status retained tidak digunakan untuk mengonfirmasi perintah.
3. Web mengirim `TOKEN perintah` dengan QoS 0 dan Retain OFF. Setelah itu web menunggu balasan firmware dan status bertoken berbeda sebelum melanjutkan.
4. Timeout, offline, atau penolakan menghentikan urutan. Web tidak mengirim ulang `feed` otomatis. Jika hasil belum terkonfirmasi, periksa servo dan mangkuk sebelum mencoba lagi.

Token tetap berlaku 60 detik di firmware dan tidak disimpan oleh web ke localStorage. Tidak perlu menyalin token atau mengganti mode JSON/Plaintext.

Gunakan satu pengendali aktif saat mengirim perintah. Firmware belum memiliki request ID; perintah bersamaan dari MQTTX atau tab lain dapat mengganti token dan membuat konfirmasi ambigu. Penguatan untuk banyak pengendali memerlukan request ID yang dibalas firmware.

### Pemberian manual

Web mengambil porsi aktual dari ESP32. Jika berbeda dari pilihan pengguna, web mengirim `portion N` dan memverifikasinya dahulu. Kemudian web meminta token baru dan mengirim `feed`. Balasan mulai manual menandakan urutan diterima. Status kembali IDLE menandakan urutan gerak selesai, bukan pengukuran pakan keluar.

### Jadwal

Firmware mendukung dua slot. Jadwal disimpan lokal sampai tombol Kirim ke ESP32 ditekan. Web memvalidasi jam, siklus 1 sampai 3, jadwal ganda, kesiapan RTC, dan menit RTC saat ini.

Sinkronisasi mematikan kedua slot dahulu, kemudian mengaktifkan slot yang diminta. Ini memungkinkan pertukaran jam slot tanpa bentrok duplikat. Setiap perintah memakai token baru dan menunggu konfirmasi. Firmware belum mendukung penyimpanan dua slot sebagai satu transaksi: jika jaringan putus di tengah proses, sebagian slot bisa sudah berubah atau OFF. Web menandai perubahan belum tersinkron dan meminta pemeriksaan status; tidak melakukan rollback otomatis.

Label terverifikasi hanya diberikan setelah slot yang dilaporkan cocok dengan snapshot jadwal yang dikirim. Perubahan lokal saat proses berlangsung tetap ditandai belum dikirim. Menghapus daftar lokal menandainya belum dikirim, lalu Kirim ke ESP32 menonaktifkan kedua slot.

### Cek status dan recovery

Dashboard menyediakan **Cek status** untuk meminta data baru beserta balasan ESP32. Panel menampilkan mekanisme, penyimpanan, RTC, dan waktu data diterima. Data retained, data sebelum koneksi berubah, dan data berumur 60 detik tidak mengaktifkan tombol recovery.

**Recovery** aktif hanya pada profil firmware proyek, status `RECOVERY_REQUIRED`, dan penyimpanan `OK`. Konfirmasi browser meminta pemeriksaan langsung: penakar kosong, tidak macet, tangan jauh dari mekanisme. Setelah dikonfirmasi, web mengambil status/token baru dan memeriksa syarat lagi sebelum mengirim `TOKEN recover confirm`.

Web menunggu balasan mulai pemulihan dan status langsung `IDLE` dengan penyimpanan siap. Balasan mulai saja belum dianggap selesai. Timeout atau koneksi putus ditampilkan sebagai hasil belum pasti; perintah gerak tidak diulang otomatis. Periksa perangkat lalu gunakan Cek status. Recovery tidak menghapus konfigurasi atau mengatasi kemacetan mekanis. Firmware lama akan menolak perintah ini; upload ulang `../mqtt/feeder/feeder.ino`.

### Topic

| Topic | Isi |
|---|---|
| `catfeeder/feeder01/cmd` | `status` atau `TOKEN feed`, `TOKEN portion N`, `TOKEN off SLOT`, `TOKEN schedule SLOT HH MM CYCLES`, `TOKEN recover confirm` |
| `catfeeder/feeder01/status` | JSON status, jam, slot, manualCycles, token |
| `catfeeder/feeder01/reply` | Teks hasil atau alasan penolakan, bukan JSON |
| `catfeeder/feeder01/availability` | online/offline, retained dan Last Will |
| `catfeeder/feeder01/history` | Opsional; firmware saat ini tidak mengirim topic ini |

Riwayat lokal mencatat pemberian makan dari web ini, bukan recovery. Perintah `time` dan `reboot` tetap lewat Serial. Jam dashboard memakai jam browser; jadwal dijalankan berdasarkan RTC ESP32. Cocokkan RTC dengan waktu nyata sebelum mengandalkan jadwal.

Profil JSON generik tetap tersedia untuk firmware lain, tetapi tidak cocok dengan firmware token proyek ini.

## Struktur utama

- `src/mqtt/config.js`: topic dan default koneksi.
- `src/mqtt/protocol.js`: parser, validasi, dan pemetaan perintah.
- `src/mqtt/firmwareCommands.js`: pertukaran token, balasan, timeout, pembatalan.
- `src/mqtt/mqttClient.js`: transport MQTT.js.
- `src/hooks/FeederContext.jsx`: koneksi, kontrol manual, jadwal, dan riwayat React.
- `tests/mqtt.test.js`: pemeriksaan tanpa broker dan tanpa gerakan fisik.

## Verifikasi

Pemeriksaan lokal 29 November 2026: `npm.cmd test` lulus dan `npm.cmd run build` lulus (Vite 6.4.6). Build memberi peringatan bundle JavaScript lebih dari 500 kB, bukan kegagalan kompilasi.

`npm.cmd test` memeriksa rotasi token, balasan teks, status retained, kondisi sibuk, penolakan firmware, timeout, pembatalan koneksi, larangan retry feed otomatis, pertukaran jam slot, serta validasi jadwal. Transport uji meniru balasan firmware; ini bukan bukti koneksi broker atau gerakan servo nyata.

Uji perangkat dilakukan pengguna dengan penakar kosong:

1. Hubungkan web dan pastikan jam/status ESP32 tampil.
2. Pilih satu siklus, tekan Beri makan sekarang dan konfirmasi. Amati satu urutan, lalu status selesai.
3. Atur dua jadwal beberapa menit ke depan, kirim, lalu bandingkan dengan status Serial.
4. Putuskan koneksi saat menunggu balasan. Web harus melaporkan hasil belum pasti, bukan otomatis mengulang feed.
5. Periksa kondisi offline dan RECOVERY_REQUIRED. Setelah penakar diperiksa dan dikosongkan, tekan Cek status, Recovery, lalu konfirmasi. Amati gerak ke posisi isi dan laporan IDLE. Batal pada dialog tidak boleh mengirim perintah gerak.

Verifikasi tambahan 6 Desember 2026:

- PASS: `npm.cmd test` meliputi syarat state/penyimpanan recovery, menunggu IDLE, penolakan retained, kegagalan penyimpanan, timeout, putus koneksi, dan tanpa retry otomatis.
- PASS: `npm.cmd run build`; peringatan ukuran bundle masih ada.
- PASS: klik browser headless dengan transport MQTT tiruan. Cek status menampilkan hasil; Batal tidak mengirim recovery; Enter pada Recovery membuka konfirmasi; konfirmasi memulai proses; status IDLE menyelesaikan proses; retained dan offline menonaktifkan recovery; putus koneksi menampilkan hasil belum pasti tanpa pengiriman ulang.
- PASS: lebar 320, 390, 768, dan 1280 px tanpa overflow horizontal; kedua tombol minimal 44 px; tidak ada error JavaScript halaman selama pengujian.
- PASS: kontras panel baru pada putih, teks utama 15,83:1, teks bantuan/batas tombol 5,43:1, fokus/judul 7,68:1, error 6,47:1. Panel mengikuti warna, font, dan kartu dashboard agar pemeriksaan perangkat mudah ditemukan; tanpa animasi tambahan.

Tambahan UI mengikuti tampilan yang ada, berstatus draft tanpa arah desain tertulis. Uji broker nyata dan gerak servo tetap memerlukan ESP32 pengguna setelah upload ulang firmware.
