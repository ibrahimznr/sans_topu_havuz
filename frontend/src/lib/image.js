const MAX_SIDE = 2000;

// Telefon fotoğrafları büyüktür: göndermeden küçültülür. Küçük görsele dokunulmaz, içindeki kupon bilgisi korunsun.
export const shrink = async (file) => {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return file;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight);
    if (k >= 1) return file;
    const c = Object.assign(document.createElement("canvas"), { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok) => { c.toBlob((b) => ok(b || file), "image/jpeg", 0.9); });
  } catch {
    return file; // tarayıcı açamadıysa kararı sunucu verir
  } finally {
    URL.revokeObjectURL(url);
  }
};
