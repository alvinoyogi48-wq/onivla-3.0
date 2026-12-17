// Tema visual video menurut kategori perusahaan (dipakai run.mjs; hasilnya ditulis ke job.json sebagai job.tema).
// pangan  : makanan, minuman, ritel, barang konsumen -> rak warung + makan bersama di teras
// tambang : pertambangan, batu bara, energi, migas, mineral -> (adegan tambang menyusul)
// kota    : bank, teknologi, otomotif, investasi, lainnya -> tanpa rak makanan, penutup di jalan depan papan nama
export function temaOf(category) {
  const c = String(category || '');
  if (/makan|minum|pangan|kuliner|ritel|retail|minimarket|supermarket|konsumen|consumer|rokok|tembakau|bumbu|susu/i.test(c)) return 'pangan';
  if (/tambang|mining|batu ?bara|coal|energi|energy|minyak|\bgas\b|migas|nikel|mineral|emas|logam|listrik|pembangkit/i.test(c)) return 'tambang';
  return 'kota';
}
