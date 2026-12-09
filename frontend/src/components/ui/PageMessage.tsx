import styles from './PageMessage.module.css'
import { TextButton } from './TextButton'
import { TextLink } from './TextLink'

type Props = {
  title: string // "We couldn't find that bird."
  text?: string // an optional second line
  link?: { to: string; label: string } // e.g. back to Browse
  action?: { label: string; onClick: () => void } // e.g. "Try again"
}

// A centered message for not found, failed and empty states, with one way out.
export function PageMessage({ title, text, link, action }: Props) {
  return (
    <div className={styles.box} role="status">
      <p className={styles.title}>{title}</p>
      {text && <p className={styles.text}>{text}</p>}
      {link && <TextLink to={link.to}>{link.label}</TextLink>}
      {action && <TextButton onClick={action.onClick}>{action.label}</TextButton>}
    </div>
  )
}
