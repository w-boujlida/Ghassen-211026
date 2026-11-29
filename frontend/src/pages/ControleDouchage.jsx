import { useEffect, useRef, useState } from 'react'
import { douchageApi } from '../api/douchage.api.js'
import { useAuth } from '../contexts/AuthContext.jsx'
import Pagination from '../components/Pagination.jsx'
import DouchageLotSetup from '../components/DouchageLotSetup.jsx'
import DouchageGuide, { DouchageSteps } from '../components/DouchageGuide.jsx'
import DouchageValidation from '../components/DouchageValidation.jsx'
import DouchageNokAlert from '../components/DouchageNokAlert.jsx'
import DouchageIncompleteAlert from '../components/DouchageIncompleteAlert.jsx'
import DouchageResumeLotAlert from '../components/DouchageResumeLotAlert.jsx'
import './ControleDouchage.css'

const emptyReference = { id: null, pnGalia: '', quantite: 22 }
const errorMessage = error => error.response?.data?.error || error.message || "L'opération a échoué."
const displayDate = value => value ? value.slice(0, 10).split('-').reverse().join('/') + (value.length > 10 ? ' ' + value.slice(11, 19) : '') : 'Absente / invalide'

export default function ControleDouchage() {
  const { user, can } = useAuth()
  const canWrite = can('douchage', 'write')
  const [tab, setTab] = useState('scan')
  const [references, setReferences] = useState([])
  const [lot, setLot] = useState(null)
  const [showLotSetup, setShowLotSetup] = useState(true)
  const [showGuide, setShowGuide] = useState(false)
  const [validation, setValidation] = useState(null)
  const [scan, setScan] = useState('')
  const [autoScan, setAutoScan] = useState(true)
  const [result, setResult] = useState(null)
  const [nokAlert, setNokAlert] = useState(null)
  const [incompleteAlert, setIncompleteAlert] = useState(null)
  const [resumeLotAlert, setResumeLotAlert] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [audioWarning, setAudioWarning] = useState('')
  const [busy, setBusy] = useState(false)
  const [referenceForm, setReferenceForm] = useState(emptyReference)
  const [files, setFiles] = useState([])
  const [filename, setFilename] = useState('')
  const [file, setFile] = useState(null)
  const [report, setReport] = useState(null)
  const [filters, setFilters] = useState({ referenceId: '', date: '', resultat: '' })
  const [activeFilters, setActiveFilters] = useState({ referenceId: '', date: '', resultat: '' })
  const [history, setHistory] = useState({ scans: [], total: 0, page: 1, totalPages: 1 })
  const [lotHistory, setLotHistory] = useState({ lots: [], total: 0, page: 1, totalPages: 1 })
  const [historyView, setHistoryView] = useState('coiffe')
  const [lotIdFilter, setLotIdFilter] = useState('')
  const piece = useRef(null)
  const audio = useRef(null)
  const inFlight = useRef(false)
  const autoAttempt = useRef(null)
  const activeReferences = references.filter(ref => ref.active)

  async function loadReferences() {
    const rows = await douchageApi.references(true)
    setReferences(rows)
    return rows
  }

  useEffect(() => {
    let alive = true
    douchageApi.references(true).then(rows => { if (alive) setReferences(rows) })
      .catch(error => { if (alive) setError(errorMessage(error)) })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (tab !== 'history') return
    let alive = true
    if (historyView === 'lot') {
      douchageApi.lotHistory({ ...activeFilters, page: 1 }).then(data => { if (alive) setLotHistory(data) })
        .catch(error => { if (alive) setError(errorMessage(error)) })
    } else {
      douchageApi.history({ ...activeFilters, lotId: lotIdFilter || undefined, page: 1 })
        .then(data => { if (alive) setHistory(data) })
        .catch(error => { if (alive) setError(errorMessage(error)) })
    }
    return () => { alive = false }
  }, [tab, activeFilters, historyView, lotIdFilter])

  useEffect(() => {
    if (tab !== 'admin') return
    let alive = true
    douchageApi.files().then(rows => { if (alive) setFiles(rows) })
      .catch(error => { if (alive) setError(errorMessage(error)) })
    return () => { alive = false }
  }, [tab])

  useEffect(() => {
    if (tab === 'scan' && !showLotSetup && !showGuide && !validation && !nokAlert && !incompleteAlert && !resumeLotAlert
      && lot && lot.avancement < lot.quantite && !busy) piece.current?.focus()
  }, [tab, showLotSetup, showGuide, validation, nokAlert, incompleteAlert, resumeLotAlert, lot, busy, autoScan])

  useEffect(() => {
    if (!autoScan || !canWrite || tab !== 'scan' || showLotSetup || showGuide || validation || nokAlert || incompleteAlert || resumeLotAlert || busy
      || !lot || lot.avancement >= lot.quantite || !scan.trim() || autoAttempt.current === scan) return
    const timer = window.setTimeout(() => scanPiece(), 300)
    return () => window.clearTimeout(timer)
  }, [scan, autoScan, canWrite, tab, showLotSetup, showGuide, validation, nokAlert, incompleteAlert, resumeLotAlert, lot, busy])

  useEffect(() => () => {
    if (audio.current) audio.current.close().catch(error => console.error('[douchage] Fermeture du son impossible', error))
  }, [])

  async function enableAudio() {
    try {
      if (!audio.current) audio.current = new AudioContext()
      if (audio.current.state === 'suspended') await audio.current.resume()
      setAudioWarning('')
    } catch (error) {
      setAudioWarning('Bip indisponible : ' + error.message)
    }
  }

  function beep() {
    if (!audio.current || audio.current.state !== 'running') {
      setAudioWarning('Bip indisponible. Vérifiez le son du navigateur ; le résultat visuel reste actif.')
      return
    }
    const oscillator = audio.current.createOscillator()
    const gain = audio.current.createGain()
    oscillator.frequency.value = 850
    gain.gain.value = 0.2
    oscillator.connect(gain)
    gain.connect(audio.current.destination)
    oscillator.start()
    oscillator.stop(audio.current.currentTime + 0.3)
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect() }
  }

  async function action(operation) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try { await operation() }
    catch (error) { setError(errorMessage(error)) }
    finally { inFlight.current = false; setBusy(false) }
  }

  function resetDouchageView({ clearLot = true, openPreparation = false } = {}) {
    setTab('scan')
    setAutoScan(true)
    setScan('')
    setResult(null)
    setError('')
    setValidation(null)
    setNokAlert(null)
    setIncompleteAlert(null)
    setResumeLotAlert(null)
    setShowGuide(false)
    setShowLotSetup(openPreparation)
    if (clearLot) setLot(null)
  }

  async function startLot(type) {
    await action(async () => {
      await enableAudio()
      const prepared = await douchageApi.startLot(type)
      await loadReferences()
      setLot(prepared)
      setScan('')
      setValidation(null)
      setResult(null)
      setTab('scan')
      setAutoScan(true)
      setShowLotSetup(false)
    })
  }

  async function markLotIncomplete() {
    if (!lot) return
    await action(async () => {
      await douchageApi.markLotIncomplete(lot.id)
      resetDouchageView()
      setNotice(`Lot #${lot.id} mis en incomplet. Vous pourrez le reprendre depuis sa référence P ou son contenant S/M.`)
    })
  }

  async function continueResumeLot() {
    if (!resumeLotAlert) return
    await action(async () => {
      const resumed = await douchageApi.resumeLot(resumeLotAlert.id)
      setLot(resumed)
      setResumeLotAlert(null)
      setScan('')
      setResult(null)
      setTab('scan')
      setAutoScan(true)
      setNotice(`Lot incomplet #${resumeLotAlert.id} repris : ${resumed.avancement} / ${resumed.quantite}.`)
    })
  }

  async function scanPiece(event) {
    event?.preventDefault()
    if (!canWrite || tab !== 'scan' || !lot || showLotSetup || showGuide || validation || nokAlert || incompleteAlert || resumeLotAlert
      || busy || inFlight.current || lot.avancement >= lot.quantite || !scan.trim()) return
    autoAttempt.current = scan
    await action(async () => {
      let response
      try {
        response = await douchageApi.scan(lot.id, scan)
      } catch (error) {
        beep()
        throw new Error(errorMessage(error) + ' Le scan est conservé dans le champ.')
      }
      setResult(response)
      setLot(previous => ({ ...previous, avancement: response.avancement }))
      if (response.doublon || response.resultat === 'NOK') beep()
      if (response.resumeLotId) {
        setResumeLotAlert({
          id: response.resumeLotId,
          pnGalia: response.resumeLotPnGalia || lot.pnGalia,
          quantity: response.resumeLotQuantity,
          quantite: response.resumeLotQuantity,
          avancement: response.resumeLotAvancement,
          numeroContenant: response.resumeLotNumeroContenant,
        })
      } else if (response.doublon) {
        setNokAlert({ kind: 'duplicate', message: response.message, pnGalia: lot.pnGalia, scanBrut: scan })
      } else if (response.resultat === 'NOK') {
        setNokAlert({ message: response.message, pnGalia: lot.pnGalia, scanBrut: scan })
      }
      setScan('')
      if (response.avancement === response.quantite) setValidation(await douchageApi.validation(lot.id))
    })
  }

  async function saveReference(event) {
    event.preventDefault()
    await action(async () => {
      await douchageApi.saveReference(referenceForm.id, { pnGalia: referenceForm.pnGalia, quantite: Number(referenceForm.quantite) })
      await loadReferences()
      setReferenceForm(emptyReference)
      setNotice('Référence enregistrée.')
    })
  }

  async function deleteReference(ref) {
    if (!window.confirm(`Supprimer ${ref.pnGalia} de la sélection ? Son historique sera conservé.`)) return
    await action(async () => {
      await douchageApi.deleteReference(ref.id)
      if (lot?.referenceId === ref.id) { setLot(null); setResult(null); setScan('') }
      await loadReferences()
      setNotice('Référence supprimée de la sélection ; historique conservé.')
    })
  }

  async function importExcel(event) {
    event.preventDefault()
    await action(async () => {
      setReport(await douchageApi.importExcel(file, filename))
      await loadReferences()
    })
  }

  async function exportExcel() {
    await action(async () => {
      const blob = historyView === 'lot'
        ? await douchageApi.exportLotExcel(activeFilters)
        : await douchageApi.exportExcel({ ...activeFilters, lotId: lotIdFilter || undefined })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'historique-douchage.xlsx'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    })
  }

  async function showValidation(lotId) {
    await action(async () => { setValidation(await douchageApi.validation(lotId)) })
  }

  return (
    <div className="douchage-module">
      <div className="header">
        <div className="header-left"><h2>Controle de douchage</h2><span className="header-subtitle">Production Audi S35 · Base Oracle partagée</span></div>
        <button type="button" className="btn btn-outline" onClick={() => setShowGuide(true)}>Guide illustré</button>
      </div>
      <div className="content">
        <nav className="douchage-tabs" aria-label="Contrôle de douchage">
          {[['scan', 'Douchage'], ['history', 'Historique'], ['admin', 'Références / Import']].map(([key, label]) => (
            <button key={key} className={`btn ${tab === key ? 'btn-primary' : 'btn-outline'}`}
              disabled={busy} aria-pressed={tab === key} onClick={() => { setTab(key); setError(''); setNotice('') }}>{label}</button>
          ))}
        </nav>
        {error && <div className="douchage-error" role="alert">{error}</div>}
        {notice && <div className="douchage-notice" role="status">{notice}</div>}
        {!canWrite && <p className="douchage-notice">Accès en lecture seule. Le douchage et la modification des références sont désactivés.</p>}
        {tab === 'scan' && (
          <>
          <DouchageSteps activeStep={showLotSetup || !lot ? 1 : lot.avancement < lot.quantite ? 2 : 3} autoScan={autoScan} />
          <div className="douchage-grid">
            <section className="card douchage-panel">
              <p className="douchage-next-action" role="status">{!lot
                ? '→ Préparez la GALIA du carton dans la popup'
                : lot.avancement < lot.quantite ? '→ Scannez maintenant les pièces une par une'
                : '→ Lot terminé : préparez le lot suivant'}</p>
              <h3>{lot ? 'Lot préparé' : 'Avant de doucher'}</h3>
              <p>Opérateur connecté : <strong>{user?.fullName || user?.matricule}</strong> ({user?.matricule})</p>
              {lot ? <p><strong>{lot.projet} / {lot.ligne || 'Sans ligne'} / {lot.version || 'Sans version'}</strong><br />{lot.pnGalia}</p>
                : <p>Scannez P... pour détecter le projet, la ligne et la version, puis Q... et le numéro du contenant S/M (S...). Une reprise conserve sa quantité.</p>}
              {lot && <p>Contenant S/M : <strong>{lot.numeroContenant || 'Ancien lot sans S/M'}</strong></p>}
              <p>Quantité attendue : <strong>{lot?.quantite ?? '-'}</strong></p>
              <button className="btn btn-primary" disabled={busy || !canWrite} onClick={() => { setError(''); setShowLotSetup(true) }}>
                {lot && lot.avancement >= lot.quantite ? 'Préparer le lot suivant' : lot ? 'Changer / reprendre le lot' : 'Préparer le lot'}
              </button>
              {lot && lot.avancement === lot.quantite && <button className="btn btn-outline" disabled={busy}
                onClick={() => showValidation(lot.id)}>Étiquette de validation A5</button>}
              {lot && lot.avancement < lot.quantite && <button type="button" className="btn btn-danger"
                disabled={busy || !canWrite} onClick={() => setIncompleteAlert(lot)}>Mettre ce lot incomplet</button>}
              {!activeReferences.length && <p>Un PN reconnu dans Projets peut créer sa référence automatiquement. L'import Excel reste disponible.</p>}
            </section>
            <section className="card douchage-panel">
              <h3>{lot ? `Lot #${lot.id} — ${lot.pnGalia}` : 'Scanner les pièces'}</h3>
              <div className="douchage-counter" aria-live="polite">{lot?.avancement ?? 0} / {lot?.quantite ?? '-'}</div>
              <progress max={lot?.quantite || 1} value={lot?.avancement || 0} aria-label="Avancement du lot" />
              <form onSubmit={scanPiece}>
                <label className="douchage-auto-scan">
                  <input type="checkbox" checked={autoScan} disabled={busy || !canWrite}
                    onChange={event => setAutoScan(event.target.checked)} />
                  Validation automatique (douchette)
                </label>
                <label htmlFor="douchage-piece">{autoScan ? 'Scanner une pièce — sans Entrée' : 'Scanner une pièce puis Entrée'}</label>
                <input id="douchage-piece" ref={piece} className="form-input" value={scan} required maxLength={512}
                  disabled={!canWrite || showLotSetup || Boolean(nokAlert) || Boolean(incompleteAlert) || Boolean(resumeLotAlert) || !lot || lot.avancement >= lot.quantite} readOnly={busy}
                  autoComplete="off" spellCheck={false} onChange={event => {
                    autoAttempt.current = null
                    setScan(event.target.value)
                  }} />
                <button className="btn btn-primary" disabled={busy || !canWrite || showLotSetup || Boolean(nokAlert) || !lot || lot.avancement >= lot.quantite}>Valider</button>
              </form>
              <p>{autoScan
                ? 'Lecture validée après 300 ms sans saisie. Attendez le résultat avant la pièce suivante. Pour taper au clavier, désactivez la validation automatique.'
                : 'Mode manuel : saisissez le code, puis appuyez sur Entrée ou cliquez sur Valider.'}</p>
              {result && <div role="status" aria-live="assertive"
                className={`douchage-result ${result.doublon ? 'duplicate' : result.resultat.toLowerCase()}`}>
                <strong>{result.doublon ? 'DOUBLON' : result.resultat}</strong> — {result.message}
              </div>}
              {audioWarning && <p className="douchage-notice">{audioWarning}</p>}
              <p>Seules les pièces OK uniques font avancer le lot. Un NOK ou un doublon n'est pas compté.</p>
            </section>
          </div>
          </>
        )}
        {tab === 'history' && (
          <section className="card douchage-panel">
            <div className="douchage-history-view" role="group" aria-label="Mode d'affichage de l'historique">
              <button type="button" className={`btn ${historyView === 'lot' ? 'btn-primary' : 'btn-outline'}`}
                aria-pressed={historyView === 'lot'} onClick={() => setHistoryView('lot')}>Par lot P / Q / S/M</button>
              <button type="button" className={`btn ${historyView === 'coiffe' ? 'btn-primary' : 'btn-outline'}`}
                aria-pressed={historyView === 'coiffe'} onClick={() => setHistoryView('coiffe')}>Par coiffe / pièce</button>
            </div>
            <form className="douchage-filters" onSubmit={event => { event.preventDefault(); setActiveFilters({ ...filters }) }}>
              <label>Référence<select className="form-select" value={filters.referenceId}
                onChange={event => setFilters(previous => ({ ...previous, referenceId: event.target.value }))}>
                <option value="">Toutes les références</option>
                {references.map(ref => <option key={ref.id} value={ref.id}>{ref.pnGalia}{ref.active ? '' : ' (archivée)'}</option>)}
              </select></label>
              <label>{historyView === 'lot' ? 'Date de préparation du lot (Africa/Tunis)' : 'Date du scan (Africa/Tunis)'}<input type="date" className="form-input" value={filters.date}
                onChange={event => setFilters(previous => ({ ...previous, date: event.target.value }))} /></label>
              <label>Résultat<select className="form-select" value={filters.resultat}
                onChange={event => setFilters(previous => ({ ...previous, resultat: event.target.value }))}>
                <option value="">Tous</option><option>OK</option><option>NOK</option>
              </select></label>
              <button className="btn btn-primary" disabled={busy}>Filtrer</button>
              <button type="button" className="btn btn-outline" disabled={busy} onClick={exportExcel}>Exporter Excel (filtres actifs)</button>
            </form>
            {historyView === 'lot' ? (
              <>
                <p>{lotHistory.total} lot(s)</p>
                <div className="table-wrapper"><table className="data-table">
                  <thead><tr><th>Lot</th><th>PN GALIA</th><th>Quantité Q</th><th>Coiffes OK</th><th>Coiffes NOK</th><th>Avancement</th><th>Contenant S/M</th><th>Projet / Ligne / Version</th><th>Opérateur</th><th>Date préparation</th><th>État</th><th>Coiffes</th></tr></thead>
                  <tbody>{lotHistory.lots.map(row => <tr key={row.id}>
                    <td>Lot #{row.id}</td><td>{row.pnGalia}</td><td><strong>{row.quantite}</strong></td>
                    <td><span className="douchage-badge ok">{row.okCount}</span></td>
                    <td><span className="douchage-badge nok">{row.nokCount}</span></td>
                    <td><strong>{row.avancement} / {row.quantite}</strong></td>
                    <td>{row.numeroContenant || 'Ancien lot sans S/M'}</td>
                    <td>{row.projet || '-'} / {row.ligne || '-'} / {row.version || '-'}</td>
                    <td>{row.operateur}</td><td>{displayDate(row.createdAt)}</td>
                    <td><span className={`douchage-badge ${row.complete ? 'ok' : 'nok'}`}>{row.complete ? 'COMPLET' : 'INCOMPLET'}</span></td>
                    <td><button type="button" className="btn btn-outline" disabled={busy}
                      onClick={() => { setLotIdFilter(String(row.id)); setHistoryView('coiffe') }}>Voir les coiffes</button></td>
                  </tr>)}
                  {!lotHistory.lots.length && <tr><td colSpan={12}>Aucun lot pour ces filtres.</td></tr>}</tbody>
                </table></div>
                <Pagination page={lotHistory.page} totalPages={lotHistory.totalPages} total={lotHistory.total} limit={50}
                  onPage={page => action(async () => setLotHistory(await douchageApi.lotHistory({ ...activeFilters, page })))} />
              </>
            ) : (
              <>
                {lotIdFilter && <div className="douchage-lot-filter">
                  <strong>Filtre lot #{lotIdFilter}</strong>
                  <button type="button" className="btn btn-outline" onClick={() => setLotIdFilter('')}>Voir toutes les coiffes</button>
                </div>}
                <p>{history.total} scan(s){lotIdFilter ? ` dans le lot #${lotIdFilter}` : ''}</p>
                <div className="table-wrapper"><table className="data-table">
                  <thead><tr><th>ID / Lot</th><th>Contenant S/M</th><th>PN GALIA</th><th>Scan brut</th><th>Champ de travail</th><th>Résultat</th><th>Date scan</th><th>Date pièce</th><th>Opérateur</th><th>Validation</th></tr></thead>
                  <tbody>{history.scans.map(row => <tr key={row.id}>
                    <td>{row.id} / {row.lotId}</td><td>{row.numeroContenant || 'Ancien lot sans S/M'}</td><td>{row.pnGalia}</td><td>{row.scanBrut}</td><td>{row.champTravail}</td>
                    <td><span className={`douchage-badge ${row.resultat.toLowerCase()}`}>{row.resultat}</span></td>
                    <td>{displayDate(row.dateScan)}</td><td>{displayDate(row.datePiece)}</td><td>{row.operateur}</td>
                    <td>{row.operateur === user?.matricule && <button className="btn btn-outline" disabled={busy}
                      onClick={() => showValidation(row.lotId)}>Étiquette lot #{row.lotId}</button>}</td>
                  </tr>)}
                  {!history.scans.length && <tr><td colSpan={10}>Aucune coiffe pour ces filtres.</td></tr>}</tbody>
                </table></div>
                <Pagination page={history.page} totalPages={history.totalPages} total={history.total} limit={50}
                  onPage={page => action(async () => setHistory(await douchageApi.history({ ...activeFilters, lotId: lotIdFilter || undefined, page })))} />
              </>
            )}
          </section>
        )}
        {tab === 'admin' && (
          <>
            {canWrite && <div className="douchage-grid">
              <section className="card douchage-panel">
                <h3>Importer les références Excel</h3>
                <form onSubmit={importExcel}>
                  <label htmlFor="douchage-filename">Fichier déposé dans le dossier import</label>
                  <select id="douchage-filename" className="form-select" value={filename} disabled={busy} onChange={event => setFilename(event.target.value)}>
                    <option value="">Choisir un fichier</option>{files.map(name => <option key={name}>{name}</option>)}
                  </select>
                  <label htmlFor="douchage-file">Ou téléverser le classeur (.xlsx, 20 Mo maximum)</label>
                  <input id="douchage-file" type="file" accept=".xlsx" disabled={busy} onChange={event => setFile(event.target.files[0] || null)} />
                  <button className="btn btn-primary" disabled={busy || (!file && !filename)}>Importer l'Excel</button>
                </form>
                {report && <div className="douchage-notice">
                  <p>{report.ajoutees} ajoutées, {report.doublons} doublons, {report.ignorees} feuilles ignorées.</p>
                  {!report.ajoutees && <p>Aucune nouvelle référence importée. Vérifiez B2 et B3.</p>}
                  <ul>{report.avertissements.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
                </div>}
              </section>
              <section className="card douchage-panel">
                <h3>{referenceForm.id ? 'Modifier une référence' : 'Ajouter une référence'}</h3>
                <form onSubmit={saveReference}>
                  <label htmlFor="douchage-pn">PN GALIA</label>
                  <input id="douchage-pn" className="form-input" required pattern="[Pp][A-Za-z0-9]{12,127}" maxLength={128} disabled={busy}
                    placeholder="P112584523R02" value={referenceForm.pnGalia} onChange={event => setReferenceForm(previous => ({ ...previous, pnGalia: event.target.value }))} />
                  <label htmlFor="douchage-quantity">Quantité indicative de la référence</label>
                  <input id="douchage-quantity" className="form-input" type="number" required min="1" max="2147483647" disabled={busy}
                    value={referenceForm.quantite} onChange={event => setReferenceForm(previous => ({ ...previous, quantite: event.target.value }))} />
                  <button className="btn btn-primary" disabled={busy}>Enregistrer</button>
                  {referenceForm.id && <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setReferenceForm(emptyReference)}>Annuler</button>}
                </form>
              </section>
            </div>}
            <section className="card douchage-panel">
              <div className="table-wrapper"><table className="data-table">
                <thead><tr><th>PN GALIA</th><th>Champ de travail</th><th>Quantité indicative</th>{canWrite && <th>Actions</th>}</tr></thead>
                <tbody>{activeReferences.map(ref => <tr key={ref.id}>
                  <td>{ref.pnGalia}</td><td>{ref.champTravail}</td><td>{ref.quantite}</td>
                  {canWrite && <td className="douchage-actions">
                    <button className="btn btn-outline" disabled={busy} onClick={() => setReferenceForm({ id: ref.id, pnGalia: ref.pnGalia, quantite: ref.quantite })}>Modifier</button>
                    <button className="btn btn-danger" disabled={busy} onClick={() => deleteReference(ref)}>Supprimer</button>
                  </td>}
                </tr>)}</tbody>
              </table></div>
              <p>La suppression archive une référence utilisée et conserve son historique. Chaque nouveau carton demande Q et S/M ; cette quantité indicative ne modifie pas les lots.</p>
            </section>
          </>
        )}
      </div>
      {canWrite && tab === 'scan' && showLotSetup && (
        <DouchageLotSetup current={lot} references={activeReferences} submitting={busy} error={error}
          onClose={() => resetDouchageView({ clearLot: false })} onConfirm={startLot} onHelp={() => setShowGuide(true)} />
      )}
      {showGuide && <DouchageGuide onClose={() => setShowGuide(false)} />}
      {validation && <DouchageValidation validation={validation} onClose={() => resetDouchageView()}
        onNext={tab === 'scan' && canWrite ? () => resetDouchageView({ openPreparation: true }) : undefined} />}
      {nokAlert && <DouchageNokAlert alert={nokAlert} onAcknowledge={() => {
        setNokAlert(null)
        setScan('')
        autoAttempt.current = null
      }} />}
      {incompleteAlert && <DouchageIncompleteAlert lot={incompleteAlert} busy={busy}
        onConfirm={markLotIncomplete} onCancel={() => resetDouchageView({ clearLot: false })} />}
      {resumeLotAlert && <DouchageResumeLotAlert lot={resumeLotAlert} busy={busy}
        onContinue={continueResumeLot} onCancel={() => resetDouchageView({ clearLot: false })} />}
    </div>
  )
}
