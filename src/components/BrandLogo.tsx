import { useSettings, useT } from '../state/settings';

// logo des herstellers, austauschbar über data/brands.ts
export function BrandLogo({ size }: { size: number }) {
  const { tl } = useT();
  const { brand } = useSettings();
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} role="img" aria-label={tl(brand.name)} className="shrink-0 text-brand" fill="currentColor" fillRule="evenodd">
      {brand.logo.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
