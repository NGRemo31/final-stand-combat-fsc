FINAL STAND: COMBAT - RENDER SÜRÜMÜ

DOSYALAR
- public/index.html : Oyunun Render uyumlu sürümü.
- server.js         : Hesap API'si ve gerçek zamanlı oda/lobi sunucusu.
- package.json      : Sunucu bağımlılıkları ve başlatma komutu.

ÖNEMLİ
Orijinal HTML dosyanız değiştirilmedi. Bu klasörde ayrı bir kopya hazırlanmıştır.
Oyun arayüzü ve savaş kodu korunmuştur. Eski claude.use('db') ve claude.use('room')
bağlantıları, Render sunucusunun API ve Socket.IO bağlantısına yönlendirilmiştir.
Claude sample tabanlı isteğe bağlı bot sohbeti kapatılmıştır; yerel sohbet yanıtı yedeği kalır.

RENDER KURULUMU
1. Bu klasörün tamamını GitHub'da yeni bir depoya yükleyin. Klasör yapısı korunmalı.
2. Render'da New + -> PostgreSQL ile bir veritabanı oluşturun.
3. Render'da New + -> Web Service ile GitHub deposunu bağlayın.
4. Runtime: Node. Build Command: npm install. Start Command: npm start.
5. İlk dağıtımda yalnızca şu değişkenleri ekleyin:
   DATABASE_URL = Render PostgreSQL'in Internal Database URL değeri
   JWT_SECRET = uzun ve tahmin edilmesi zor rastgele bir değer
6. Deploy edin ve oyunda yönetici hesabını (ör. NGRemin31) normal şekilde oluşturun.
7. Sonra Environment bölümüne ADMIN_USERNAME ve ADMIN_PASSWORD_HASH değişkenlerini ekleyin.
   ADMIN_USERNAME = oluşturduğunuz yönetici hesabının adı
   ADMIN_PASSWORD_HASH = aynı hesabın şifresinin SHA-256 özeti (aşağıdaki komutla üretilebilir)
8. Yeniden deploy edin ve yönetici hesabından çıkış yapıp tekrar giriş yapın. Böylece yönetici yetkisi sunucuda doğrulanır.

YÖNETİCİ ŞİFRE ÖZETİ
Bilgisayarda Node.js varsa:
node -e "console.log(require('crypto').createHash('sha256').update('fsc|SIFRENIZ').digest('hex'))"
SIFRENIZ yerine gerçek yönetici şifresini yazın. Bu özeti ADMIN_PASSWORD_HASH olarak girin.
Not: Yönetici hesabını sunucu ayarlarını eklemeden önce oluşturun. ADMIN_PASSWORD_HASH değeri hesap şifresiyle eşleşmezse yönetici paneli sunucu işlemlerini yapamaz. Uygulamanın mevcut istemci tarafı yönetici kontrolü de NGRemin31 adına bağlıdır.

SINIRLAR / TEST
- Oda ve oyuncu durumları gerçek zamanlıdır; sunucu yeniden başlarsa açık odalar kapanır.
- Hesaplar PostgreSQL'de kalıcı saklanır.
- Oyun içi hasar/öldürme doğrulaması şu an istemci tarafındadır; bu sürüm temel çok oyunculu eşitleme sağlar, rekabetçi/anti-hile güvenliği sağlamaz.
- Yayına almadan önce iki ayrı cihazda hesap, oda kurma, odaya katılma, sohbet ve maç testleri yapılmalıdır.
