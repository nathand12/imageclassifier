import { HeaderStrip } from '../ui/HeaderStrip'
import { PageMessage } from '../ui/PageMessage'

// Any address that matches no route.
export function NotFound() {
  return (
    <>
      <HeaderStrip title="Not found" />
      <PageMessage
        title="We couldn't find that page."
        link={{ to: '/', label: 'Back to Browse' }}
      />
    </>
  )
}
