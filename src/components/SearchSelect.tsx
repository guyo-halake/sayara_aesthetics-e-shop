import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { IconType } from 'react-icons'

/**
 * A text box with its own list underneath, so it works the same on phones and
 * computers (the browser's built-in suggestion list does not show on many phones).
 * With allowAny, people may also type a name that is not in the list.
 */
export function SearchSelect({
  label, value, options, onChange, icon: Icon, placeholder, allowAny = false,
  disabled = false, required = false, autoComplete, noMatch,
}: {
  label: string
  value: string
  options: string[]
  onChange: (value: string) => void
  icon: IconType
  placeholder?: string
  allowAny?: boolean
  disabled?: boolean
  required?: boolean
  autoComplete?: string
  noMatch?: string
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)

  const matches = useMemo(() => {
    const wanted = value.trim().toLowerCase()
    // A name already picked shows the whole list again, so it is easy to change.
    if (!wanted || options.some((option) => option.toLowerCase() === wanted)) return options
    const starts = options.filter((option) => option.toLowerCase().startsWith(wanted))
    const contains = options.filter((option) => !option.toLowerCase().startsWith(wanted) && option.toLowerCase().includes(wanted))
    return [...starts, ...contains]
  }, [options, value])

  const choose = (option: string) => {
    onChange(option)
    setOpen(false)
  }

  const show = (index: number) => {
    setActive(index)
    listRef.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }

  const handleKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) setOpen(true)
      const step = event.key === 'ArrowDown' ? 1 : -1
      show(Math.min(Math.max(active + step, 0), Math.max(matches.length - 1, 0)))
    } else if (event.key === 'Enter' && open && matches[active]) {
      event.preventDefault()
      choose(matches[active])
    } else if (event.key === 'Escape') {
      setOpen(false)
    }
  }

  const closeAndTidy = () => {
    setOpen(false)
    const wanted = value.trim().toLowerCase()
    if (!wanted) return
    // "nairobi" becomes "Nairobi City"; a single match is taken as the choice.
    const exact = options.find((option) => option.toLowerCase() === wanted)
    const only = matches.length === 1 ? matches[0] : undefined
    const pick = exact ?? (allowAny ? undefined : only)
    if (pick && pick !== value) onChange(pick)
  }

  const listId = `${id}-list`
  return (
    <div className={`search-select${open ? ' is-open' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <span className="checkout-input">
        <Icon aria-hidden="true" />
        <input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && matches[active] ? `${id}-${active}` : undefined}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          autoComplete={autoComplete}
          onChange={(event) => {
            onChange(event.target.value)
            setOpen(true)
            setActive(0)
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={closeAndTidy}
          onKeyDown={handleKey}
        />
        <span className="search-select-caret" aria-hidden="true">
          <svg viewBox="0 0 16 16">
            <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </span>
      {open && !disabled && (
        <ul className="search-select-list" id={listId} role="listbox" ref={listRef} aria-label={label}>
          {matches.map((option, index) => (
            <li
              id={`${id}-${index}`}
              role="option"
              aria-selected={option === value}
              className={index === active ? 'is-active' : undefined}
              key={option}
              // Keeps the box focused, so the list stays open until the tap or click lands.
              // Scrolling the list with a finger sends no mouse events, so it never picks.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option)}
              onMouseEnter={() => setActive(index)}
            >
              {option}
            </li>
          ))}
          {matches.length === 0 && (
            <li className="search-select-empty" role="presentation">
              {allowAny && value.trim() ? `“${value.trim()}”` : noMatch}
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
