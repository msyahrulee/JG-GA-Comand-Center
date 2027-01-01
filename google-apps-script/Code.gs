/**
 * ============================================================================
 * JG-GA Holding Command Center ↔ Google Sheets 2-Way Sync (Apps Script Web App)
 * Spreadsheet: "Sistem Document Control & Log Surat GA"
 * ============================================================================
 *
 * CARA PASANG (1 Menit):
 * 1. Buka spreadsheet "Sistem Document Control & Log Surat GA".
 * 2. Klik menu: Extensions -> Apps Script.
 * 3. Hapus isi default di Code.gs, lalu tempel seluruh kode ini dan Save (Ctrl+S).
 * 4. Klik: Deploy -> New deployment -> pilih tipe "Web app".
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Klik Deploy -> Authorize access -> salin "Web app URL" (berakhiran /exec).
 * 6. Tempel URL tersebut di JG-GA Web App -> menu "Master Data & Sistem" -> "Google Sheets Sync".
 */

var SHEET_MASTER = 'MASTER_KODE';
var SHEET_LOG = 'LOG_SURAT';

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function getRomanMonth(month1to12) {
  var romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  return romans[Math.max(0, Math.min(11, (month1to12 || 1) - 1))];
}

function formatDateISO(val) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    var y = val.getFullYear();
    var m = ('0' + (val.getMonth() + 1)).slice(-2);
    var d = ('0' + val.getDate()).slice(-2);
    return y + '-' + m + '-' + d;
  }
  var str = String(val).trim();
  // Support DD/MM/YYYY
  var dm = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dm) {
    return dm[3] + '-' + ('0' + dm[2]).slice(-2) + '-' + ('0' + dm[1]).slice(-2);
  }
  return str.slice(0, 10);
}

function readSheetObjects(sheet) {
  var values = sheet.getDataRange().getValues();
  if (!values || values.length < 2) return [];
  var headers = values[0].map(function (h) { return String(h || '').trim(); });
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    if (!row[0] && !row[9]) continue; // skip empty rows (no ID_LOG and no NOMOR_SURAT)
    var obj = { _row: i + 1 };
    for (var j = 0; j < headers.length; j++) {
      var key = headers[j];
      if (!key) continue;
      var cell = row[j];
      obj[key] = (key === 'TANGGAL_SURAT') ? formatDateISO(cell) : cell;
    }
    rows.push(obj);
  }
  return rows;
}

/**
 * GET endpoint: Web app pulls MASTER_KODE and LOG_SURAT from Google Sheets.
 */
function doGet(e) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var logSheet = ss.getSheetByName(SHEET_LOG);
    var masterSheet = ss.getSheetByName(SHEET_MASTER);

    if (!logSheet) {
      return jsonResponse({ ok: false, error: 'Sheet LOG_SURAT tidak ditemukan.' });
    }

    var logs = readSheetObjects(logSheet);
    var master = masterSheet ? readSheetObjects(masterSheet) : [];

    return jsonResponse({
      ok: true,
      spreadsheetName: ss.getName(),
      syncedAt: new Date().toISOString(),
      masterCount: master.length,
      logCount: logs.length,
      master: master,
      logs: logs
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message || err) });
  }
}

/**
 * POST endpoint: Web app pushes new or updated document record(s) into LOG_SURAT.
 * Supports action: "upsert" (single doc) or "upsert_batch" (array of docs).
 * Uses LockService to guarantee zero duplicate sequence numbers.
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var body = {};
    if (e && e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var logSheet = ss.getSheetByName(SHEET_LOG);
    if (!logSheet) {
      return jsonResponse({ ok: false, error: 'Sheet LOG_SURAT tidak ditemukan.' });
    }

    var items = [];
    if (body.action === 'upsert_batch' && Array.isArray(body.records)) {
      items = body.records;
    } else if (body.record) {
      items = [body.record];
    }

    if (!items.length) {
      return jsonResponse({ ok: false, error: 'Tidak ada data surat yang dikirim.' });
    }

    var data = logSheet.getDataRange().getValues();
    var headers = data[0].map(function (h) { return String(h || '').trim(); });
    var colIdx = {};
    for (var h = 0; h < headers.length; h++) colIdx[headers[h]] = h;

    // Index existing rows by ID_LOG and NOMOR_SURAT
    var byId = {};
    var byNomor = {};
    var maxLogNum = 0;
    for (var r = 1; r < data.length; r++) {
      var idVal = String(data[r][colIdx.ID_LOG] || '').trim();
      var numVal = String(data[r][colIdx.NOMOR_SURAT] || '').trim();
      if (idVal) {
        byId[idVal] = r + 1;
        var m = idVal.match(/LOG-(\d+)/i);
        if (m) maxLogNum = Math.max(maxLogNum, parseInt(m[1], 10));
      }
      if (numVal) byNomor[numVal] = r + 1;
    }

    var inserted = 0;
    var updated = 0;
    var syncedIds = [];

    items.forEach(function (rec) {
      var nomor = String(rec.NOMOR_SURAT || rec.doc_number || '').trim();
      var idLog = String(rec.ID_LOG || rec.sheet_log_id || '').trim();
      var existingRow = (idLog && byId[idLog]) || (nomor && byNomor[nomor]) || 0;

      if (!idLog) {
        maxLogNum += 1;
        idLog = 'LOG-' + ('0000' + maxLogNum).slice(-4);
      }

      var tgl = formatDateISO(rec.TANGGAL_SURAT || rec.doc_date || '');
      var dateParts = tgl.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      var year = dateParts ? Number(dateParts[1]) : (Number(rec.TAHUN) || new Date().getFullYear());
      var roman = dateParts ? getRomanMonth(Number(dateParts[2])) : (rec.BULAN_ROMAWI || getRomanMonth(new Date().getMonth() + 1));

      var rowObj = {
        ID_LOG: idLog,
        TANGGAL_SURAT: tgl,
        KODE: String(rec.KODE || rec.doc_type || 'NS').trim().toUpperCase(),
        NAMA_DOKUMEN: String(rec.NAMA_DOKUMEN || '').trim(),
        PERIHAL: String(rec.PERIHAL || rec.subject || '-').trim(),
        NO_URUT: rec.NO_URUT || '',
        BULAN_ROMAWI: roman,
        TAHUN: year,
        DEPT: String(rec.DEPT || 'JG-GA').trim(),
        NOMOR_SURAT: nomor,
        TUJUAN: String(rec.TUJUAN || rec.recipient || '-').trim(),
        PIC: String(rec.PIC || rec.pic_name || 'Syahrul').trim(),
        STATUS_DOKUMEN: String(rec.STATUS_DOKUMEN || 'Terkirim').trim(),
        VALIDASI_DUPLIKAT: 'AMAN ✅',
        LINK_FILE: String(rec.LINK_FILE || '').trim(),
        KETERANGAN: String(rec.KETERANGAN || rec.notes || '').trim()
      };

      var rowValues = headers.map(function (col) {
        if (rowObj.hasOwnProperty(col)) return rowObj[col];
        return '';
      });

      if (existingRow > 0) {
        logSheet.getRange(existingRow, 1, 1, headers.length).setValues([rowValues]);
        updated += 1;
      } else {
        logSheet.appendRow(rowValues);
        var newRowIdx = logSheet.getLastRow();
        byId[idLog] = newRowIdx;
        if (nomor) byNomor[nomor] = newRowIdx;
        inserted += 1;
      }
      syncedIds.push(idLog);
    });

    return jsonResponse({
      ok: true,
      inserted: inserted,
      updated: updated,
      syncedIds: syncedIds,
      syncedAt: new Date().toISOString()
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}
