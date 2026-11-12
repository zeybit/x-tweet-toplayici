# X Tweet Toplayıcı (tarayıcı eklentisi)

Bir X hesabının gönderilerini, yanıtlarını, alıntılarını ve retweet'lerini **ücretsiz** toplar. Sayfayı kendisi kaydırır, sizin bir şey yapmanız gerekmez. Topladıklarını filtreleyip CSV / Excel / JSON / TXT olarak export edebilirsiniz.

Chrome, Edge, Brave ve Opera'da (Chromium tabanlı tarayıcılarda) çalışır.

## Kurulum (bir kerelik)
1. Zip'i bir klasöre çıkarın (ör. `Belgeler/x-tweet-toplayici`). Klasörü silmeyin; eklenti oradan çalışır.
2. Chrome'da adres çubuğuna `chrome://extensions` yazın (Edge'de `edge://extensions`).
3. Sağ üstten **Geliştirici modu**'nu açın.
4. **Paketlenmemiş öğe yükle** düğmesine basıp çıkardığınız klasörü seçin.
5. Araç çubuğundaki yapboz simgesinden **X Tweet Toplayıcı**'yı sabitleyin.
6. Aynı tarayıcıda **x.com'a giriş yapın**. Mümkünse ana hesabınız yerine ikinci bir hesap kullanın.

## Kullanım
1. Eklenti simgesine tıklayın, dashboard açılır.
2. Kullanıcı adını yazın ve yöntemi seçin:
   - **Profil (hızlı):** Profil sayfasını aşağı kaydırır. Dakikalar sürer, ancak X genellikle birkaç yüz ila birkaç bin gönderiden sonra daha eskisini göstermez.
   - **Derin (tüm geçmiş):** Önce profili tarar, sonra X aramasında ay ay geriye giderek hesabın ilk gönderisine kadar iner. Büyük hesaplarda saatler sürebilir.
3. **Toplamayı başlat**'a basın. Küçük bir X penceresi açılır ve kendi kendine kaydırır. Gönderiler dashboard'da canlı olarak birikir.
   - O pencereyi **küçültmeyin** ve tamamen başka bir pencerenin altında bırakmayın. X, görünmeyen sayfada yeni gönderi yüklemez; böyle bir durumda dashboard uyarı verir. Pencere ekranın bir köşesinde açık kalsın, siz başka işlerinize devam edebilirsiniz.
   - İş bitince pencere kendiliğinden kapanır. **Durdur** ile istediğiniz an durdurabilirsiniz; o ana kadar toplananlar kaybolmaz.
4. Filtreleyin, seçin ve export edin. **"Medya içeren gönderileri dahil et"** kutusuyla medyalı gönderileri export'a ekleyip çıkarabilirsiniz.

Toplanan veriler tarayıcıda saklanır (**Kaydedilen hesaplar**). Aynı hesabı daha sonra tekrar toplarsanız yalnızca yeni gönderiler eklenir.

## Hız ve güvenlik
- **Yavaş** hızı uzun derin taramalar için önerilir; hesabınızın kısıtlanma riski en düşük olandır.
- X geçici bir sınır uygularsa ("Yeniden dene" düğmesi çıkarsa) eklenti bekleyip tekrar dener; sizin bir şey yapmanız gerekmez.
- Eklenti yalnızca kendi açtığı toplama penceresinde çalışır. Normal X kullanımınızı etkilemez. Hiçbir veri başka bir yere gönderilmez.

## Bilinen sınırlar
- Korumalı (gizli) hesaplar yalnızca onları takip ediyorsanız toplanabilir.
- Silinmiş gönderiler gelmez. Retweet'lerin beğeni ve retweet sayıları orijinal gönderiye aittir.
- X sayfa yapısını değiştirirse eklentinin güncellenmesi gerekebilir.
- X'in kullanım şartları otomatik veri toplamayı kısıtlar. Kullanım sorumluluğu size aittir. Verileri KVKK'ya uygun kullanın.
