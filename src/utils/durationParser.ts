export function parseDurationInput(raw: string): number | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.includes(':')) {
    const parts = trimmed.split(':');
    if (parts.length < 2 || parts.length > 3) {
      return NaN;
    }
    const nums = parts.map((p) => {
      if (!/^\d+(?:\.\d+)?$/.test(p.trim())) return NaN;
      return Number(p.trim());
    });
    if (nums.some((n) => !Number.isFinite(n) || n < 0)) {
      return NaN;
    }
    if (nums.length === 2) {
      const [minutes, seconds] = nums;
      return minutes * 60 + seconds;
    }
    const [hours, minutes, seconds] = nums;
    return hours * 3600 + minutes * 60 + seconds;
  }

  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return NaN;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) && num >= 0 ? num : NaN;
}
