# AGENTS.md - Direktori Skill Proyek

> Berkas ini mendaftar secara khusus skill-skill yang wajib dipatuhi dan dimuat dalam proyek ini.  
> Seluruh asisten AI yang mengerjakan proyek ini **WAJIB** membaca file ini dan memuat aturan dari skill yang terdaftar di bawah menggunakan `read_file` saat menjalankan tugas terkait.

---

## Daftar Skill Terpilih

| No | Nama Skill | Lokasi File (Path) | Peran & Alasan Dipilih |
| :---: | :--- | :--- | :--- |
| 1 | `make-interfaces-feel-better` | `file:///C:/Users/WORKPLUS/.gemini/config/skills/make-interfaces-feel-better/SKILL.md` | Menjaga presisi detail rekayasa UI (*concentric border-radius*, *optical alignment*, *tabular-nums*, *hit area* minimal 40px, `text-wrap: balance/pretty`, serta transisi properti spesifik tanpa `transition: all`). |
| 2 | `emil-design-eng` | `file:///C:/Users/WORKPLUS/.gemini/config/skills/emil-design-eng/SKILL.md` | Mengatur kualitas interaksi komponen & gerak (*custom ease-out* cepat < 300ms untuk *collapsible sidebar* dan *slide-over drawer*, umpan balik tekan `:active` `scale(0.97)`, serta meniadakan animasi pada pintasan keyboard seperti `Ctrl+K`). |
| 3 | `apple-design` | `file:///C:/Users/WORKPLUS/.gemini/config/skills/apple-design/SKILL.md` | Mengatur skala tipografi tegas (*display hero* besar dengan *negative tracking* & *tight leading*), konsistensi spasial masuk/keluar panel, serta pemisahan hierarki material agar fokus utama menonjol. |
| 4 | `redesign-existing-projects` | `file:///C:/Users/WORKPLUS/.gemini/antigravity/skills/taste-skill/skills/redesign-skill/SKILL.md` | Panduan audit & perombakan antarmuka proyek berjalan tanpa merusak fungsionalitas: membuang pola kartu seragam yang monoton, memperkuat kontras Hero, memangkas teks bertele-tele, dan merapikan ritme vertikal. |
| 5 | `dashboard-builder` | `file:///C:/Users/WORKPLUS/.gemini/config/skills/dashboard-builder/SKILL.md` | Menjaga disiplin informasi dashboard operasional agar langsung menjawab kondisi kesehatan sistem, titik *bottleneck*, perubahan tren, dan tindakan yang harus diambil tanpa *vanity text* berlebihan. |
| 6 | `rust-patterns` | `file:///C:/Users/WORKPLUS/.gemini/config/skills/rust-patterns/SKILL.md` | Menjaga kualitas arsitektur backend Rust (Tauri v2 & `calamine`): kepemilikan memori efisien, penanganan error `Result` yang aman tanpa `.unwrap()` sembarangan, serta pemodelan tipe data yang bersih. |
| 7 | `shadcn` | `file:///C:/Users/WORKPLUS/.gemini/config/skills/shadcn/SKILL.md` | Menyediakan standar *design tokens* warna semantik OKLCH (`--primary`, `--muted-foreground`, `--destructive`, `--sidebar-*`) dan komponen primitif siap pakai (`Button`, `Badge`, `Card`, `Table`, `Sheet`, `Tabs`) melalui **Basecoat CSS** (port resmi `shadcn/ui` untuk Vanilla HTML/CSS tanpa bloat React). |
| 8 | `ponytail` | `file:///C:/Users/WORKPLUS/.gemini/config/skills/ponytail/skills/ponytail/SKILL.md` | Menegakkan disiplin *Lazy Senior Dev* (YAGNI & *The Ladder*): pakai yang sudah ada/bawaan sebelum menulis ulang CSS/JS kustom, minimalkan jumlah berkas & baris kode, serta hindari *over-engineering* atau dependensi berat yang tidak perlu. |
| 9 | `impeccable` | `file:///C:/Users/WORKPLUS/.gemini/config/skills/impeccable/SKILL.md` | Mengatur strategi warna OKLCH berlapis (`colorize`), kualitas gerak yang presisi & `prefers-reduced-motion` (`animate`), serta validasi kualitas antarmuka (`craft-floor` & detector). |

---

## Instruksi Eksekusi untuk Asisten AI

1. **Pemuatan On-Demand:** Jangan mengandalkan ringkasan otomatis global yang terpotong. Saat mengerjakan tugas terkait domain di atas, asisten **WAJIB** membaca instruksi lengkap dari tautan path skill terpilih di atas menggunakan perkakas `read_file`.
2. **Kepatuhan Terhadap Standar:** Seluruh implementasi kode wajib mematuhi panduan desain, batas toleransi, dan checklist dari skill yang telah dikunci di dalam berkas ini.
3. **Integritas Konfigurasi:** Jangan mengganti atau menambah skill secara sembarangan tanpa melewati evaluasi kebutuhan fungsional proyek.
