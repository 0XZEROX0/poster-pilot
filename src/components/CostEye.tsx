import { setCostShown, useCostShown } from '../data/costs'
import { t } from '../i18n'
import { Icon } from './ui'

// Its own small file so the apps that show it do not pull the whole Prices page into the first download.
/** The eye that shows or hides what products cost, on the Prices page and in the Builder. Hidden each time the app opens. */
export function CostEye({ compact }: { compact?: boolean }) {
  const on = useCostShown()
  const label = on ? t('Hide cost') : t('Show cost')
  return (
    <button className={`cost-eye${on ? ' on' : ''}`} aria-pressed={on} title={label} aria-label={label} onClick={() => setCostShown(!on)}>
      <Icon name={on ? 'eye' : 'eyeOff'} size={18} />{!compact && <span>{t('Cost')}</span>}
    </button>
  )
}
