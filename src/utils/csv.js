// small helpers to export/import CSV for stocktake or users
export function exportCsv(rows, columns, filename = 'export.csv') {
  const header = columns.join(',') + '\n';
  const body = rows
    .map((r) => columns.map((c) => JSON.stringify(r[c] ?? '')).join(','))
    .join('\n');
  const csv = header + body;
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const cols = lines[0]
    .split(',')
    .map((c) => c.replace(/(^\"|\"$)/g, '').trim());
  const rows = lines.slice(1).map((line) => {
    const vals = line.split(',').map((v) => v.replace(/(^\"|\"$)/g, ''));
    const obj = {};
    cols.forEach((c, i) => (obj[c] = vals[i]));
    return obj;
  });
  return { cols, rows };
}
