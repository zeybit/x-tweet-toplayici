# X Tweet Toplayıcı

Bir X hesabının gönderilerini, yanıtlarını ve retweet'lerini otomatik kaydırarak toplayan, filtreleyip CSV / Excel / JSON / TXT olarak export eden ücretsiz tarayıcı eklentisi.

- `extension/`: eklentinin kaynak kodu (Manifest V3)
- `site/`: Cloudflare Pages'te yayınlanan tanıtım ve indirme sayfası

## Yeni sürüm yayınlama
1. `extension/` içinde değişiklik yapın ve `manifest.json` içindeki `version` değerini artırın.
2. Zip'i yeniden oluşturun (depo kökünde):
   ```
   ./build.sh
   ```
3. Commit edip gönderin. Cloudflare Pages siteyi otomatik olarak günceller.

Cloudflare Pages ayarları: Build command boş, Build output directory `site`.
