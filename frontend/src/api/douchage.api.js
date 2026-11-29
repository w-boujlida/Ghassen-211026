import http, { unwrap } from '../utils/api.js'

export const douchageApi = {
  references: (archived = false) => http.get('/douchage/references', { params: { archived } }).then(unwrap),
  prepare: pnGalia => http.get('/douchage/references/resolve', { params: { pnGalia } }).then(unwrap),
  contenant: (pnGalia, numeroContenant) => http.get('/douchage/lots/resolve', {
    params: { pnGalia, numeroContenant },
  }).then(unwrap),
  saveReference: (id, body) => (id
    ? http.put(`/douchage/references/${id}`, body)
    : http.post('/douchage/references', body)).then(unwrap),
  deleteReference: id => http.delete(`/douchage/references/${id}`).then(unwrap),
  startLot: body => http.post('/douchage/lots', body).then(unwrap),
  resumeLot: lotId => http.post(`/douchage/lots/${lotId}/resume`).then(unwrap),
  markLotIncomplete: lotId => http.post(`/douchage/lots/${lotId}/incomplete`).then(unwrap),
  validation: lotId => http.get(`/douchage/lots/${lotId}/validation`).then(unwrap),
  scan: (lotId, scanBrut) => http.post('/douchage/scans', { lotId, scanBrut }).then(unwrap),
  history: params => http.get('/douchage/historique', { params }).then(unwrap),
  lotHistory: params => http.get('/douchage/historique/lots', { params }).then(unwrap),
  reporting: params => http.get('/douchage/reporting', { params }).then(unwrap),
  exportPpt: params => http.get('/douchage/reporting/export.pptx', {
    params, responseType: 'blob', timeout: 120000,
  }).then(response => response.data),
  files: () => http.get('/douchage/files').then(unwrap),
  importExcel: (file, filename) => {
    const body = new FormData()
    if (file) body.append('file', file)
    if (filename) body.append('filename', filename)
    return http.post('/douchage/import', body, { timeout: 120000 }).then(unwrap)
  },
  exportExcel: params => http.get('/douchage/historique/export', {
    params, responseType: 'blob', timeout: 120000,
  }).then(response => response.data),
  exportLotExcel: params => http.get('/douchage/historique/lots/export', {
    params, responseType: 'blob', timeout: 120000,
  }).then(response => response.data),
  printers: () => http.get('/douchage/printers').then(unwrap),
  savePrinter: printer => http.put(`/douchage/printers/${encodeURIComponent(printer.code)}`, printer).then(unwrap),
  testPrinter: printerId => http.post(`/douchage/printers/${printerId}/test`).then(unwrap),
  printLot: (lotId, printerId) => http.post(`/douchage/lots/${lotId}/print`, null, {
    params: printerId ? { printerId } : undefined,
  }).then(unwrap),
}
