// Paket kerja video (job.json) ditulis oleh video/run.mjs: nama perusahaan, tahun, kode saham, teks layar, dan segmen waktu.
export const JOB = await (await fetch('job.json')).json();
