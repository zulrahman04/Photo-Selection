/**
 * Backend Google Apps Script - Photo Selection Platform
 * Terhubung dengan Google Sheets & Google Drive untuk Frontend GitHub Pages.
 *
 * Cara Deploy:
 * 1. Buka Google Sheets baru, lalu klik Extensions > Apps Script.
 * 2. Tempel seluruh kode ini ke file Code.gs dan Simpan.
 * 3. Klik Deploy > New deployment > Select type: Web app.
 * 4. Execute as: "Me" | Who has access: "Anyone" (Siapa saja).
 * 5. Salin Web App URL (berakhiran /exec) untuk login di admin.html.
 */

const SHEET_SELECTIONS = 'Selections';
const SHEET_PROJECTS = 'Projects';

// OPSIONAL: Jika Anda membuat script langsung di script.google.com (bukan dari Google Sheets > Extensions > Apps Script),
// tempelkan Link atau ID Google Sheets Anda di bawah ini. Jika dikosongkan pada script standalone,
// sistem akan otomatis membuat file "Photo Selection Database" di Google Drive Anda.
const SPREADSHEET_ID = '';

const HEADERS_SELECTIONS = [
  'ID_Pilihan',
  'Timestamp',
  'Project_ID',
  'File_Name',
  'Drive_File_ID',
  'Catatan_Edit',
  'Status_Edit'
];

const HEADERS_PROJECTS = [
  'Timestamp',
  'Project_ID',
  'Client_Name',
  'Drive_Folder_ID',
  'Edited_Folder_ID'
];

/**
 * Jalankan fungsi ini sekali dari editor Apps Script untuk membuat sheet awal
 * sekaligus memberikan izin akses Google Sheets & Google Drive.
 */
function setupSheets() {
  getOrCreateSheet(SHEET_SELECTIONS, HEADERS_SELECTIONS);
  getOrCreateSheet(SHEET_PROJECTS, HEADERS_PROJECTS);
}

/**
 * Handler HTTP GET (?action=getSelections | ?action=getProjects)
 */
function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action).trim() : '';

    if (action === 'getSelections') {
      const sheet = getOrCreateSheet(SHEET_SELECTIONS, HEADERS_SELECTIONS);
      return jsonResponse_({ status: 'success', data: sheetToObjects_(sheet) });
    }

    if (action === 'getProjects') {
      const sheet = getOrCreateSheet(SHEET_PROJECTS, HEADERS_PROJECTS);
      return jsonResponse_({ status: 'success', data: sheetToObjects_(sheet) });
    }

    return jsonResponse_({ status: 'error', message: 'Action GET tidak dikenali.' });
  } catch (err) {
    return jsonResponse_({ status: 'error', message: err.message || String(err) });
  }
}

/**
 * Handler HTTP POST (JSON payload via text/plain)
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ status: 'error', message: 'Payload kosong.' });
    }

    const payload = JSON.parse(e.postData.contents);
    const action = String(payload.action || '').trim();

    switch (action) {
      case 'getProjectConfig':
        return handleGetProjectConfig_(payload);
      case 'getPhotos':
        return handleGetPhotos_(payload);
      case 'getEditedPhotos':
        return handleGetEditedPhotos_(payload);
      case 'submitSelection':
        return withLock_(() => handleSubmitSelection_(payload));
      case 'updateStatus':
        return withLock_(() => handleUpdateStatus_(payload));
      case 'createData':
        return withLock_(() => handleCreateData_(payload));
      case 'updateData':
        return withLock_(() => handleUpdateData_(payload));
      case 'deleteSelection':
        return withLock_(() => handleDeleteSelection_(payload));
      case 'createProject':
        return withLock_(() => handleCreateProject_(payload));
      case 'updateProject':
        return withLock_(() => handleUpdateProject_(payload));
      case 'deleteProject':
        return withLock_(() => handleDeleteProject_(payload));
      default:
        return jsonResponse_({ status: 'error', message: 'Action POST tidak dikenali: ' + action });
    }
  } catch (err) {
    return jsonResponse_({ status: 'error', message: err.message || String(err) });
  }
}

// ============================================================================
// ACTION HANDLERS
// ============================================================================

function handleGetProjectConfig_(payload) {
  const projectId = String(payload.projectId || '').trim();
  if (!projectId) {
    return jsonResponse_({ status: 'error', message: 'Project ID wajib diisi.' });
  }

  const sheet = getOrCreateSheet(SHEET_PROJECTS, HEADERS_PROJECTS);
  const projects = sheetToObjects_(sheet);
  const found = projects.find(p => String(p.Project_ID || '').trim().toLowerCase() === projectId.toLowerCase());

  if (!found) {
    return jsonResponse_({ status: 'error', message: 'Project ID tidak ditemukan. Periksa kembali ID Anda.' });
  }

  return jsonResponse_({
    status: 'success',
    data: {
      projectId: String(found.Project_ID).trim(),
      clientName: String(found.Client_Name || '').trim(),
      folderId: extractDriveId_(found.Drive_Folder_ID),
      editedFolderId: extractDriveId_(found.Edited_Folder_ID || '')
    }
  });
}

function handleGetPhotos_(payload) {
  const folderId = extractDriveId_(payload.folderId);
  const projectId = String(payload.projectId || '').trim();

  if (!folderId) {
    return jsonResponse_({ status: 'error', message: 'Folder ID tidak valid.' });
  }

  // Ambil daftar foto yang sudah pernah disubmit untuk project ini
  const selSheet = getOrCreateSheet(SHEET_SELECTIONS, HEADERS_SELECTIONS);
  const existingRows = sheetToObjects_(selSheet);
  const submittedMap = {};

  existingRows.forEach(row => {
    if (String(row.Project_ID || '').trim().toLowerCase() === projectId.toLowerCase()) {
      const fId = extractDriveId_(row.Drive_File_ID);
      if (fId) {
        submittedMap[fId] = {
          status: String(row.Status_Edit || 'Pending'),
          note: String(row.Catatan_Edit || '')
        };
      }
    }
  });

  const folder = DriveApp.getFolderById(folderId);
  const files = folder.getFiles();
  const result = [];

  while (files.hasNext()) {
    const file = files.next();
    if (file.isTrashed()) continue;

    const mimeType = String(file.getMimeType() || '');
    if (!mimeType.startsWith('image/') && !mimeType.startsWith('video/')) {
      continue;
    }

    const fileId = file.getId();
    const existing = submittedMap[fileId];

    result.push({
      id: fileId,
      name: file.getName(),
      mimeType: mimeType,
      thumbnailLink: 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(fileId) + '&sz=w600',
      status: existing ? existing.status : '',
      note: existing ? existing.note : ''
    });
  }

  // Urutkan nama file secara natural (misal IMG_2 sebelum IMG_10)
  result.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

  return jsonResponse_({ status: 'success', data: result });
}

function handleGetEditedPhotos_(payload) {
  const folderId = extractDriveId_(payload.folderId);
  if (!folderId) {
    return jsonResponse_({ status: 'error', message: 'Folder ID hasil edit tidak valid.' });
  }

  const folder = DriveApp.getFolderById(folderId);
  const files = folder.getFiles();
  const result = [];

  while (files.hasNext()) {
    const file = files.next();
    if (file.isTrashed()) continue;

    const mimeType = String(file.getMimeType() || '');
    if (!mimeType.startsWith('image/') && !mimeType.startsWith('video/')) {
      continue;
    }

    const fileId = file.getId();
    result.push({
      id: fileId,
      name: file.getName(),
      mimeType: mimeType,
      thumbnailLink: 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(fileId) + '&sz=w600'
    });
  }

  result.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  return jsonResponse_({ status: 'success', data: result });
}

function handleSubmitSelection_(payload) {
  const projectId = String(payload.projectId || '').trim();
  const selections = Array.isArray(payload.selections) ? payload.selections : [];

  if (!projectId) {
    return jsonResponse_({ status: 'error', message: 'Project ID tidak boleh kosong.' });
  }
  if (selections.length === 0) {
    return jsonResponse_({ status: 'error', message: 'Tidak ada foto yang dipilih.' });
  }

  const sheet = getOrCreateSheet(SHEET_SELECTIONS, HEADERS_SELECTIONS);
  const existingRows = sheetToObjects_(sheet);
  const existingKeys = new Set();

  existingRows.forEach(r => {
    const key = String(r.Project_ID || '').trim().toLowerCase() + '::' + extractDriveId_(r.Drive_File_ID);
    existingKeys.add(key);
  });

  const now = new Date();
  const rowsToAppend = [];

  selections.forEach(item => {
    const cleanFileId = extractDriveId_(item.fileId);
    if (!cleanFileId) return;

    const dedupKey = projectId.toLowerCase() + '::' + cleanFileId;
    if (existingKeys.has(dedupKey)) return; // Hindari duplikasi jika terkirim dua kali
    existingKeys.add(dedupKey);

    rowsToAppend.push([
      Utilities.getUuid(),
      now,
      projectId,
      String(item.fileName || '').trim(),
      cleanFileId,
      String(item.note || '').trim(),
      'Pending'
    ]);
  });

  if (rowsToAppend.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rowsToAppend.length, HEADERS_SELECTIONS.length)
      .setValues(rowsToAppend);
  }

  return jsonResponse_({
    status: 'success',
    message: rowsToAppend.length + ' foto berhasil disimpan.'
  });
}

function handleUpdateStatus_(payload) {
  const rowId = String(payload.rowId || '').trim();
  const newStatus = String(payload.newStatus || 'Pending').trim();

  const sheet = getOrCreateSheet(SHEET_SELECTIONS, HEADERS_SELECTIONS);
  const foundRow = findRowIndexByColumnValue_(sheet, 'ID_Pilihan', rowId);

  if (foundRow === -1) {
    return jsonResponse_({ status: 'error', message: 'ID Pilihan tidak ditemukan.' });
  }

  const colIdx = getColumnIndex_(sheet, 'Status_Edit');
  sheet.getRange(foundRow, colIdx).setValue(newStatus);

  return jsonResponse_({ status: 'success', message: 'Status berhasil diperbarui.' });
}

function handleCreateData_(payload) {
  const projectId = String(payload.projectId || '').trim();
  const fileName = String(payload.fileName || '').trim();
  const fileId = extractDriveId_(payload.fileId);
  const note = String(payload.note || '').trim();
  const status = String(payload.status || 'Pending').trim();

  if (!projectId || !fileName || !fileId) {
    return jsonResponse_({ status: 'error', message: 'Project ID, Nama File, dan File ID wajib diisi.' });
  }

  const sheet = getOrCreateSheet(SHEET_SELECTIONS, HEADERS_SELECTIONS);
  sheet.appendRow([
    Utilities.getUuid(),
    new Date(),
    projectId,
    fileName,
    fileId,
    note,
    status
  ]);

  return jsonResponse_({ status: 'success', message: 'Data berhasil ditambahkan.' });
}

function handleUpdateData_(payload) {
  const rowId = String(payload.rowId || '').trim();
  const projectId = String(payload.projectId || '').trim();
  const fileName = String(payload.fileName || '').trim();
  const fileId = extractDriveId_(payload.fileId);
  const note = String(payload.note || '').trim();
  const status = String(payload.status || 'Pending').trim();

  const sheet = getOrCreateSheet(SHEET_SELECTIONS, HEADERS_SELECTIONS);
  const foundRow = findRowIndexByColumnValue_(sheet, 'ID_Pilihan', rowId);

  if (foundRow === -1) {
    return jsonResponse_({ status: 'error', message: 'Data tidak ditemukan.' });
  }

  const headerMap = getHeaderMap_(sheet);
  if (headerMap['Project_ID']) sheet.getRange(foundRow, headerMap['Project_ID']).setValue(projectId);
  if (headerMap['File_Name']) sheet.getRange(foundRow, headerMap['File_Name']).setValue(fileName);
  if (headerMap['Drive_File_ID']) sheet.getRange(foundRow, headerMap['Drive_File_ID']).setValue(fileId);
  if (headerMap['Catatan_Edit']) sheet.getRange(foundRow, headerMap['Catatan_Edit']).setValue(note);
  if (headerMap['Status_Edit']) sheet.getRange(foundRow, headerMap['Status_Edit']).setValue(status);

  return jsonResponse_({ status: 'success', message: 'Data berhasil diperbarui.' });
}

function handleDeleteSelection_(payload) {
  const rowId = String(payload.rowId || '').trim();
  const sheet = getOrCreateSheet(SHEET_SELECTIONS, HEADERS_SELECTIONS);
  const foundRow = findRowIndexByColumnValue_(sheet, 'ID_Pilihan', rowId);

  if (foundRow === -1) {
    return jsonResponse_({ status: 'error', message: 'Data tidak ditemukan.' });
  }

  sheet.deleteRow(foundRow);
  return jsonResponse_({ status: 'success', message: 'Data berhasil dihapus.' });
}

function handleCreateProject_(payload) {
  const projectId = String(payload.projectId || '').trim();
  const clientName = String(payload.clientName || '').trim();
  const folderId = extractDriveId_(payload.folderId);
  const editedFolderId = extractDriveId_(payload.editedFolderId || '');

  if (!projectId || !clientName || !folderId) {
    return jsonResponse_({ status: 'error', message: 'Project ID, Nama Klien, dan Folder ID wajib diisi.' });
  }

  const sheet = getOrCreateSheet(SHEET_PROJECTS, HEADERS_PROJECTS);
  ensureColumns_(sheet, HEADERS_PROJECTS);

  const existingRow = findRowIndexByColumnValue_(sheet, 'Project_ID', projectId, true);
  if (existingRow !== -1) {
    return jsonResponse_({ status: 'error', message: 'Project ID "' + projectId + '" sudah digunakan.' });
  }

  sheet.appendRow([
    new Date(),
    projectId,
    clientName,
    folderId,
    editedFolderId
  ]);

  return jsonResponse_({ status: 'success', message: 'Master Project berhasil dibuat.' });
}

function handleUpdateProject_(payload) {
  const projectId = String(payload.projectId || '').trim();
  const clientName = String(payload.clientName || '').trim();
  const folderId = extractDriveId_(payload.folderId);
  const editedFolderId = extractDriveId_(payload.editedFolderId || '');

  if (!projectId || !clientName || !folderId) {
    return jsonResponse_({ status: 'error', message: 'Project ID, Nama Klien, dan Folder ID wajib diisi.' });
  }

  const sheet = getOrCreateSheet(SHEET_PROJECTS, HEADERS_PROJECTS);
  ensureColumns_(sheet, HEADERS_PROJECTS);

  const foundRow = findRowIndexByColumnValue_(sheet, 'Project_ID', projectId, true);
  if (foundRow === -1) {
    return jsonResponse_({ status: 'error', message: 'Project ID tidak ditemukan.' });
  }

  const headerMap = getHeaderMap_(sheet);
  if (headerMap['Client_Name']) sheet.getRange(foundRow, headerMap['Client_Name']).setValue(clientName);
  if (headerMap['Drive_Folder_ID']) sheet.getRange(foundRow, headerMap['Drive_Folder_ID']).setValue(folderId);
  if (headerMap['Edited_Folder_ID']) sheet.getRange(foundRow, headerMap['Edited_Folder_ID']).setValue(editedFolderId);

  return jsonResponse_({ status: 'success', message: 'Master Project berhasil diperbarui.' });
}

function handleDeleteProject_(payload) {
  const projectId = String(payload.projectId || '').trim();
  const sheet = getOrCreateSheet(SHEET_PROJECTS, HEADERS_PROJECTS);
  const foundRow = findRowIndexByColumnValue_(sheet, 'Project_ID', projectId, true);

  if (foundRow === -1) {
    return jsonResponse_({ status: 'error', message: 'Project ID tidak ditemukan.' });
  }

  sheet.deleteRow(foundRow);
  return jsonResponse_({ status: 'success', message: 'Project berhasil dihapus.' });
}

// ============================================================================
// HELPERS
// ============================================================================

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function getSpreadsheet_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;

  if (SPREADSHEET_ID && String(SPREADSHEET_ID).trim() !== '') {
    return SpreadsheetApp.openById(extractDriveId_(SPREADSHEET_ID));
  }

  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty('AUTO_SPREADSHEET_ID');
  if (savedId) {
    try {
      return SpreadsheetApp.openById(savedId);
    } catch (_) {
      // File mungkin sudah dihapus, buat ulang di bawah
    }
  }

  const newSs = SpreadsheetApp.create('Photo Selection Database');
  props.setProperty('AUTO_SPREADSHEET_ID', newSs.getId());
  return newSs;
}

function getOrCreateSheet(sheetName, defaultHeaders) {
  // Jika dijalankan langsung dari tombol Run di editor Apps Script tanpa parameter,
  // buat kedua sheet default secara otomatis agar tidak error.
  if (!sheetName) {
    const sel = getOrCreateSheet(SHEET_SELECTIONS, HEADERS_SELECTIONS);
    getOrCreateSheet(SHEET_PROJECTS, HEADERS_PROJECTS);
    return sel;
  }

  const ss = getSpreadsheet_();
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    if (Array.isArray(defaultHeaders) && defaultHeaders.length > 0) {
      sheet.appendRow(defaultHeaders);
      sheet.setFrozenRows(1);
    }
  } else if (sheet.getLastRow() === 0 && Array.isArray(defaultHeaders) && defaultHeaders.length > 0) {
    sheet.appendRow(defaultHeaders);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function sheetToObjects_(sheet) {
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) return [];

  const values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = values[0].map(h => String(h).trim());
  const rows = [];

  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    const obj = {};
    let hasValue = false;

    for (let j = 0; j < headers.length; j++) {
      if (!headers[j]) continue;
      obj[headers[j]] = row[j];
      if (row[j] !== '' && row[j] !== null && row[j] !== undefined) {
        hasValue = true;
      }
    }

    if (hasValue) rows.push(obj);
  }

  return rows;
}

function getHeaderMap_(sheet) {
  const lastCol = sheet.getLastColumn();
  if (lastCol === 0) return {};
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const map = {};
  headers.forEach((h, idx) => {
    const key = String(h || '').trim();
    if (key) map[key] = idx + 1;
  });
  return map;
}

function ensureColumns_(sheet, requiredHeaders) {
  const map = getHeaderMap_(sheet);
  let nextCol = sheet.getLastColumn() + 1;
  requiredHeaders.forEach(colName => {
    if (!map[colName]) {
      sheet.getRange(1, nextCol).setValue(colName);
      map[colName] = nextCol;
      nextCol++;
    }
  });
}

function getColumnIndex_(sheet, colName) {
  const map = getHeaderMap_(sheet);
  if (!map[colName]) {
    throw new Error('Kolom "' + colName + '" tidak ditemukan pada sheet ' + sheet.getName());
  }
  return map[colName];
}

function findRowIndexByColumnValue_(sheet, colName, targetValue, caseInsensitive) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;

  const colIdx = getColumnIndex_(sheet, colName);
  const colValues = sheet.getRange(2, colIdx, lastRow - 1, 1).getValues();
  const needle = caseInsensitive ? String(targetValue).trim().toLowerCase() : String(targetValue).trim();

  for (let i = 0; i < colValues.length; i++) {
    const cellVal = caseInsensitive
      ? String(colValues[i][0] ?? '').trim().toLowerCase()
      : String(colValues[i][0] ?? '').trim();
    if (cellVal === needle) {
      return i + 2; // Baris ke-1 adalah header
    }
  }
  return -1;
}

function extractDriveId_(input) {
  if (input === null || input === undefined) return '';
  const trimmed = String(input).trim();
  if (!trimmed) return '';

  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/i);
  if (folderMatch && folderMatch[1]) return folderMatch[1];

  const fileMatch = trimmed.match(/\/(?:file\/)?d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch && fileMatch[1]) return fileMatch[1];

  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
  if (idParamMatch && idParamMatch[1]) return idParamMatch[1];

  const lh3Match = trimmed.match(/googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/i);
  if (lh3Match && lh3Match[1]) return lh3Match[1];

  return trimmed;
}
