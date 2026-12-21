// Tema visual video menurut kategori perusahaan (dipakai run.mjs; hasilnya ditulis ke job.json sebagai job.tema).
// pangan  : makanan, minuman, kedai kopi/kafe/restoran, ritel, barang konsumen -> rak warung + makan bersama di teras
// tambang : pertambangan, batu bara, energi, migas, mineral -> lokasi tambang terbuka
// bank    : perbankan, keuangan, asuransi -> aula kantor cabang (teller, ATM, antrean)
// digital : teknologi, internet, telekomunikasi -> jalan kota (motor ojek, kurir paket, papan layar aplikasi)
// kota    : otomotif, investasi, lainnya -> tanpa adegan khusus
// semua selain pangan: penutup di jalan depan papan nama
export function temaOf(category) {
  const c = String(category || '');
  if (/makan|minum|pangan|kuliner|kopi|kedai|kafe|cafe|coffee|restoran|rumah makan|roti|bakery|donat|ritel|retail|minimarket|supermarket|konsumen|consumer|rokok|tembakau|bumbu|susu/i.test(c)) return 'pangan';
  if (/tambang|mining|batu ?bara|coal|energi|energy|minyak|\bgas\b|migas|nikel|mineral|emas|logam|listrik|pembangkit/i.test(c)) return 'tambang';
  if (/bank|perbankan|keuangan|finansial|asuransi|pembiayaan|sekuritas|leasing/i.test(c)) return 'bank';
  if (/teknologi|digital|internet|aplikasi|e-?commerce|telekomunikasi|startup|platform|fintech/i.test(c)) return 'digital';
  return 'kota';
}
