// Two-column brand grid: logo on top, manufacturer name below. Alphabetical.
// Logos come from assets/brands/ (see the README there); brands without one show their name as a wordmark.
import React from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { BRAND_LOGOS } from '../data/brand-logos';
import { C, F, S } from '../theme';

export const brandSlug = (make: string) => make.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export type BrandItem = { make: string; models: number };

/** open + renderOpen: the tapped brand's models drop down right under its row (no jump to another list). */
export function BrandGrid({ brands, onPick, open, renderOpen }: {
  brands: BrandItem[]; onPick: (make: string) => void; open?: string; renderOpen?: (make: string) => React.ReactNode;
}) {
  const rows: BrandItem[][] = [];
  for (let i = 0; i < brands.length; i += 2) rows.push(brands.slice(i, i + 2));
  return (
    <View style={{ gap: S.sm }}>
      {rows.map((row) => (
      <View key={row[0].make} style={{ gap: S.sm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      {row.map((b) => {
        const logo = BRAND_LOGOS[brandSlug(b.make)];
        return (
          <Pressable key={b.make} onPress={() => onPick(b.make)} accessibilityRole="button" accessibilityState={{ expanded: open === b.make }} accessibilityLabel={`${b.make}, ${b.models} models`}
            style={({ pressed }) => ({
              width: '48.5%', aspectRatio: 1.1, backgroundColor: pressed ? C.surface2 : C.surface, borderColor: open === b.make ? C.hazmat : C.line, borderWidth: open === b.make ? 3 : 2, borderRadius: 14,
              alignItems: 'center', justifyContent: 'center', padding: S.md,
            })}>
            {/* Rounded white plate, wide enough for word-only logos (Lucid, Aston Martin, Tesla…) to read. */}
            {/* No logo on file yet: the name set as a clean wordmark on the same white plate, so every tile matches. */}
            <View style={{ width: '92%', maxWidth: 150, height: 84, borderRadius: 12, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', padding: 8 }}>
              {logo
                ? <Image source={logo} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
                : <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.65}
                    style={{ color: '#0B0B0B', fontFamily: F.display, fontSize: 24, textAlign: 'center', textTransform: 'uppercase', letterSpacing: 0.5 }}>{b.make}</Text>}
            </View>
            <Text style={{ color: C.text, fontFamily: F.display, fontSize: 18, marginTop: S.sm, textAlign: 'center' }} numberOfLines={2}>{b.make}</Text>
            <Text style={{ color: C.muted, fontSize: 15 }}>{b.models} model{b.models === 1 ? '' : 's'}</Text>
          </Pressable>
        );
      })}
      </View>
      {open && renderOpen && row.some((b) => b.make === open) && renderOpen(open)}
      </View>
      ))}
    </View>
  );
}
