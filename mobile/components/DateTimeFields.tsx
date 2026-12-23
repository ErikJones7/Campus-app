import { useMemo, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/Text';
import { Button, Icon, icons, styles } from '@/components/ui';
import { colors, radius, radiusLarge, space, T, tap } from '@/constants/theme';
import { atTime, sameDay, toTimeText } from '@/lib/when';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);

// Date and time pickers that look and work the same on iPhone, Android and web.
function PickerField({ label, value, placeholder, icon, onPress }: { label: string; value: string | null; placeholder: string; icon: (typeof icons)[keyof typeof icons]; onPress: () => void }) {
  return (
    <View style={{ marginBottom: space(4) }}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${value ?? placeholder}`}
        accessibilityHint="Opens a picker"
        style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(2) }]}>
        <Text numberOfLines={1} style={{ flex: 1, color: value ? colors.text : colors.muted, fontSize: 16 }}>{value ?? placeholder}</Text>
        <Icon name={icon} size={18} color={colors.primary} />
      </Pressable>
    </View>
  );
}

function PickerSheet({ visible, title, onClose, children, footer }: { visible: boolean; title: string; onClose: () => void; children: ReactNode; footer: ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { justifyContent: 'center', alignItems: 'center', padding: space(4) }]}>
        <Pressable accessibilityLabel="Close" accessibilityRole="button" onPress={onClose} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        <View accessibilityViewIsModal style={{ width: '100%', maxWidth: 380, backgroundColor: colors.card, borderRadius: radiusLarge, padding: space(4) }}>
          <Text accessibilityRole="header" style={[T.section, { marginBottom: space(3) }]}>{title}</Text>
          {children}
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: space(2), marginTop: space(4) }}>{footer}</View>
        </View>
      </View>
    </Modal>
  );
}

export function DateField({ label = 'Date', value, onChange }: { label?: string; value: Date; onChange: (d: Date) => void }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => new Date(value.getFullYear(), value.getMonth(), 1));
  const cells = useMemo(() => {
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const blanks = Array.from({ length: month.getDay() }, () => null);
    return [...blanks, ...Array.from({ length: days }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))];
  }, [month]);
  const today = new Date();
  const move = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));

  function pick(day: Date) {
    // Keep the time that was already chosen.
    onChange(new Date(day.getFullYear(), day.getMonth(), day.getDate(), value.getHours(), value.getMinutes()));
    setOpen(false);
  }

  return (
    <>
      <PickerField
        label={label}
        value={value.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
        placeholder="Pick a date"
        icon={icons.calendar}
        onPress={() => {
          setMonth(new Date(value.getFullYear(), value.getMonth(), 1));
          setOpen(true);
        }}
      />
      <PickerSheet visible={open} title={label} onClose={() => setOpen(false)} footer={<><Button title="Today" kind="secondary" onPress={() => pick(today)} /><Button title="Close" kind="ghost" onPress={() => setOpen(false)} /></>}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => move(-1)} style={{ width: tap, height: tap, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '180deg' }] }}>
            <Icon name={icons.chevron} color={colors.primary} />
          </Pressable>
          <Text accessibilityLiveRegion="polite" style={T.strong}>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => move(1)} style={{ width: tap, height: tap, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icons.chevron} color={colors.primary} />
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row' }}>
          {WEEKDAYS.map((d) => <Text key={d} style={{ width: `${100 / 7}%`, textAlign: 'center', fontSize: 12, color: colors.muted, paddingVertical: space(1) }}>{d}</Text>)}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {cells.map((d, i) => {
            if (!d) return <View key={`b${i}`} style={{ width: `${100 / 7}%`, height: tap }} />;
            const on = sameDay(d, value);
            return (
              <Pressable
                key={d.toDateString()}
                onPress={() => pick(d)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
                style={{ width: `${100 / 7}%`, height: tap, alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.primary : 'transparent', borderWidth: sameDay(d, today) && !on ? 1.5 : 0, borderColor: colors.primary }}>
                  <Text style={{ fontSize: 16, fontWeight: on ? '700' : '400', color: on ? colors.primaryText : colors.text }}>{d.getDate()}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </PickerSheet>
    </>
  );
}

// `value` is null when an optional time (like an end time) isn't set.
export function TimeField({ label, value, onChange, optional, startAt }: { label: string; value: Date | null; onChange: (d: Date | null) => void; optional?: boolean; startAt: Date }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value ?? startAt);
  const h12 = ((draft.getHours() + 11) % 12) + 1;
  const pm = draft.getHours() >= 12;
  const set = (h: number, m: number, p: boolean) => setDraft(atTime(draft, (h % 12) + (p ? 12 : 0), m));
  const minutes = MINUTES.includes(draft.getMinutes()) ? MINUTES : [...MINUTES, draft.getMinutes()].sort((a, b) => a - b);

  const cell = (key: string, text: string, on: boolean, a11y: string, press: () => void) => (
    <Pressable key={key} onPress={press} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={a11y} style={{ minWidth: 48, height: tap, borderRadius: radius, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.primary : colors.surface }}>
      <Text style={{ fontSize: 16, fontWeight: '500', color: on ? colors.primaryText : colors.text }}>{text}</Text>
    </Pressable>
  );

  return (
    <>
      <PickerField
        label={label}
        value={value ? toTimeText(value) : null}
        placeholder={optional ? 'Optional' : 'Pick a time'}
        icon={icons.clock}
        onPress={() => {
          setDraft(value ?? startAt);
          setOpen(true);
        }}
      />
      <PickerSheet
        visible={open}
        title={`${label}: ${toTimeText(draft)}`}
        onClose={() => setOpen(false)}
        footer={
          <>
            {optional && value ? <Button title="Clear" kind="ghost" onPress={() => { onChange(null); setOpen(false); }} /> : null}
            <Button title="Cancel" kind="secondary" onPress={() => setOpen(false)} />
            <Button title="Set" onPress={() => { onChange(draft); setOpen(false); }} />
          </>
        }>
        <ScrollView style={{ maxHeight: 420 }}>
          <Text style={styles.label}>Hour</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1.5), marginBottom: space(3) }}>
            {HOURS.map((h) => cell(`h${h}`, String(h), h === h12, `${h} o'clock`, () => set(h, draft.getMinutes(), pm)))}
          </View>
          <Text style={styles.label}>Minutes</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1.5), marginBottom: space(3) }}>
            {minutes.map((m) => cell(`m${m}`, String(m).padStart(2, '0'), m === draft.getMinutes(), `${m} minutes`, () => set(h12, m, pm)))}
          </View>
          <View style={{ flexDirection: 'row', gap: space(1.5) }}>
            {cell('am', 'AM', !pm, 'AM', () => set(h12, draft.getMinutes(), false))}
            {cell('pm', 'PM', pm, 'PM', () => set(h12, draft.getMinutes(), true))}
          </View>
        </ScrollView>
      </PickerSheet>
    </>
  );
}
