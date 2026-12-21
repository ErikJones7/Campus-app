import QRCode from 'qrcode';
import { useMemo } from 'react';
import { View } from 'react-native';

// A QR code drawn with plain views (no SVG library needed). Dark runs in each row are merged
// into one view, so a ticket code is only a few hundred small rectangles.
export function QrCode({ value, size = 220, color = '#000', background = '#fff', label }: { value: string; size?: number; color?: string; background?: string; label?: string }) {
  const rows = useMemo(() => {
    const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const n = modules.size;
    const out: { y: number; x: number; w: number }[][] = [];
    for (let y = 0; y < n; y++) {
      const runs: { y: number; x: number; w: number }[] = [];
      let x = 0;
      while (x < n) {
        if (modules.get(y, x)) {
          let w = 1;
          while (x + w < n && modules.get(y, x + w)) w++;
          runs.push({ y, x, w });
          x += w;
        } else x++;
      }
      out.push(runs);
    }
    return { n, out };
  }, [value]);

  const quiet = 4; // the blank border scanners need
  const cell = size / (rows.n + quiet * 2);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label ?? 'QR code'} style={{ width: size, height: size, backgroundColor: background }}>
      {rows.out.flat().map((r) => (
        <View
          key={`${r.y}-${r.x}`}
          style={{ position: 'absolute', left: (r.x + quiet) * cell, top: (r.y + quiet) * cell, width: r.w * cell + 0.5, height: cell + 0.5, backgroundColor: color }}
        />
      ))}
    </View>
  );
}
