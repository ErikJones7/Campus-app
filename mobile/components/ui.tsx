import { useNavigation, usePreventRemove } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import { colors, radius, radiusLarge, space, tap, T, themed } from '@/constants/theme';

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
  clock: { ios: 'clock', android: 'schedule', web: 'schedule' },
  location: { ios: 'mappin.and.ellipse', android: 'place', web: 'place' },
  chevron: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  megaphone: { ios: 'megaphone', android: 'campaign', web: 'campaign' },
  question: { ios: 'questionmark.bubble', android: 'help_outline', web: 'help_outline' },
  note: { ios: 'doc.text', android: 'description', web: 'description' },
  pin: { ios: 'pin', android: 'push_pin', web: 'push_pin' },
  edit: { ios: 'pencil', android: 'edit', web: 'edit' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  repost: { ios: 'arrow.2.squarepath', android: 'repeat', web: 'repeat' },
  share: { ios: 'square.and.arrow.up', android: 'share', web: 'share' },
  addFriend: { ios: 'person.badge.plus', android: 'person_add', web: 'person_add' },
  friends: { ios: 'person.2', android: 'group', web: 'group' },
  friendsFill: { ios: 'person.2.fill', android: 'group', web: 'group' },
  homeFill: { ios: 'house.fill', android: 'home', web: 'home' },
  sportsFill: { ios: 'sportscourt.fill', android: 'sports_soccer', web: 'sports_soccer' },
  clubsFill: { ios: 'person.3.fill', android: 'groups', web: 'groups' },
  classesFill: { ios: 'book.fill', android: 'menu_book', web: 'menu_book' },
  gradFill: { ios: 'graduationcap.fill', android: 'school', web: 'school' },
  compose: { ios: 'square.and.pencil', android: 'edit_square', web: 'edit_square' },
  moon: { ios: 'moon', android: 'dark_mode', web: 'dark_mode' },
  personFill: { ios: 'person.crop.circle.fill', android: 'account_circle', web: 'account_circle' },
  camera: { ios: 'camera', android: 'photo_camera', web: 'photo_camera' },
  trash: { ios: 'trash', android: 'delete', web: 'delete' },
  flag: { ios: 'flag', android: 'flag', web: 'flag' },
  video: { ios: 'video', android: 'videocam', web: 'videocam' },
  file: { ios: 'doc', android: 'attach_file', web: 'attach_file' },
  play: { ios: 'play.fill', android: 'play_arrow', web: 'play_arrow' },
  chevronDown: { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' },
  send: { ios: 'paperplane.fill', android: 'send', web: 'send' },
  bell: { ios: 'bell', android: 'notifications', web: 'notifications' },
  bellOff: { ios: 'bell.slash', android: 'notifications_off', web: 'notifications_off' },
  message: { ios: 'bubble.left.and.bubble.right', android: 'forum', web: 'forum' },
  bag: { ios: 'bag', android: 'storefront', web: 'storefront' },
  ticket: { ios: 'ticket', android: 'confirmation_number', web: 'confirmation_number' },
  qr: { ios: 'qrcode.viewfinder', android: 'qr_code_scanner', web: 'qr_code_scanner' },
  copy: { ios: 'doc.on.doc', android: 'content_copy', web: 'content_copy' },
  leave: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout', web: 'logout' },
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
  kind?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'dangerGhost' | 'accent';
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const bg = kind === 'primary' ? colors.primary : kind === 'accent' ? colors.accent : kind === 'danger' ? colors.danger : kind === 'secondary' ? colors.card : 'transparent';
  const fg = kind === 'primary' || kind === 'danger' ? colors.primaryText : kind === 'accent' ? colors.accentText : kind === 'ghost' ? colors.primary : kind === 'dangerGhost' ? colors.danger : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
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
      <TextInput placeholderTextColor={colors.muted} accessibilityLabel={props.accessibilityLabel ?? label} accessibilityHint={props.accessibilityHint ?? hint} {...props} style={[styles.input, props.multiline && { minHeight: 96, textAlignVertical: 'top' }, props.editable === false && { backgroundColor: colors.surface, borderColor: colors.surface, color: colors.muted }, props.style]} />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

// The "write something" prompt at the top of a feed. Looks like an input so it reads as one.
export function ComposePrompt({ avatar, text, onPress, label }: { avatar: ReactNode; text: string; onPress: () => void; label: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space(3), marginHorizontal: space(4), marginVertical: space(3), minHeight: 48, paddingVertical: space(2), paddingHorizontal: space(3), borderRadius: 999, backgroundColor: pressed ? colors.primarySoft : colors.surface })}>
      {avatar}
      <Text style={{ color: colors.muted, fontSize: 16, flex: 1 }} numberOfLines={1}>{text}</Text>
      <Icon name={icons.edit} size={18} color={colors.primary} />
    </Pressable>
  );
}

// Floating post button, bottom right, like most social apps.
export function ComposeButton({ onPress, label = 'Write a post' }: { onPress: () => void; label?: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        position: 'absolute', right: space(4), bottom: space(5), width: 56, height: 56, borderRadius: 28,
        backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.94 : 1 }],
        shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4,
      })}>
      <Icon name={icons.plus} size={26} color={colors.accentText} />
    </Pressable>
  );
}

// inset adds the usual side margin, for screens whose lists run edge to edge.
export function ErrorText({ children, inset }: { children?: string | null; inset?: boolean }) {
  if (!children) return null;
  return <Text accessibilityLiveRegion="polite" style={[styles.error, inset && { marginHorizontal: space(4), marginTop: space(3) }]}>{children}</Text>;
}

// A calm confirmation: "Group chat is on." Problems use ErrorText instead.
export function NoticeText({ children }: { children?: string | null }) {
  if (!children) return null;
  return <Text accessibilityLiveRegion="polite" style={styles.notice}>{children}</Text>;
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={{ padding: space(10), alignItems: 'center' }}>
      <Text style={[T.section, { textAlign: 'center' }]}>{title}</Text>
      {body ? <Text style={[T.small, { marginTop: space(2), textAlign: 'center', maxWidth: 300 }]}>{body}</Text> : null}
      {action ? <Button title={action.label} onPress={action.onPress} style={{ marginTop: space(4), minHeight: 44 }} /> : null}
    </View>
  );
}

// Shown in place of a list or form that couldn't load, so it never looks empty or blank.
export function LoadFailed({ message, onRetry }: { message?: string | null; onRetry: () => void }) {
  return <Empty title="Couldn't load this" body={message ?? 'Check your internet and try again.'} action={{ label: 'Try again', onPress: onRetry }} />;
}

// A one-line version for the top of a list that still shows older content.
export function RetryBar({ message, onRetry }: { message?: string | null; onRetry: () => void }) {
  if (!message) return null;
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(2) }}>
      <Text style={{ flex: 1, color: colors.danger, fontSize: 14 }}>{message}</Text>
      <Button title="Try again" kind="secondary" onPress={onRetry} style={{ minHeight: 44, paddingHorizontal: space(4) }} />
    </View>
  );
}

// Asks before throwing away something unsaved, however the screen is closed (button, swipe or back).
// Render `dialog`, and leave through `leave()` once the work is saved.
export function useDiscardGuard(dirty: boolean, body = "What you've written will be lost.") {
  const navigation = useNavigation();
  const [asked, setAsked] = useState<{ go: () => void } | null>(null);
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  usePreventRemove(dirty && !leaving, ({ data }) => setAsked({ go: () => navigation.dispatch(data.action) }));
  useEffect(() => {
    if (!leaving) return;
    // Wait for the guard above to switch off before leaving.
    const t = setTimeout(leaving.go, 0);
    return () => clearTimeout(t);
  }, [leaving]);
  const dialog = (
    <Confirm
      visible={!!asked}
      title="Discard your changes?"
      body={body}
      confirmLabel="Discard"
      cancelLabel="Keep editing"
      destructive
      onCancel={() => setAsked(null)}
      onConfirm={() => {
        const next = asked;
        setAsked(null);
        if (next) setLeaving(next);
      }}
    />
  );
  return { dialog, leave: (go: () => void) => setLeaving({ go }) };
}

// The app's own switch, so both states are easy to see on every phone and in the browser.
export function Toggle({ value, onValueChange, label, disabled }: { value: boolean; onValueChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      aria-checked={value}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      hitSlop={8}
      style={{ width: 52, height: 32, borderRadius: 16, padding: 3, justifyContent: 'center', alignItems: value ? 'flex-end' : 'flex-start', backgroundColor: value ? colors.primary : colors.muted, opacity: disabled ? 0.5 : 1 }}>
      <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: value ? colors.primaryText : '#FFFFFF' }} />
    </Pressable>
  );
}

export function Badge({ text, color = colors.primary }: { text: string; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5) }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <Text style={{ color, fontSize: 13, fontWeight: '500' }}>{text.charAt(0).toUpperCase() + text.slice(1)}</Text>
    </View>
  );
}

export type SheetAction = { label: string; onPress: () => void; destructive?: boolean };

// A bottom sheet of actions; works the same on iPhone, Android and web.
export function ActionSheet({ visible, onClose, actions, title }: { visible: boolean; onClose: () => void; actions: SheetAction[]; title?: string }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button">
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
export function Confirm({ visible, title, body, confirmLabel, cancelLabel = 'Cancel', destructive, onConfirm, onCancel }: {
  visible: boolean; title: string; body?: string; confirmLabel: string; cancelLabel?: string; destructive?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={[styles.backdrop, { justifyContent: 'center', padding: space(6) }]}>
        <View accessibilityViewIsModal style={[styles.card, { padding: space(6), borderRadius: radiusLarge }]}>
          <Text accessibilityRole="header" style={T.section}>{title}</Text>
          {body ? <Text style={{ marginTop: space(2), color: colors.muted, lineHeight: 20 }}>{body}</Text> : null}
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: space(2), marginTop: space(5) }}>
            <Button title={cancelLabel} kind="secondary" onPress={onCancel} />
            <Button title={confirmLabel} kind={destructive ? 'danger' : 'primary'} onPress={onConfirm} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

// Text tabs with an apricot underline on the selected one.
export function Segmented<T extends string>({ options, value, onChange }: { options: { key: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', marginHorizontal: space(4), marginBottom: space(2), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.key)}
            style={{ flex: 1, minHeight: tap, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: on ? colors.text : colors.muted, fontWeight: on ? '600' : '500', fontSize: 15 }}>{o.label}</Text>
            <View style={{ position: 'absolute', bottom: -1, left: space(3), right: space(3), height: 3, borderRadius: 2, backgroundColor: on ? colors.accent : 'transparent' }} />
          </Pressable>
        );
      })}
    </View>
  );
}

export function SectionTitle({ children, action }: { children: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space(4), marginTop: space(4), marginBottom: space(2), minHeight: tap }}>
      <Text accessibilityRole="header" style={T.section}>{children}</Text>
      {action ? (
        <Pressable onPress={action.onPress} hitSlop={10} accessibilityRole="button">
          <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 15 }}>{action.label}</Text>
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
      hitSlop={onPress ? 4 : undefined}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5), paddingHorizontal: space(3), minHeight: onPress ? 36 : 30, borderRadius: 999, borderWidth: 1, borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.primary : colors.card }}>
      {icon ? <Icon name={icon} size={14} color={selected ? colors.primaryText : colors.primary} /> : null}
      <Text style={{ color: selected ? colors.primaryText : colors.text, fontWeight: '500', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export const styles = themed(() => ({
  screen: { flex: 1, backgroundColor: colors.bg },
  button: { minHeight: 48, paddingHorizontal: space(5), borderRadius: radius, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 16, fontWeight: '600' },
  label: { fontSize: 14, fontWeight: '500', color: colors.text, marginBottom: space(2) },
  hint: { fontSize: 13, color: colors.muted, marginTop: space(1.5), lineHeight: 18 },
  input: { minHeight: 48, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius, paddingHorizontal: space(4), paddingVertical: space(3), fontSize: 16, color: colors.text },
  card: { backgroundColor: colors.card, borderRadius: radius, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  row: { paddingHorizontal: space(4), paddingVertical: space(4), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  error: { color: colors.danger, marginBottom: space(3), fontSize: 14 },
  notice: { color: colors.success, marginTop: space(2), marginBottom: space(2), fontSize: 14 },
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: radiusLarge, borderTopRightRadius: radiusLarge, paddingBottom: space(8), paddingTop: space(2) },
  sheetTitle: { textAlign: 'center', color: colors.muted, paddingVertical: space(3), fontSize: 13 },
  sheetRow: { minHeight: 52, justifyContent: 'center', paddingHorizontal: space(6) },
  h1: { ...T.title },
  body: { ...T.body },
  muted: { fontSize: 14, lineHeight: 20, color: colors.muted },
}) satisfies Record<string, ViewStyle | TextStyle>);
