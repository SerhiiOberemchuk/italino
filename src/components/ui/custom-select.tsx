"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useIsSSR } from "@react-aria/ssr";
import { Header } from "@heroui/react/header";
import { Label } from "@heroui/react/label";
import { ListBox } from "@heroui/react/list-box";
import { Select } from "@heroui/react/select";
import styles from "./custom-select.module.css";

export type SelectOption<Value extends string = string> = {
  id?: string;
  value: Value;
  label: string;
  /** Вкладеність категорії з CRM. */
  depth?: number;
};

type MenuItem<Value extends string> = SelectOption<Value> & { id: string };
type MenuGroup<Value extends string> = { id: string; title?: string; items: MenuItem<Value>[] };

type CustomSelectProps<Value extends string> = {
  label: string;
  name: string;
  value: Value;
  options: SelectOption<Value>[];
  onValueChange: (value: Value) => void;
};

/** Секції HeroUI зберігають дерево CRM та окремий вибір батьківської категорії. */
function groupOptions<Value extends string>(items: MenuItem<Value>[]): MenuGroup<Value>[] {
  const groups: MenuGroup<Value>[] = [];
  let current: MenuGroup<Value> | undefined;
  for (const item of items) {
    if (!current || !item.depth) {
      current = { id: `section-${item.id}`, title: item.depth === 0 ? item.label : undefined, items: [] };
      groups.push(current);
    }
    current.items.push(item);
  }
  return groups;
}

export function CustomSelect<Value extends string>({ label, name, value, options, onValueChange }: CustomSelectProps<Value>) {
  const initial = useIsSSR();
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => () => setOpen(false), []);
  if (initial) {
    // У статичній розмітці достатньо закритого поля. Повна колекція HeroUI
    // створюється один раз у браузері, коли доступна взаємодія.
    const selected = options.find((option) => option.value === value) ?? options[0];
    return (
      <div className={styles.field}>
        <span className={styles.label}>{label}</span>
        <input type="hidden" name={name} value={value} />
        <button type="button" className={styles.trigger} aria-label={label} aria-haspopup="listbox" aria-expanded="false"
          onClick={() => setOpen(true)}>
          <span className={styles.value}>{selected?.label}</span>
          <span className={styles.chevron} aria-hidden="true">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m5 8 5 5 5-5" /></svg>
          </span>
        </button>
      </div>
    );
  }
  return <InteractiveSelect label={label} name={name} value={value} options={options} onValueChange={onValueChange}
    open={open} setOpen={setOpen} />;
}

function InteractiveSelect<Value extends string>({ label, name, value, options, onValueChange, open, setOpen }:
  CustomSelectProps<Value> & { open: boolean; setOpen: (open: boolean) => void }) {
  const listBoxRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  // ID пункту відокремлений від URL: різні CRM-категорії можуть мати однаковий slug.
  const items = options.map((option, index) => ({ ...option, id: option.id ?? `${name}-${index}` }));
  const groups = groupOptions(items);
  const selected = items.find((option) => option.value === value) ?? items[0];

  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: PointerEvent) {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        setOpen(false);
        return;
      }
      if (!triggerRef.current?.contains(target) && !popoverRef.current?.contains(target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    return () => document.removeEventListener("pointerdown", dismissOutside, true);
  }, [open, setOpen]);

  useLayoutEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      const listBox = listBoxRef.current;
      const option = listBox?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (listBox && option) {
        listBox.scrollTop += option.getBoundingClientRect().top - listBox.getBoundingClientRect().top
          - (listBox.clientHeight - option.offsetHeight) / 2;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  function renderItem(option: MenuItem<Value>, isGroupParent = false) {
    return (
      <ListBox.Item
        key={option.id}
        id={option.id}
        textValue={option.label}
        className={styles.option}
        style={{ paddingInlineStart: 11 + Math.max(0, Math.min(4, option.depth ?? 0) - 1) * 14 }}
      >
        <Label className={styles.optionLabel}>{isGroupParent ? "Усі товари категорії" : option.label}</Label>
        <ListBox.ItemIndicator className={styles.check} />
      </ListBox.Item>
    );
  }

  return (
    <Select
      className={styles.field}
      aria-label={label}
      variant="secondary"
      fullWidth
      value={selected?.id ?? null}
      onChange={(id) => {
        const option = items.find((item) => item.id === id);
        if (option) onValueChange(option.value);
      }}
      isOpen={open}
      onOpenChange={setOpen}
      isDisabled={!items.length}
    >
      <Label className={styles.label}>{label}</Label>
      <input type="hidden" name={name} value={value} />
      <Select.Trigger
        ref={triggerRef}
        className={styles.trigger}
      >
        <Select.Value className={styles.value}>{selected?.label}</Select.Value>
        <Select.Indicator className={styles.chevron} />
      </Select.Trigger>
      <Select.Popover
        ref={popoverRef}
        className={styles.menu}
        isNonModal
        placement="bottom start"
        offset={6}
        containerPadding={12}
        maxHeight={360}
        scrollRef={listBoxRef}
        shouldFlip
      >
        <ListBox ref={listBoxRef} className={styles.listBox} aria-label={label}>
          {groups.map((group) => group.title && group.items.length > 1 ? (
            <ListBox.Section key={group.id} className={styles.section}>
              <Header className={styles.sectionHeader}>{group.title}</Header>
              {group.items.map((option, index) => renderItem(option, index === 0))}
            </ListBox.Section>
          ) : group.items.map((option) => renderItem(option)))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
