import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  applyMinimumPreset,
  matchingMinimumPreset,
  setFilterChoice,
  type SelectableFilter,
} from '@vaaluation/trade-client';
import {
  borders,
  fonts,
  radii,
  surfaces,
  text as palette,
  useTheme,
} from '@vaaluation/ui';

interface Props {
  filters: SelectableFilter[];
  onChange: (filters: SelectableFilter[]) => void;
  disabled?: boolean;
}

function MinimumInput({
  filter,
  disabled,
  onChange,
  onValidity,
}: {
  filter: SelectableFilter;
  disabled: boolean;
  onChange: (value: number) => void;
  onValidity: (valid: boolean) => void;
}) {
  const value = filter.selected ? filter.min : (filter.min ?? filter.value);
  const [raw, setRaw] = useState(value === null ? '' : String(value));
  const [valid, setValid] = useState(true);
  const rawRef = useRef(raw);
  const inputRef = useRef<TextInput>(null);
  useEffect(() => {
    if (rawRef.current.trim() !== '' && Number(rawRef.current) === value) return;
    const next = value === null ? '' : String(value);
    rawRef.current = next;
    setRaw(next);
    setValid(true);
    onValidity(true);
  }, [value, onValidity]);
  return (
    <TextInput
      ref={inputRef}
      style={[styles.input, !valid && styles.invalid]}
      accessibilityLabel={`${filter.label} ${filter.exact ? 'exact count' : filter.key.endsWith('_max') ? 'search maximum' : 'search minimum'}`}
      value={raw}
      editable={!disabled}
      selectTextOnFocus
      onChangeText={(next) => {
        rawRef.current = next;
        setRaw(next);
        const number = Number(next);
        const ok =
          next.trim() !== '' &&
          Number.isFinite(number) &&
          (filter.key !== 'base:tablet_uses' ||
            (Number.isSafeInteger(number) && number >= 0)) &&
          (filter.key !== 'jewel:seed' || (Number.isSafeInteger(number) && number > 0)) &&
          (filter.label !== 'Waystone tier' ||
            (Number.isInteger(number) && number >= 1 && number <= 16));
        setValid(ok);
        onValidity(ok);
        if (ok) onChange(number);
      }}
      onSubmitEditing={() => inputRef.current?.blur()}
      onKeyPress={(event) => {
        if (event.nativeEvent.key === 'Escape' && filter.value !== null)
          onChange(filter.value);
      }}
      placeholder="any"
      placeholderTextColor={palette.faint}
    />
  );
}

function ChoiceRow({
  filter,
  disabled,
  onSelect,
}: {
  filter: SelectableFilter;
  disabled: boolean;
  onSelect: (value: string) => void;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const choices = filter.choices!;
  const compact = choices.length === 3;
  const current = choices.find((option) => option.id === filter.choice);
  return (
    <View>
      <View style={styles.row}>
        <Text numberOfLines={1} style={styles.label}>
          {filter.label}
        </Text>
        {compact ? (
          choices.map((option) => {
            const active = option.id === filter.choice;
            return (
              <Pressable
                key={option.id}
                accessibilityRole="radio"
                accessibilityLabel={filter.label + ' ' + option.label}
                accessibilityState={{ checked: active }}
                disabled={disabled}
                onPress={() => onSelect(option.id)}
                style={[styles.choice, active && { backgroundColor: theme.accent }]}
              >
                <Text style={[styles.buttonText, active && { color: theme.actionText }]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={filter.label}
            disabled={disabled}
            accessibilityState={{ expanded: open }}
            onPress={() => setOpen(!open)}
            style={styles.choice}
          >
            <Text style={styles.buttonText}>{current?.label ?? 'Any'} ▾</Text>
          </Pressable>
        )}
      </View>
      {!compact && open ? (
        <View style={styles.options}>
          {choices.map((option) => (
            <Pressable
              key={option.id}
              disabled={disabled}
              accessibilityRole="radio"
              accessibilityLabel={filter.label + ' ' + option.label}
              accessibilityState={{ checked: option.id === filter.choice }}
              style={styles.button}
              onPress={() => {
                onSelect(option.id);
                setOpen(false);
              }}
            >
              <Text style={styles.buttonText}>{option.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function PriceModifiers({
  filters,
  onChange,
  disabled = false,
  onValidityChange,
  onExpandedChange,
}: Props & {
  onValidityChange: (valid: boolean) => void;
  onExpandedChange?: (expanded: boolean) => void;
}) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);
  const [valid, setValid] = useState(true);
  const warning = filters.find((row) => row.matchWarning)?.matchWarning;
  function edit(row: SelectableFilter, selected: boolean, min = row.min ?? row.value) {
    onChange(
      filters.map((current) => {
        if (
          row.key === 'jewel:seed' &&
          selected &&
          row.combinedKeys?.includes(current.key)
        )
          return { ...current, selected: true };
        if (
          current.key === 'jewel:seed' &&
          !selected &&
          current.combinedKeys?.includes(row.key)
        )
          return { ...current, selected: false };
        if (current.key === row.key)
          return {
            ...current,
            selected,
            // Editing the value of a ticked row is not a new choice.
            picked: (selected && (current.picked || !current.selected)) || undefined,
            min,
            max: current.exact ? min : current.max,
          };
        if (
          selected &&
          row.key !== 'jewel:seed' &&
          current.key !== 'jewel:seed' &&
          (row.combinedKeys?.includes(current.key) ||
            current.combinedKeys?.includes(row.key))
        )
          return { ...current, selected: false };
        return current;
      }),
    );
  }
  const properties = filters.filter((row) => row.key.startsWith('base:'));
  const showingProperties = expanded && properties.length > 0;
  useLayoutEffect(() => {
    if (!showingProperties || !onExpandedChange) return;
    onExpandedChange(true);
    return () => onExpandedChange(false);
  }, [showingProperties, onExpandedChange]);
  const modifiers = filters.filter((row) => !row.key.startsWith('base:'));
  const invalid = useRef(new Set<string>());
  const signature = filters.map((filter) => filter.key).join('|');
  useEffect(() => {
    invalid.current.clear();
    setValid(true);
    onValidityChange(true);
  }, [signature, onValidityChange]);
  const callbacks = useMemo(
    () =>
      new Map(
        signature
          .split('|')
          .filter(Boolean)
          .map((key) => [
            key,
            (valid: boolean) => {
              if (valid) invalid.current.delete(key);
              else invalid.current.add(key);
              setValid(invalid.current.size === 0);
              onValidityChange(invalid.current.size === 0);
            },
          ]),
      ),
    [signature, onValidityChange],
  );
  return (
    <View>
      {warning ? (
        <Text accessibilityRole="alert" style={{ color: theme.accentText }}>
          {warning}
        </Text>
      ) : null}
      <View style={styles.options}>
        {properties.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit item filters"
            accessibilityState={{ expanded }}
            disabled={disabled}
            style={[styles.button, expanded && { borderColor: theme.accent }]}
            onPress={() => {
              if (!invalid.current.size) setExpanded(!expanded);
            }}
          >
            <Text style={styles.buttonText}>
              ⚙ Item filters · {properties.filter((row) => row.selected).length}{' '}
              {expanded ? '▴' : '▾'}
            </Text>
          </Pressable>
        ) : null}
        <PriceFilterActions
          filters={filters}
          onChange={onChange}
          disabled={disabled || !valid}
        />
      </View>
      {(expanded ? [...properties, ...modifiers] : modifiers).map((filter) =>
        filter.choices ? (
          <ChoiceRow
            key={filter.key}
            filter={filter}
            disabled={disabled}
            onSelect={(value) => onChange(setFilterChoice(filters, filter.key, value))}
          />
        ) : (
          <View style={styles.row} key={filter.key}>
            <Pressable
              style={styles.hit}
              disabled={disabled}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: filter.selected }}
              accessibilityLabel={filter.label}
              accessibilityHint={filter.tooltip}
              onPress={() => edit(filter, !filter.selected)}
            >
              <View
                style={[
                  styles.checkbox,
                  filter.selected && {
                    backgroundColor: theme.accent,
                    borderColor: theme.accent,
                  },
                ]}
              />
              {filter.key === 'combined:elemental-resistance' ? (
                <View style={{ flex: 1 }}>
                  <Text style={[styles.total, !filter.selected && styles.dim]}>
                    {filter.label}
                  </Text>
                  <Text style={styles.breakdown}>{filter.tooltip}</Text>
                </View>
              ) : (
                <Text
                  numberOfLines={1}
                  style={[styles.label, !filter.selected && styles.dim]}
                >
                  {filter.kind === 'property' && filter.value !== null
                    ? `${filter.label}: ${filter.value}`
                    : filter.label}
                </Text>
              )}
            </Pressable>
            {filter.value !== null ? (
              <MinimumInput
                filter={filter}
                disabled={disabled}
                onValidity={callbacks.get(filter.key)!}
                onChange={(min) => edit(filter, true, min)}
              />
            ) : null}
            {filter.tooltip && filter.key !== 'combined:elemental-resistance' ? (
              <Text
                style={styles.info}
                accessibilityLabel={filter.tooltip}
                {...{ tooltip: filter.tooltip }}
              >
                ⓘ
              </Text>
            ) : null}
          </View>
        ),
      )}
    </View>
  );
}

/**
 * Sets every minimum at once, right above the column of minimums it changes.
 * The choices open in its own place, so the panel around them never resizes.
 */
export function PriceFilterActions({ filters, onChange, disabled = false }: Props) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const preset = matchingMinimumPreset(filters);
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);
  if (!filters.length) return null;
  const name = (percent: number) => (percent === 0 ? 'Exact' : `−${percent}%`);
  return (
    <View style={styles.actions}>
      {open ? (
        [0, 5, 10, 20].map((percent) => (
          <Pressable
            key={percent}
            accessibilityRole="button"
            accessibilityLabel={`Apply ${name(percent)} minimum preset`}
            accessibilityState={{ selected: preset === percent }}
            style={[styles.button, preset === percent && { borderColor: theme.accent }]}
            onPress={() => {
              onChange(applyMinimumPreset(filters, percent));
              setOpen(false);
            }}
          >
            <Text style={styles.buttonText}>{name(percent)}</Text>
          </Pressable>
        ))
      ) : (
        <Pressable
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Search minimum preset"
          accessibilityState={{ expanded: open }}
          style={styles.button}
          onPress={() => setOpen(true)}
        >
          <Text style={styles.buttonText}>
            Min: {preset === null ? 'Custom' : name(preset)} ▾
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginBottom: 2,
    backgroundColor: surfaces.chip,
    borderWidth: 1,
    borderColor: surfaces.chipBorder,
    borderRadius: radii.input,
  },
  hit: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 21 },
  checkbox: {
    width: 12,
    height: 12,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: borders.checkbox,
  },
  label: { flex: 1, fontFamily: fonts.sans, fontSize: 12, color: palette.primary },
  total: { fontFamily: fonts.sans, fontSize: 12, color: palette.primary },
  breakdown: { fontFamily: fonts.sans, fontSize: 11, color: palette.secondary },
  dim: { color: palette.muted },
  input: {
    width: 64,
    color: palette.primary,
    backgroundColor: surfaces.sunkenStrong,
    borderWidth: 1,
    borderColor: borders.input,
    borderRadius: radii.input,
    fontFamily: fonts.mono,
    fontSize: 11,
    paddingHorizontal: 6,
    paddingVertical: 2,
    textAlign: 'right',
  },
  invalid: { borderColor: '#d19a66' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginBottom: 6 },
  choice: {
    paddingVertical: 3,
    paddingHorizontal: 9,
    borderRadius: radii.field,
    backgroundColor: surfaces.sunkenStrong,
  },
  info: { color: palette.secondary, fontSize: 12 },
  actions: { flexDirection: 'row', gap: 4, marginLeft: 'auto' },
  button: {
    borderWidth: 1,
    borderColor: borders.standard,
    borderRadius: radii.field,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: surfaces.chip,
  },
  buttonText: { fontFamily: fonts.sans, fontSize: 11, color: palette.primary },
});
