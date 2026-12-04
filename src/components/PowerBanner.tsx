// "What powers this vehicle" from the VIN — one big banner + the ERG guide(s) for it (opened from the phone, offline).
// Alternative energy (electric, hybrid, hydrogen, CNG, propane) = yellow hazard banner. Not electric = plain banner.
// Unknown = never says "not EV". Always ends with "verify on scene". See src/lib/power-core.ts.
import React from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Btn } from './ui';
import { Icon } from './Icon';
import { Power, POWER_VERIFY } from '../lib/power-core';
import { C, F, R } from '../theme';

const GUIDE_LABEL: Record<string, string> = {
  '147': 'Li-ion battery', '171': 'NiMH battery', '115': 'Flammable gas', '128': 'Gasoline / diesel', '127': 'Ethanol / E85', '138': 'Lithium metal',
};

export function PowerBanner({ p }: { p: Power }) {
  const r = useRouter();
  const hazard = p.alt;
  const unknown = p.kind === 'UNKNOWN';
  const bg = hazard ? C.hazmat : C.surface;
  const fg = hazard ? C.hazmatText : C.text;
  return (
    <View style={{ gap: 10 }}>
      <View accessibilityRole="alert" accessibilityLabel={`${p.title}. ${p.line}`}
        style={{ backgroundColor: bg, borderRadius: R.card, borderWidth: hazard ? 0 : 2, borderColor: unknown ? C.line : C.text,
          borderStyle: unknown ? 'dashed' : 'solid', padding: 16, flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <Icon name={hazard ? (p.hv ? 'bolt' : 'fire') : unknown ? 'search' : 'check'} size={40} color={fg} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ color: fg, fontFamily: F.black, fontSize: 26, lineHeight: 30 }}>{p.title}</Text>
          <Text style={{ color: fg, fontSize: 17, fontWeight: '600' }}>{p.line}</Text>
        </View>
      </View>
      {p.guides.map((g, i) => (
        // Secondary-alternative buttons (black with a yellow icon): the page's primary stays "Is this the car?".
        <Btn key={g} tone="neutral" accent="yellow" icon="book" size={i ? 'sm' : 'md'}
          label={`ERG Guide ${g}${GUIDE_LABEL[g] ? ` — ${GUIDE_LABEL[g]}` : ''}`}
          onPress={() => r.push(g === '147' ? '/hazmat' : `/pdf?guide=${g}`)} />
      ))}
      <Text style={{ color: C.muted, fontSize: 15 }}>{POWER_VERIFY}</Text>
    </View>
  );
}
