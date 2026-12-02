const SUPPORTED_DOMAIN_REGEX = /(?:https?:\/\/)?(?:www\.|m\.|music\.|on\.|vm\.|vt\.)?(?:youtube\.com|youtu\.be|soundcloud\.com|tiktok\.com)\/[^\s<>"'`]+/i;
const GENERIC_HTTP_URL_REGEX = /https?:\/\/[^\s<>"'`]+/gi;

function stripTrailingPunctuation(url: string): string {
  return url.replace(/[),.;!?\]}>]+$/g, '');
}

export function extractSupportedUrl(rawText: string): string {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return '';
  }

  const httpMatches = trimmed.match(GENERIC_HTTP_URL_REGEX);
  if (httpMatches && httpMatches.length > 0) {
    const cleaned = httpMatches.map(stripTrailingPunctuation);
    const preferred = cleaned.find((u) => SUPPORTED_DOMAIN_REGEX.test(u));
    return preferred || cleaned[0];
  }

  const bareMatch = trimmed.match(SUPPORTED_DOMAIN_REGEX);
  if (bareMatch && bareMatch[0]) {
    return stripTrailingPunctuation(bareMatch[0]);
  }

  return trimmed;
}
