/**
 * IDSS Attendance — monthly report e-mail (S05, DL-024).
 *
 * Runs under the school's Google account as a web app. The Attendance server (Cloudflare
 * Worker) posts { secret, to, subject, text, html }; the script sends the mail from the school
 * account. The shared secret lives ONLY in this script's Script Properties (key MAIL_SECRET)
 * and in the Worker's secret store — never in this file or in source control.
 *
 * Setup: docs/KORACI_DIREKTORA.md, section "Mjesečni izvještaj e-mailom".
 */
function doPost(e) {
  var out = function (obj) {
    return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
  };
  try {
    var secret = PropertiesService.getScriptProperties().getProperty('MAIL_SECRET');
    var body = JSON.parse(e.postData.contents);
    if (!secret || secret.length < 32 || body.secret !== secret) return out({ ok: false, error: 'unauthorized' });
    var to = String(body.to || '').toLowerCase();
    if (!/^[a-z0-9._%+-]+@idss\.ba$/.test(to)) return out({ ok: false, error: 'recipient' });
    MailApp.sendEmail({
      to: to,
      subject: String(body.subject || '').slice(0, 200),
      body: String(body.text || '').slice(0, 50000),
      htmlBody: String(body.html || '').slice(0, 200000),
      name: 'IDSS Attendance',
    });
    return out({ ok: true });
  } catch (err) {
    return out({ ok: false, error: 'failed' });
  }
}
