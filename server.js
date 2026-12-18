const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

// MySQL Baglanti Ayarlari (Otomatik yeniden baglanan havuz)
const db = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '12345',
    database: process.env.DB_NAME || 'webprogramlama',
    ssl: { rejectUnauthorized: false },
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    connectTimeout: 10000
});

// ========================
// OTOMATIK TABLO OLUSTURMA
// ========================
function tablolariOlustur() {
    const urunlerSql = `
        CREATE TABLE IF NOT EXISTS urunler (
            id INT AUTO_INCREMENT PRIMARY KEY,
            ad VARCHAR(255) NOT NULL,
            birim VARCHAR(50) DEFAULT 'Adet',
            fiyat DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
            stok DECIMAL(10, 2) NOT NULL DEFAULT 0.00
        )
    `;
    const musterilerSql = `
        CREATE TABLE IF NOT EXISTS musteriler (
            id INT AUTO_INCREMENT PRIMARY KEY,
            ad_soyad VARCHAR(255) NOT NULL,
            telefon VARCHAR(50) DEFAULT '',
            toplam_borc DECIMAL(10, 2) NOT NULL DEFAULT 0.00
        )
    `;
    const islemlerSql = `
        CREATE TABLE IF NOT EXISTS islemler (
            id INT AUTO_INCREMENT PRIMARY KEY,
            musteri_id INT NOT NULL,
            islem_tipi VARCHAR(50) NOT NULL,
            urun_adi VARCHAR(255) DEFAULT '',
            miktar DECIMAL(10, 2) NULL,
            birim_fiyat DECIMAL(10, 2) NULL,
            tutar DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
            aciklama TEXT,
            tarih TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (musteri_id) REFERENCES musteriler(id) ON DELETE CASCADE
        )
    `;

    db.query(urunlerSql, (err) => {
        if (err) console.error('urunler tablosu hatasi:', err.message);
        else console.log('urunler tablosu hazir');
    });

    db.query(musterilerSql, (err) => {
        if (err) console.error('musteriler tablosu hatasi:', err.message);
        else {
            console.log('musteriler tablosu hazir');
            db.query(islemlerSql, (err2) => {
                if (err2) console.error('islemler tablosu hatasi:', err2.message);
                else console.log('islemler tablosu hazir');
            });
        }
    });
}
tablolariOlustur();

// ========================
// 1. URUNLER (DEPO / STOK)
// ========================

// Tum urunleri getir
app.get('/api/urunler', (req, res) => {
    db.query('SELECT * FROM urunler ORDER BY id DESC', (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// Depoya yeni urun ekle
app.post('/api/urunler', (req, res) => {
    const { ad, birim, fiyat, stok } = req.body;
    const sql = 'INSERT INTO urunler (ad, birim, fiyat, stok) VALUES (?, ?, ?, ?)';
    db.query(sql, [ad, birim || 'Adet', fiyat, stok], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ message: 'Urun eklendi', id: result.insertId });
    });
});

// Mevcut urunu guncelle
app.put('/api/urunler/:id', (req, res) => {
    const { id } = req.params;
    const { ad, birim, fiyat, stok } = req.body;
    const sql = 'UPDATE urunler SET ad = ?, birim = ?, fiyat = ?, stok = ? WHERE id = ?';
    db.query(sql, [ad, birim, fiyat, stok, id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Urun guncellendi' });
    });
});

// Hizli stok ekle (mevcut stogun ustune ekler)
app.post('/api/urunler/:id/stok-ekle', (req, res) => {
    const { id } = req.params;
    const miktar = Number(req.body.miktar);
    if (miktar <= 0) return res.status(400).json({ error: 'Miktar 0 dan buyuk olmali' });

    db.query('UPDATE urunler SET stok = stok + ? WHERE id = ?', [miktar, id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Stok eklendi' });
    });
});

// Urun sil
app.delete('/api/urunler/:id', (req, res) => {
    const { id } = req.params;
    db.query('DELETE FROM urunler WHERE id = ?', [id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Urun silindi' });
    });
});

// ========================
// 2. MUSTERILER (DEFTER)
// ========================

// Tum musterileri getir
app.get('/api/musteriler', (req, res) => {
    db.query('SELECT * FROM musteriler ORDER BY toplam_borc DESC, ad_soyad ASC', (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// Yeni musteri ekle
app.post('/api/musteriler', (req, res) => {
    const { ad_soyad, telefon } = req.body;
    const sql = 'INSERT INTO musteriler (ad_soyad, telefon, toplam_borc) VALUES (?, ?, 0)';
    db.query(sql, [ad_soyad, telefon || ''], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ message: 'Musteri eklendi', id: result.insertId });
    });
});

// Musteri sil
app.delete('/api/musteriler/:id', (req, res) => {
    const { id } = req.params;
    db.query('DELETE FROM musteriler WHERE id = ?', [id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Musteri silindi' });
    });
});

// Bir musterinin tum islemlerini getir
app.get('/api/musteriler/:id/islemler', (req, res) => {
    const { id } = req.params;
    db.query('SELECT * FROM islemler WHERE musteri_id = ? ORDER BY tarih DESC, id DESC', [id], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// ========================
// 3. ISLEMLER (SATIS, ODEME & IPTAL)
// ========================

// Tum hareketleri getir
app.get('/api/islemler', (req, res) => {
    const sql = `
        SELECT i.*, m.ad_soyad, m.telefon
        FROM islemler i
        JOIN musteriler m ON i.musteri_id = m.id
        ORDER BY i.tarih DESC, i.id DESC
    `;
    db.query(sql, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// Satis yap (Depodan dus + Deftere borc yaz + Not kaydet)
app.post('/api/satis', (req, res) => {
    const { urun_id, musteri_id, miktar, odeme_durumu, aciklama } = req.body;

    db.query('SELECT * FROM urunler WHERE id = ?', [urun_id], (err, urunler) => {
        if (err) return res.status(500).json({ error: err.message });
        if (urunler.length === 0) return res.status(404).json({ error: 'Urun bulunamadi' });

        const urun = urunler[0];
        const adet = Number(miktar);
        const birimFiyat = Number(urun.fiyat);
        const tutar = adet * birimFiyat;

        if (adet <= 0) return res.status(400).json({ error: 'Miktar 0 dan buyuk olmali' });
        if (Number(urun.stok) < adet) return res.status(400).json({ error: 'Yetersiz stok!' });

        // 1. Depodan stok dus
        db.query('UPDATE urunler SET stok = stok - ? WHERE id = ?', [adet, urun_id], (err2) => {
            if (err2) return res.status(500).json({ error: err2.message });

            const islemTipi = odeme_durumu === 'PESIN' ? 'PESIN_SATIS' : 'SATIS';

            // 2. Islem tarihcesine kaydet (aciklama dahil)
            const insertSql = `
                INSERT INTO islemler (musteri_id, islem_tipi, urun_adi, miktar, birim_fiyat, tutar, aciklama)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `;
            db.query(insertSql, [musteri_id, islemTipi, urun.ad, adet, birimFiyat, tutar, aciklama || ''], (err3) => {
                if (err3) return res.status(500).json({ error: err3.message });

                // 3. Eger veresiye ise musterinin toplam borcuna ekle
                if (odeme_durumu !== 'PESIN') {
                    db.query('UPDATE musteriler SET toplam_borc = toplam_borc + ? WHERE id = ?', [tutar, musteri_id], (err4) => {
                        if (err4) return res.status(500).json({ error: err4.message });
                        res.json({ message: 'Veresiye satis kaydedildi!' });
                    });
                } else {
                    res.json({ message: 'Pesin satis kaydedildi!' });
                }
            });
        });
    });
});

// Odeme (tahsilat) al (Borctan dus + Not kaydet)
app.post('/api/odeme', (req, res) => {
    const { musteri_id, tutar, aciklama } = req.body;
    const odemeTutar = Number(tutar);

    if (odemeTutar <= 0) return res.status(400).json({ error: 'Tutar 0 dan buyuk olmali' });

    const insertSql = `
        INSERT INTO islemler (musteri_id, islem_tipi, urun_adi, miktar, birim_fiyat, tutar, aciklama)
        VALUES (?, 'ODEME', 'Borc Odemesi', NULL, NULL, ?, ?)
    `;
    db.query(insertSql, [musteri_id, odemeTutar, aciklama || ''], (err) => {
        if (err) return res.status(500).json({ error: err.message });

        db.query('UPDATE musteriler SET toplam_borc = toplam_borc - ? WHERE id = ?', [odemeTutar, musteri_id], (err2) => {
            if (err2) return res.status(500).json({ error: err2.message });
            res.json({ message: 'Odeme alindi!' });
        });
    });
});

// Yanlis islemi IPTAL ET / GERI AL
app.delete('/api/islemler/:id', (req, res) => {
    const { id } = req.params;

    db.query('SELECT * FROM islemler WHERE id = ?', [id], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        if (results.length === 0) return res.status(404).json({ error: 'Islem bulunamadi' });

        const islem = results[0];

        const kaydiSil = () => {
            db.query('DELETE FROM islemler WHERE id = ?', [id], (errDel) => {
                if (errDel) return res.status(500).json({ error: errDel.message });
                res.json({ message: 'Islem iptal edildi ve geri alindi!' });
            });
        };

        if (islem.islem_tipi === 'ODEME') {
            // Odeme iptal edilirse musterinin borcuna geri ekle
            db.query('UPDATE musteriler SET toplam_borc = toplam_borc + ? WHERE id = ?', [islem.tutar, islem.musteri_id], (err1) => {
                if (err1) return res.status(500).json({ error: err1.message });
                kaydiSil();
            });
        } else {
            // Satis iptal edilirse stogu urun adina gore depoya geri ekle
            db.query('UPDATE urunler SET stok = stok + ? WHERE ad = ?', [islem.miktar, islem.urun_adi], () => {
                if (islem.islem_tipi === 'SATIS') {
                    // Veresiye satis ise borctan dus
                    db.query('UPDATE musteriler SET toplam_borc = toplam_borc - ? WHERE id = ?', [islem.tutar, islem.musteri_id], (err2) => {
                        if (err2) return res.status(500).json({ error: err2.message });
                        kaydiSil();
                    });
                } else {
                    kaydiSil();
                }
            });
        }
    });
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sunucu calisiyor: http://localhost:${PORT}`);
});
