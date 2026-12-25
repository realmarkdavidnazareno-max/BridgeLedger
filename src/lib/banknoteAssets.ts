import type { Currency } from '../types';
import ntd1000Img from '../assets/images/ntd_1000_modern_clean.jpg';
import ntd500Img from '../assets/images/ntd_500_modern_clean.jpg';
import ntd100Img from '../assets/images/ntd_100_modern_clean.jpg';
import php1000Img from '../assets/images/php_1000_modern_clean.jpg';
import php500Img from '../assets/images/php_500_modern_clean.jpg';
import php200Img from '../assets/images/php_200_modern_clean.jpg';

const BANKNOTE_IMAGES: Record<string, string> = {
  'NTD-1000': ntd1000Img,
  'NTD-500': ntd500Img,
  'NTD-100': ntd100Img,
  'PHP-1000': php1000Img,
  'PHP-500': php500Img,
  'PHP-200': php200Img,
};

/**
 * Returns the bundled high-resolution modern specimen banknote artwork URL
 * for client-side display (DOM & WebGL textures). Never import this module
 * from server.ts or Node test files.
 */
export function getBanknoteImageUrl(currency: Currency, value: number): string | null {
  return BANKNOTE_IMAGES[`${currency}-${value}`] ?? null;
}

export function getCurrencyBanknoteImageUrls(currency: Currency): string[] {
  const prefix = `${currency}-`;
  return Object.entries(BANKNOTE_IMAGES)
    .filter(([key]) => key.startsWith(prefix))
    .map(([, url]) => url);
}

