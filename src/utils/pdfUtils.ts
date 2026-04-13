import type jsPDF from 'jspdf';

let cachedFontB64: string | null = null;

async function fetchArabicFont(): Promise<string | null> {
  if (cachedFontB64) return cachedFontB64;
  try {
    const res = await fetch(
      'https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io/fonts/NotoSansArabic/full/ttf/NotoSansArabic-Regular.ttf'
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buffer = await res.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunk = 8192;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    cachedFontB64 = btoa(binary);
    return cachedFontB64;
  } catch (err) {
    console.warn('[pdfUtils] Arabic font load failed:', err);
    return null;
  }
}

export const ARABIC_FONT = 'NotoSansArabic';

export async function embedArabicFont(doc: jsPDF): Promise<boolean> {
  const b64 = await fetchArabicFont();
  if (!b64) return false;
  doc.addFileToVFS('NotoSansArabic-Regular.ttf', b64);
  // Register under both 'normal' and 'bold' using the same TTF so that
  // jspdf-autotable headStyles / footStyles with fontStyle:'bold' still
  // resolve to our Arabic-capable font instead of falling back to a
  // built-in Latin-only font that produces garbled Kurdish output.
  doc.addFont('NotoSansArabic-Regular.ttf', ARABIC_FONT, 'normal');
  doc.addFont('NotoSansArabic-Regular.ttf', ARABIC_FONT, 'bold');
  doc.setFont(ARABIC_FONT, 'normal');
  return true;
}

export interface PageImageOptions {
  header: string | null;
  footer: string | null;
  headerH?: number;
  footerH?: number;
}

export function makeDidDrawPage(doc: jsPDF, opts: PageImageOptions) {
  const { header, footer, headerH = 22, footerH = 18 } = opts;
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();

  return (_data: any) => {
    if (header) {
      try { doc.addImage(header, 'PNG', 0, 0, pw, headerH); } catch {}
    }
    if (footer) {
      try { doc.addImage(footer, 'PNG', 0, ph - footerH, pw, footerH); } catch {}
    }
  };
}

export function getHeaderFooter(): PageImageOptions {
  return {
    header: localStorage.getItem('shahd_hr_header'),
    footer: localStorage.getItem('shahd_hr_footer'),
  };
}
