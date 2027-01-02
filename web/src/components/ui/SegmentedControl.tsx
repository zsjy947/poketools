import type { ReactNode } from "react";

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  title?: string | undefined;
  disabled?: boolean | undefined;
}

export interface SegmentedControlProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  size?: "sm" | "md" | undefined;
  ariaLabel?: string | undefined;
  className?: string | undefined;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = "md",
  ariaLabel,
  className,
}: SegmentedControlProps<T>): JSX.Element {
  const groupClass = ["ui-seg", `ui-seg--${size}`, className ?? ""].filter(Boolean).join(" ");

  return (
    <div className={groupClass} role="radiogroup" aria-label={ariaLabel}>
      {options.map((opt) => {
        const selected = opt.value === value;
        const itemClass = ["ui-seg__item", selected ? "is-active" : ""].filter(Boolean).join(" ");
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={selected}
            title={opt.title}
            disabled={opt.disabled}
            className={itemClass}
            onClick={() => {
              if (!opt.disabled && opt.value !== value) onChange(opt.value);
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
