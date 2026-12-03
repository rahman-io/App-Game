# Meteor Dash

Game arkade 2D berbasis HTML5 Canvas dan React yang siap di-deploy ke **GitHub Pages**.

## Cara Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

## Cara Live di GitHub Pages

Proyek ini sudah dikonfigurasi dengan GitHub Actions (`.github/workflows/deploy.yml`) dan `base` path otomatis di `vite.config.ts`.

1. **Upload / Push ke GitHub** pada branch `main` atau `master`.
2. Di repositori GitHub Anda, buka **Settings → Pages**.
3. Pada bagian **Build and deployment → Source**, pilih **GitHub Actions**.
4. Workflow **Deploy ke GitHub Pages** akan berjalan otomatis setiap kali Anda melakukan push (atau bisa dijalankan manual lewat tab **Actions → Run workflow**).
5. Setelah selesai, tautan game akan tampil di halaman **Settings → Pages** dan di ringkasan job `deploy`.
