// Lettura codice a barre con fotocamera (html5-qrcode; richiede HTTPS o localhost).
let scanner;

export async function startScan(elId, onCode) {
  if (!window.Html5Qrcode) throw new Error('Libreria scanner non caricata');
  const F = window.Html5QrcodeSupportedFormats;
  scanner = new window.Html5Qrcode(elId, { formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E] });
  await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 260, height: 120 } },
    async code => { await stopScan(); onCode(code); });
}

export async function stopScan() {
  if (scanner?.isScanning) await scanner.stop().catch(() => {});
  scanner = null;
}
