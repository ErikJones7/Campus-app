import { SymbolView } from 'expo-symbols';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { colors, radius, space } from '@/constants/theme';

type IconName = { ios: string; android: string; web: string };

export const icons = {
  home: { ios: 'house', android: 'home', web: 'home' },
  bulb: { ios: 'lightbulb', android: 'lightbulb', web: 'lightbulb' },
  person: { ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' },
  shield: { ios: 'shield', android: 'shield', web: 'shield' },
  heart: { ios: 'heart', android: 'favorite_border', web: 'favorite_border' },
  heartFill: { ios: 'heart.fill', android: 'favorite', web: 'favorite' },
  comment: { ios: 'bubble.left', android: 'chat_bubble_outline', web: 'chat_bubble_outline' },
  more: { ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' },
  up: { ios: 'arrow.up.circle', android: 'arrow_circle_up', web: 'arrow_circle_up' },
  upFill: { ios: 'arrow.up.circle.fill', android: 'arrow_circle_up', web: 'arrow_circle_up' },
  plus: { ios: 'plus', android: 'add', web: 'add' },
  photo: { ios: 'photo', android: 'image', web: 'image' },
  gear: { ios: 'gearshape', android: 'settings', web: 'settings' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  eyeOff: { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' },
  sports: { ios: 'sportscourt', android: 'sports_soccer', web: 'sports_soccer' },
  clubs: { ios: 'person.3', android: 'groups', web: 'groups' },
  classes: { ios: 'book', android: 'menu_book', web: 'menu_book' },
  grad: { ios: 'graduationcap', android: 'school', web: 'school' },
  verified: { ios: 'checkmark.seal.fill', android: 'verified', web: 'verified' },
  trophy: { ios: 'trophy', android: 'emoji_events', web: 'emoji_events' },
  calendar: { ios: 'calendar', android: 'event', web: 'event' },
  location: { ios: 'mappin.and.ellipse', android: 'place', web: 'place' },
  chevron: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  megaphone: { ios: 'megaphone', android: 'campaign', web: 'campaign' },
  question: { ios: 'questionmark.bubble', android: 'help_outline', web: 'help_outline' },
  note: { ios: 'doc.text', android: 'description', web: 'description' },
  pin: { ios: 'pin', android: 'push_pin', web: 'push_pin' },
  edit: { ios: 'pencil', android: 'edit', web: 'edit' },
} satisfies Record<string, IconName>;

export type { IconName };

export function Icon({ name, size = 22, color = colors.text }: { name: IconName; size?: number; color?: string }) {
  return <SymbolView name={name as any} size={size} tintColor={color} />;
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  loading,
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const bg = kind === 'primary' ? colors.primary : kind === 'danger' ? colors.danger : kind === 'secondary' ? colors.card : 'transparent';
  const fg = kind === 'primary' || kind === 'danger' ? colors.primaryText : kind === 'ghost' ? colors.primary : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        kind === 'secondary' && { borderWidth: 1, borderColor: colors.border },
        style,
      ]}>
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label?: string; hint?: string }) {
  return (
    <View style={{ marginBottom: space(4) }}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput placeholderTextColor={colors.muted} {...props} style={[styles.input, props.multiline && { minHeight: 96, textAlignVertical: 'top' }, props.style]} />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function ErrorText({ children }: { children?: string | null }) {
  if (!children) return null;
  return <Text style={styles.error}>{children}</Text>;
}

export function Empty({ title, body }: { title: string; body?: string }) {
  return (
    <View style={{ padding: space(10), alignItems: 'center' }}>
      <Text style={{ fontSize: 17, fontWeight: '600', color: colors.text, textAlign: 'center' }}>{title}</Text>
      {body ? <Text style={{ marginTop: space(2), color: colors.muted, textAlign: 'center' }}>{body}</Text> : null}
    </View>
  );
}

export function Badge({ text, color = colors.primary }: { text: string; color?: string }) {
  return (
    <View style={[styles.badge, { borderColor: color }]}>
      <Text style={{ color, fontSize: 11, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

export type SheetAction = { label: string; onPress: () => void; destructive?: boolean };

// A bottom sheet of actions; works the same on iPhone, Android and web.
export function ActionSheet({ visible, onClose, actions, title }: { visible: boolean; onClose: () => void; actions: SheetAction[]; title?: string }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <View style={styles.sheet}>
          {title ? <Text style={styles.sheetTitle}>{title}</Text> : null}
          {actions.map((a) => (
            <Pressable
              key={a.label}
              accessibilityRole="button"
              style={({ pressed }) => [styles.sheetRow, pressed && { backgroundColor: colors.bg }]}
              onPress={() => {
                onClose();
                a.onPress();
              }}>
              <Text style={{ fontSize: 16, color: a.destructive ? colors.danger : colors.text }}>{a.label}</Text>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" style={styles.sheetRow} onPress={onClose}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: colors.muted }}>Cancel</Text>
          </Pressable>
        </View>
      </Pressable>
    </Modal>
  );
}

// Confirm dialog (React Native's Alert has no buttons on web).
export function Confirm({ visible, title, body, confirmLabel, destructive, onConfirm, onCancel }: {
  visible: boolean; title: string; body?: string; confirmLabel: string; destructive?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={[styles.backdrop, { justifyContent: 'center', padding: space(6) }]}>
        <View style={[styles.card, { padding: space(5) }]}>
          <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{title}</Text>
          {body ? <Text style={{ marginTop: space(2), color: colors.muted, lineHeight: 20 }}>{body}</Text> : null}
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: space(2), marginTop: space(5) }}>
            <Button title="Cancel" kind="secondary" onPress={onCancel} />
            <Button title={confirmLabel} kind={destructive ? 'danger' : 'primary'} onPress={onConfirm} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { key: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: colors.chip, borderRadius: 999, padding: 3, marginHorizontal: space(3), marginBottom: space(3) }}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.key)}
            style={{ flex: 1, paddingVertical: space(2), borderRadius: 999, alignItems: 'center', backgroundColor: on ? colors.primary : 'transparent' }}>
            <Text style={{ color: on ? colors.primaryText : colors.primary, fontWeight: '600', fontSize: 14 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SectionTitle({ children, action }: { children: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space(4), marginTop: space(2), marginBottom: space(2) }}>
      <Text style={{ fontSize: 13, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', color: colors.muted }}>{children}</Text>
      {action ? (
        <Pressable onPress={action.onPress} hitSlop={8} accessibilityRole="button">
          <Text style={{ color: colors.primary, fontWeight: '600' }}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Chip({ label, onPress, selected, icon }: { label: string; onPress?: () => void; selected?: boolean; icon?: IconName }) {
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={onPress ? { selected } : undefined}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5), paddingHorizontal: space(3), paddingVertical: space(1.5), borderRadius: 999, backgroundColor: selected ? colors.primary : colors.chip }}>
      {icon ? <Icon name={icon} size={14} color={selected ? colors.primaryText : colors.primary} /> : null}
      <Text style={{ color: selected ? colors.primaryText : colors.primary, fontWeight: '600', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  button: { minHeight: 46, paddingHorizontal: space(5), borderRadius: radius, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 16, fontWeight: '600' },
  label: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: space(1.5) },
  hint: { fontSize: 12, color: colors.muted, marginTop: space(1) },
  input: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius, paddingHorizontal: space(3.5), paddingVertical: space(3), fontSize: 16, color: colors.text },
  card: { backgroundColor: colors.card, borderRadius: radius, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  error: { color: colors.danger, marginBottom: space(3), fontSize: 14 },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: space(2), paddingVertical: 1, alignSelf: 'flex-start' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingBottom: space(8), paddingTop: space(2) },
  sheetTitle: { textAlign: 'center', color: colors.muted, paddingVertical: space(3), fontSize: 13 },
  sheetRow: { paddingVertical: space(4), paddingHorizontal: space(6) },
  h1: { fontSize: 26, fontWeight: '700', color: colors.text },
  body: { fontSize: 16, color: colors.text, lineHeight: 22 },
  muted: { fontSize: 13, color: colors.muted },
});
