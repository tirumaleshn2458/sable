import React, { createContext, PropsWithChildren, useContext } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  LayoutAnimation,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing, type } from '../theme';
import { SableIcon, SableIconName } from './SableIcon';

const BottomSafeAreaContext = createContext(true);

export function ScreenSafeAreaProvider({
  includeBottom,
  children,
}: PropsWithChildren<{ includeBottom: boolean }>) {
  return (
    <BottomSafeAreaContext.Provider value={includeBottom}>
      {children}
    </BottomSafeAreaContext.Provider>
  );
}

export function Screen({
  children,
  warm = false,
  scroll = true,
  floatingFooter,
}: PropsWithChildren<{
  warm?: boolean;
  scroll?: boolean;
  floatingFooter?: React.ReactNode;
}>) {
  const includeBottom = useContext(BottomSafeAreaContext);
  const content = (
    <View style={[styles.content, !!floatingFooter && styles.contentWithFooter]}>
      {children}
    </View>
  );
  return (
    <SafeAreaView
      edges={
        includeBottom
          ? ['top', 'right', 'bottom', 'left']
          : ['top', 'right', 'left']
      }
      style={[styles.screen, warm && styles.warm]}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {scroll ? (
          <ScrollView
            automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
            contentContainerStyle={styles.scroll}
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            keyboardShouldPersistTaps="handled"
          >
            {content}
          </ScrollView>
        ) : (
          content
        )}
        {floatingFooter ? (
          <View style={styles.floatingFooter}>{floatingFooter}</View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export function ScreenHeader({
  title,
  onBack,
  backLabel = 'Back',
  action,
}: {
  title?: string;
  onBack?: () => void;
  backLabel?: string;
  action?: React.ReactNode;
}) {
  // A back arrow owns the left slot, so the label centres against it. Without
  // one there is nothing to balance, and the label reads from the left edge.
  const centered = !!onBack;
  const label = title ? (
    <Text accessibilityRole="header" numberOfLines={1} style={styles.headerTitle}>
      {title}
    </Text>
  ) : null;
  return (
    <View style={styles.header}>
      {centered && label ? (
        <View pointerEvents="none" style={styles.headerTitleWrap}>
          {label}
        </View>
      ) : null}
      <View style={[styles.headerSlot, !centered && styles.headerSlotGrow]}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={backLabel}
            hitSlop={10}
            onPress={() => {
              Keyboard.dismiss();
              onBack();
            }}
            style={({pressed}) => [styles.headerBack, pressed && styles.pressed]}
          >
            <SableIcon name="back" size={22} color={colors.bone} />
          </Pressable>
        ) : null}
        {!centered ? label : null}
      </View>
      <View style={[styles.headerSlot, styles.headerSlotEnd]}>{action}</View>
    </View>
  );
}
export function HeaderAction({
  label,
  onPress,
  accessibilityLabel,
  icon,
}: {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
  icon?: SableIconName;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={10}
      onPress={() => {
        Keyboard.dismiss();
        onPress();
      }}
      style={({pressed}) => [styles.headerActionButton, pressed && styles.pressed]}
    >
      <View style={styles.headerActionContent}>
        {icon ? <SableIcon name={icon} size={16} color={colors.mute} /> : null}
        <Text style={styles.headerActionText}>{label}</Text>
      </View>
    </Pressable>
  );
}
export function EmojiText({emoji, text}: {emoji?: string; text: string}) {
  return (
    <View style={styles.emojiTextRow}>
      {emoji ? (
        <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.emoji}>
          {emoji}
        </Text>
      ) : null}
      <Text style={styles.emojiText}>{text}</Text>
    </View>
  );
}
export function Title({
  children,
  emoji,
  compact = false,
}: PropsWithChildren<{emoji?: string; compact?: boolean}>) {
  const text = typeof children === 'string' ? children : undefined;
  return (
    <View
      accessibilityRole="header"
      accessibilityLabel={text}
      style={[styles.titleRow, compact && styles.titleRowCompact]}
    >
      {emoji ? (
        <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.titleEmoji}>
          {emoji}
        </Text>
      ) : null}
      <Text style={styles.title}>{children}</Text>
    </View>
  );
}
export function Label({ children, emoji }: PropsWithChildren<{emoji?: string}>) {
  const text = typeof children === 'string' ? children : undefined;
  return (
    <View accessibilityLabel={text} style={styles.labelRow}>
      {emoji ? (
        <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.labelEmoji}>
          {emoji}
        </Text>
      ) : null}
      <Text style={styles.label}>{children}</Text>
    </View>
  );
}
export function Body({
  children,
  muted = false,
}: PropsWithChildren<{ muted?: boolean }>) {
  return <Text style={[styles.body, muted && styles.muted]}>{children}</Text>;
}
export function Button({
  children,
  onPress,
  disabled = false,
  secondary = false,
  label,
  icon,
  loading = false,
}: PropsWithChildren<{
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
  label?: string;
  icon?: SableIconName;
  loading?: boolean;
}>) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || loading}
      onPress={() => {
        Keyboard.dismiss();
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.secondary,
        (disabled || loading) && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.buttonContent}>
        {loading ? (
          <ActivityIndicator color={secondary ? colors.bone : colors.ink} />
        ) : icon ? (
          <SableIcon
            name={icon}
            size={19}
            color={secondary ? colors.bone : colors.ink}
          />
        ) : null}
        <Text style={[styles.buttonText, secondary && styles.secondaryText]}>
          {children}
        </Text>
      </View>
    </Pressable>
  );
}
export const Input = React.forwardRef<TextInput, TextInputProps>(function InputField(
  props,
  ref,
) {
  return (
    <TextInput
      ref={ref}
      placeholderTextColor={colors.faint}
      selectionColor={colors.bone}
      {...props}
      style={[styles.input, props.multiline && styles.multiline, props.style]}
    />
  );
});
export function Choice({
  selected,
  label,
  onPress,
  icon,
}: {
  selected: boolean;
  label: string;
  onPress: () => void;
  icon?: SableIconName;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={() => {
        Keyboard.dismiss();
        onPress();
      }}
      style={[styles.choice, selected && styles.selected]}
    >
      <View style={styles.choiceContent}>
        {icon ? (
          <SableIcon
            name={icon}
            size={20}
            color={selected ? colors.ink : colors.mute}
          />
        ) : null}
        <Text style={[styles.body, selected && styles.selectedText]}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}
export function PillChoice({
  selected,
  label,
  onPress,
  multiple = true,
  emoji,
}: {
  selected: boolean;
  label: string;
  onPress: () => void;
  multiple?: boolean;
  emoji?: string;
}) {
  return (
    <Pressable
      accessibilityRole={multiple ? 'checkbox' : 'radio'}
      accessibilityLabel={`${label}${selected ? ', selected' : ''}`}
      accessibilityState={{checked: selected}}
      hitSlop={2}
      onPress={() => {
        Keyboard.dismiss();
        onPress();
      }}
      style={({pressed}) => [
        styles.pill,
        selected && styles.pillSelected,
        pressed && styles.pillPressed,
      ]}
    >
      <View style={styles.pillContent}>
        {emoji ? (
          <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.pillEmoji}>
            {emoji}
          </Text>
        ) : null}
        <Text style={[styles.pillText, selected && styles.pillTextSelected]}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

export function DisclosureCard({
  label,
  emoji,
  expanded,
  onToggle,
  children,
  collapsedHeight = 126,
  compact = false,
}: PropsWithChildren<{
  label: string;
  emoji?: string;
  expanded: boolean;
  onToggle: () => void;
  collapsedHeight?: number;
  compact?: boolean;
}>) {
  const collapsedStyle = !expanded ? {maxHeight: collapsedHeight} : undefined;
  const chevronStyle = {
    transform: [{rotate: expanded ? '-90deg' : '90deg'}],
  } as const;
  const toggle = () => {
    Keyboard.dismiss();
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    onToggle();
  };
  return (
    <View style={[styles.disclosureCard, compact && styles.disclosureCardCompact]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{expanded}}
        onPress={toggle}
        style={styles.disclosureHeader}
      >
        <View style={styles.disclosureTitleRow}>
          {emoji ? (
            <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.labelEmoji}>
              {emoji}
            </Text>
          ) : null}
          <Text style={styles.disclosureLabel}>{label}</Text>
        </View>
        <View style={chevronStyle}>
          <SableIcon name="chevron" color={colors.mute} size={18} />
        </View>
      </Pressable>
      <View
        style={[
          styles.disclosureContent,
          !expanded && styles.disclosureCollapsed,
          collapsedStyle,
        ]}
      >
        {children}
        {!expanded ? (
          <View pointerEvents="none" style={styles.disclosureFade}>
            <View style={styles.fadeLight} />
            <View style={styles.fadeDark} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
export function Checkbox({
  value,
  onPress,
  label,
}: {
  value: boolean;
  onPress: () => void;
  label: string;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      hitSlop={10}
      onPress={() => {
        Keyboard.dismiss();
        onPress();
      }}
      style={styles.checkTouch}
    >
      <View style={[styles.check, value && styles.checkFilled]} />
    </Pressable>
  );
}
export const ui = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  gap: { gap: spacing.sm },
  section: { marginTop: spacing.xl },
  spacer: { height: spacing.lg },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: spacing.lg },
});
const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.ink },
  warm: { backgroundColor: colors.warm },
  scroll: { flexGrow: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
  },
  header: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  headerTitleWrap: {
    position: 'absolute',
    left: 48,
    right: 48,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {...type.header, color: colors.bone},
  headerSlot: {
    minWidth: 44,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  headerSlotGrow: {flex: 1, paddingRight: spacing.sm},
  headerSlotEnd: {justifyContent: 'flex-end'},
  headerBack: {width: 44, height: 44, alignItems: 'flex-start', justifyContent: 'center'},
  headerActionButton: {minHeight: 44, justifyContent: 'center'},
  headerActionContent: {flexDirection: 'row', alignItems: 'center', gap: 7},
  headerActionText: {fontSize: 14, lineHeight: 20, color: colors.mute},
  contentWithFooter: {paddingBottom: 124},
  floatingFooter: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: spacing.md,
    paddingTop: 4,
    backgroundColor: colors.ink,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 8,
    shadowOffset: {width: 0, height: -2},
    elevation: 3,
  },
  titleRow: {flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: spacing.xl},
  titleRowCompact: {marginBottom: spacing.md},
  title: { ...type.title, color: colors.bone, flexShrink: 1 },
  titleEmoji: {fontSize: 28, lineHeight: 36},
  labelRow: {flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 10},
  label: { ...type.label, color: colors.faint },
  labelEmoji: {fontSize: 14},
  emojiTextRow: {flexDirection: 'row', alignItems: 'center', gap: 8},
  emoji: {fontSize: 17},
  emojiText: {...type.body, color: colors.bone, flexShrink: 1},
  body: { ...type.body, color: colors.bone },
  muted: { color: colors.mute },
  button: {
    minHeight: 58,
    borderWidth: 1,
    borderColor: colors.bone,
    backgroundColor: colors.bone,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    paddingHorizontal: 20,
    borderRadius: 3,
    marginTop: 12,
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  buttonText: { fontSize: 16, color: colors.ink },
  secondary: { backgroundColor: 'transparent', borderColor: colors.lineStrong },
  secondaryText: { color: colors.bone },
  disabled: {
    backgroundColor: colors.line,
    borderColor: colors.line,
    opacity: 0.7,
  },
  pressed: { opacity: 0.75 },
  input: {
    color: colors.bone,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: 3,
    padding: 14,
    fontSize: 16,
    minHeight: 52,
  },
  multiline: { minHeight: 112, textAlignVertical: 'top' },
  choice: {
    minHeight: 56,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: 3,
    paddingHorizontal: 18,
    justifyContent: 'center',
    marginBottom: 10,
  },
  choiceContent: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  selected: { backgroundColor: colors.bone, borderColor: colors.bone },
  selectedText: { color: colors.ink },
  pill: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillSelected: {backgroundColor: colors.bone, borderColor: colors.bone},
  pillPressed: {opacity: 0.7, transform: [{scale: 0.98}]},
  pillText: {fontSize: 14, lineHeight: 20, color: colors.mute},
  pillTextSelected: {color: colors.ink, fontWeight: '600'},
  pillContent: {flexDirection: 'row', alignItems: 'center', gap: 6},
  pillEmoji: {fontSize: 16},
  disclosureCard: {
    overflow: 'hidden',
  },
  disclosureCardCompact: {marginTop: 0},
  disclosureHeader: {
    minHeight: 56,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  disclosureLabel: {...type.label, color: colors.bone},
  disclosureTitleRow: {flexDirection: 'row', alignItems: 'center', gap: 7},
  disclosureContent: {position: 'relative', paddingHorizontal: 16, paddingBottom: 16},
  disclosureCollapsed: {overflow: 'hidden'},
  disclosureFade: {position: 'absolute', left: 0, right: 0, bottom: 0, height: 58},
  fadeLight: {flex: 1, backgroundColor: 'rgba(13, 18, 22, 0.72)'},
  fadeDark: {flex: 1, backgroundColor: colors.ink},
  checkTouch: {
    width: 44,
    height: 44,
    alignItems: 'flex-start',
    justifyContent: 'flex-start',
    paddingTop: 2,
  },
  check: {
    width: 22,
    height: 22,
    borderWidth: 1,
    borderColor: colors.lineStrong,
  },
  checkFilled: { backgroundColor: colors.bone, borderColor: colors.bone },
});
