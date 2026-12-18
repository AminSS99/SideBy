import { forwardRef, useId, useMemo, useState, type KeyboardEvent } from "react";
import { X } from "@/components/icons";
import { Input } from "@/components/ui/input";
import { useI18n, type MessageKey } from "@/i18n";
import { findEntity, peersOf, searchCatalog, type CatalogEntity } from "@/lib/entities/catalog";
import { cn } from "@/lib/utils";
import { EntityMark } from "./EntityMark";

interface Option {
  name: string;
  hint: string;
}

interface EntityComboboxProps {
  id: string;
  label: string;
  ariaLabel: string;
  clearLabel: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  /** The other field, excluded from suggestions and used for "often compared with". */
  other?: string;
  /** Names used in earlier comparisons, offered while the field is empty. */
  recentNames?: string[];
  enterKeyHint?: "next" | "go";
}

/** A text field with catalog autocomplete (ARIA combobox, list autocomplete). */
export const EntityCombobox = forwardRef<HTMLInputElement, EntityComboboxProps>(function EntityCombobox(
  { id, label, ariaLabel, clearLabel, placeholder, value, onChange, other = "", recentNames = [], enterKeyHint },
  ref,
) {
  const { t } = useI18n();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const { options, heading } = useMemo((): { options: Option[]; heading: string } => {
    const kindLabel = (entity: CatalogEntity) => t(`exp.kind.${entity.kind}` as MessageKey);
    const toOption = (entity: CatalogEntity): Option => ({ name: entity.name, hint: kindLabel(entity) });
    const preferKind = findEntity(other)?.kind;

    if (value.trim()) {
      const matches = searchCatalog(value, { exclude: other, preferKind });
      // A single exact match adds nothing to what is already typed.
      const redundant = matches.length === 1 && matches[0].name.toLocaleLowerCase() === value.trim().toLocaleLowerCase();
      return { options: redundant ? [] : matches.map(toOption), heading: t("exp.suggestions") };
    }
    const peers = peersOf(other);
    if (peers.length > 0) {
      return { options: peers.map(toOption), heading: t("exp.often", { name: findEntity(other)!.name }) };
    }
    return {
      options: recentNames.slice(0, 5).map((name) => ({ name, hint: "" })),
      heading: t("exp.recentNames"),
    };
  }, [value, other, recentNames, t]);

  const expanded = open && options.length > 0;

  const choose = (option: Option) => {
    onChange(option.name);
    setOpen(false);
    setActive(-1);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!expanded) {
        setOpen(true);
        setActive(0);
        return;
      }
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => (current + step + options.length) % options.length);
    } else if (event.key === "Enter" && expanded && active >= 0 && !(event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      choose(options[active]);
    } else if (event.key === "Escape" && expanded) {
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  };

  return (
    <div className="relative w-full min-w-0">
      <label htmlFor={id} className="mb-2 block px-1 text-[9px] font-bold uppercase tracking-[0.18em] text-white/65">
        {label}
      </label>
      <div className="relative">
        {value.trim() && findEntity(value) && (
          <EntityMark name={value} other={other} settle={900} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 animate-in fade-in zoom-in-75 duration-200" />
        )}
        <Input
          ref={ref}
          id={id}
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
          type="text"
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => {
            setOpen(false);
            setActive(-1);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          autoCapitalize="words"
          spellCheck={false}
          enterKeyHint={enterKeyHint}
          className={cn(
            "h-14 rounded-xl border-white/[0.09] bg-black/50 pr-11 text-base font-medium text-white shadow-inner placeholder:text-white/45 focus-visible:border-orange-400/40 focus-visible:ring-orange-500/25",
            value.trim() && findEntity(value) ? "pl-12" : "pl-4",
          )}
        />
        {value.trim().length > 0 && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label={clearLabel}
            className="absolute right-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg text-white/60 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div
        className={cn(
          "absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-white/[0.12] bg-[#141210] shadow-[0_24px_60px_rgba(0,0,0,.6)]",
          expanded ? "animate-in fade-in slide-in-from-top-1 duration-150" : "hidden",
        )}
      >
        <p className="border-b border-white/[0.06] px-3 py-2 text-[9px] font-bold uppercase tracking-[0.18em] text-white/60" aria-hidden="true">
          {heading}
        </p>
        <ul id={listId} role="listbox" aria-label={heading} className="max-h-[min(17rem,38dvh)] overflow-y-auto overscroll-contain p-1">
          {options.map((option, index) => (
            <li
              key={option.name}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              // Keep focus in the input so blur does not close the list first.
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(option)}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left",
                index === active ? "bg-orange-400/10 text-white" : "text-white/80",
              )}
            >
              <EntityMark name={option.name} other={other} />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{option.name}</span>
              <span className="shrink-0 text-[10px] text-white/60">{option.hint}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
});
