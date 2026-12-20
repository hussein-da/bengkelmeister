import { useEffect, useState } from 'react';

// zeigt ein foto aus dem lokalen speicher
export function BlobImage({ blob, alt, className = 'mt-2 max-h-48 max-w-full rounded-[var(--radius)]' }: { blob: Blob; alt: string; className?: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url ? <img src={url} alt={alt} className={className} /> : null;
}
