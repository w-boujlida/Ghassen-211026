import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

export default function DouchageNokAlert({ alert, onAcknowledge }) {
  const dialog = useRef(null)
  const message = useRef(null)
  const acknowledge = useRef(null)

  useEffect(() => {
    const node = dialog.current
    node.showModal()
    message.current.focus()
    return () => node.close()
  }, [])

  return createPortal(
    <dialog ref={dialog} className="douchage-nok-alert" role="alertdialog" aria-modal="true"
      aria-labelledby="douchage-nok-title" aria-describedby="douchage-nok-message"
      onCancel={event => event.preventDefault()}
      onKeyDown={event => {
        if (event.key === 'Escape' || (event.key === 'Enter' && event.target !== acknowledge.current)) {
          event.preventDefault()
        }
      }}>
      <header><h2 id="douchage-nok-title">NOK — Pièce non conforme</h2></header>
      <div className="douchage-nok-content">
        <p ref={message} id="douchage-nok-message" tabIndex={-1}>{alert.message}</p>
        <dl>
          <dt>Référence GALIA attendue</dt><dd>{alert.pnGalia}</dd>
          <dt>Scan lu</dt><dd>{alert.scanBrut}</dd>
        </dl>
        <p><strong>Cette pièce n'est pas comptée.</strong> Vérifiez sa référence avant de continuer.</p>
        <p>Le douchage est bloqué jusqu'à confirmation de lecture. La confirmation ne rend pas la pièce conforme.</p>
      </div>
      <footer><button ref={acknowledge} type="button" onClick={onAcknowledge}>OK, j'ai lu</button></footer>
    </dialog>, document.body
  )
}
