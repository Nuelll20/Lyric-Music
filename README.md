# Panggung Lirik

Lirik lagu sebagai kota 3D. Setiap baris menjadi huruf raksasa yang bergerak satu per satu dengan gerak kamera sendiri, dan warna seluruh kota berbalik saat reff.

![Baris lirik berdiri di atas air di tengah kota](docs/tampilan.jpg)

## Coba tanpa Spotify

Jalankan server statis apa pun di folder `web`, misalnya `python -m http.server 8000 -d web`, lalu buka `http://127.0.0.1:8000/?demo`. Demo memakai lagu asli buatan proyek ini.

Tombol **Buka .lrc dan audio** memutar lagu dari komputermu sendiri: pilih satu berkas `.lrc` dan satu berkas audio sekaligus.

## Pakai dengan Spotify di Windows

1. Pasang [Python](https://www.python.org/downloads/) 3.11 atau lebih baru.
2. Klik dua kali `mulai.bat`. Pertama kali akan mengunduh pustaka yang diperlukan.
3. Putar lagu di aplikasi Spotify desktop.

Kalau lirik terlalu cepat atau lambat, geser dengan tombol `−` dan `+`. Nilainya diingat per judul lagu.

Lirik yang belum tersedia bisa ditambahkan sebagai `lirik/Artis - Judul.lrc`. Isi folder itu tidak ikut terunggah ke GitHub.

| Tombol | Fungsi |
|---|---|
| `f` | layar penuh |
| `t` | teks biasa di bawah layar |
| `p` | ganti warna |
| `[` dan `]` | geser waktu lirik |

## Cara kerja

```
Spotify desktop -> kontrol media Windows -> bridge/server.py -> browser (Three.js)
                                                  |
                                               LRCLIB (lirik)
```

- `bridge/server.py` membaca judul, artis, dan posisi lagu dari kontrol media Windows, dan hanya bisa diakses dari komputer itu sendiri.
- `web/js/lrc.js` mengubah LRC menjadi adegan. Baris yang berulang dianggap reff.
- `web/js/trace.js` dan `glyphs.js` melacak tepi huruf lalu memberinya ketebalan, sehingga aksara apa pun bisa menjadi benda 3D.
- `web/js/shots.js` mengatur susunan kata, gerak tiap huruf, dan kamera untuk sembilan jenis adegan.
- `web/js/world.js` menggambar kota, matahari, pita cahaya, serpihan, dan air yang beriak saat kata dinyanyikan.
- `web/js/post.js` memberi efek lensa: cahaya meluber, kabur gerak, dan butiran film.
- `web/js/stage.js` menyatukan semuanya. Gambar hanya bergantung pada posisi lagu, dan resolusi turun sendiri kalau perangkat tidak kuat.

Denyut dan riak mengikuti waktu kata, bukan analisis suara. Kalau pengaturan "kurangi gerakan" di perangkat aktif, kamera dan huruf dibuat tenang.

LRC biasa hanya punya waktu per baris, jadi waktu per kata diperkirakan dari panjang kata. LRC dengan stempel `<mm:ss.xx>` memakai waktu aslinya.

## Tema otomatis

`web/js/theme.js` menebak tema dari kata-kata lirik (Indonesia dan Inggris, plus sedikit Jepang dan Korea):

| Tema | Dunia dan partikel |
|---|---|
| Kota | gedung dan serpihan |
| Hujan | gedung, awan, hujan, dan riak di air |
| Laut | karang, ombak, dan gelembung |
| Langit malam | planet dan bintang |
| Cinta | bukit lembut dan hati |
| Alam | gunung dan daun |
| Pesta dan api | gedung dan bara |

Lagu yang liriknya rapat mendapat kamera lebih agresif, sedangkan lagu yang jarang katanya bergerak lebih lembut. Kata dalam baris juga ikut mengatur gerak: "jatuh" menjatuhkan huruf, "terbang" menerbangkannya.

Ini tebakan dari kata kunci, jadi kiasan bisa salah dibaca. Pilih sendiri lewat menu **Tema**; pilihannya diingat per judul lagu.

## Batasan

- Judul, artis, album, dan durasi lagu dikirim ke [LRCLIB](https://lrclib.net) untuk mencari lirik.
- Hak cipta lirik tetap milik pemegang haknya. Jangan mengunggah lirik lagu orang lain ke repo ini.
- Proyek ini tidak memakai Spotify Web API, karena [Developer Policy](https://developer.spotify.com/policy) Spotify melarang penggabungan kontennya dengan lirik dari layanan lain. Proyek ini tidak berafiliasi dengan Spotify.

## Tes

`npm test` (perlu Node 22 dan Python 3.11). Untuk mencoba penghubung tanpa Spotify: `python bridge/server.py --simulasi --buka`.
