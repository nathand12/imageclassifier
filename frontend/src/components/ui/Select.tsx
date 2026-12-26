import styles from './Select.module.css'

export type Option = { value: string; label: string }
export type OptionGroup = { group: string; options: Option[] }

type Props = {
  label: string
  value: string
  options: (Option | OptionGroup)[]
  onChange: (value: string) => void
}

// A labeled drop-down. Options can be in groups.
export function Select({ label, value, options, onChange }: Props) {
  const show = ({ value: v, label: text }: Option) => (
    <option key={v} value={v}>
      {text}
    </option>
  )
  return (
    <label className={styles.field}>
      {label}
      <select
        className={`${styles.input} ${value ? styles.set : ''}`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) =>
          'group' in option ? (
            <optgroup key={option.group} label={option.group}>
              {option.options.map(show)}
            </optgroup>
          ) : (
            show(option)
          ),
        )}
      </select>
    </label>
  )
}
