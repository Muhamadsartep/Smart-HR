import { toast as sonnerToast } from 'sonner';

const BASE_STYLE: React.CSSProperties = {
  fontFamily: 'Vazirmatn, sans-serif',
  fontSize: 14,
  fontWeight: 600,
  direction: 'rtl',
  borderRadius: 10,
};

function success(message?: string) {
  sonnerToast.success(message ?? 'بە سەرکەوتوویی تۆمار کرا', {
    style: { ...BASE_STYLE, background: '#F0FDF4', color: '#166534', border: '1px solid #BBF7D0' },
    duration: 3500,
  });
}

function error(message?: string) {
  sonnerToast.error(message ?? 'هەڵەیەک ڕوویدا، تکایە دووبارە هەوڵ بدەرەوە', {
    style: { ...BASE_STYLE, background: '#FEF2F2', color: '#991B1B', border: '1px solid #FECACA' },
    duration: 4500,
  });
}

function deleted(message?: string) {
  sonnerToast.success(message ?? 'بە سەرکەوتوویی سڕایەوە', {
    style: { ...BASE_STYLE, background: '#FFF7ED', color: '#92400E', border: '1px solid #FED7AA' },
    duration: 3000,
  });
}

function info(message: string) {
  sonnerToast(message, {
    style: { ...BASE_STYLE, background: '#EFF6FF', color: '#1E40AF', border: '1px solid #BFDBFE' },
    duration: 3500,
  });
}

/**
 * Bilingual toast — shows Kurdish text with an English label appended.
 *
 * Examples:
 *   showToast('success', 'کارمەند زیادکرا', 'Employee added')
 *   → "کارمەند زیادکرا / Employee added"
 *
 *   showToast('error', 'هەڵەیەک ڕوویدا')
 *   → "هەڵەیەک ڕوویدا" (Kurdish only, en is optional)
 */
function showToast(
  type: 'success' | 'error' | 'info' | 'deleted',
  ku: string,
  en?: string,
) {
  const msg = en ? `${ku} / ${en}` : ku;
  if (type === 'success') success(msg);
  else if (type === 'error') error(msg);
  else if (type === 'deleted') deleted(msg);
  else info(msg);
}

export const toast = { success, error, deleted, info, show: showToast };
