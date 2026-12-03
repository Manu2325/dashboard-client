export default async function handler(req, res) {
  const { gid = '0', action = 'csv' } = req.query;
  const sheetId = '1HHRfE4ORSBftC9WLwwpnAPwEol71BvLawoySzMoMVLE';

  try {
    // MODO 1: Detectar automáticamente todas las pestañas (tabs) y sus GIDs
    if (action === 'list') {
      const htmlUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/edit`;
      const response = await fetch(htmlUrl, {
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });

      if (!response.ok) {
        return res.status(response.status).json({
          error: `Google Sheets returned HTTP ${response.status}.`
        });
      }

      const html = await response.text();

      if (html.includes('accounts.google.com/ServiceLogin')) {
        return res.status(403).json({
          error: 'The Google Sheet is not publicly shared. Set permissions to "Anyone with the link can view".'
        });
      }

      // Extraemos los pares [gid, nombre_de_pestaña] incrustados en los metadatos de Google Sheets
      const tabsMap = new Map();
      const pattern1 = /"(\d+)",\s*\d+,\s*"([^"\\]+)"/g;
      let match;

      while ((match = pattern1.exec(html)) !== null) {
        const foundGid = match[1];
        const foundTitle = match[2].trim();
        // Filtramos nombres de pestañas válidos (meses / años) evitando metadatos internos
        if (foundTitle && !foundTitle.startsWith('http') && foundTitle.length < 40) {
          if (!tabsMap.has(foundGid)) {
            tabsMap.set(foundGid, foundTitle);
          }
        }
      }

      // Fallback secundario en caso de formato pubhtml/viewer
      if (tabsMap.size === 0) {
        const pattern2 = /items\.push\(\{name:\s*"([^"]+)",\s*pageUrl:[^}]+gid=(\d+)/g;
        while ((match = pattern2.exec(html)) !== null) {
          tabsMap.set(match[2], match[1].trim());
        }
      }

      let tabs = Array.from(tabsMap.entries()).map(([id, title]) => ({
        gid: id,
        title
      }));

      // Si no se detectó ninguna pestaña por metadatos, devolvemos October 2026 por defecto
      if (tabs.length === 0) {
        tabs = [{ gid: '0', title: 'October 2026' }];
      }

      return res.status(200).json({ tabs });
    }

    // MODO 2: Descargar el CSV de un tab específico
    const csvUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}`;
    const response = await fetch(csvUrl, { redirect: 'follow' });

    if (!response.ok) {
      return res.status(response.status).json({
        error: `Google Sheets returned HTTP ${response.status}. Verify sharing permissions.`
      });
    }

    const csvData = await response.text();

    if (csvData.includes('<!DOCTYPE html>') || csvData.includes('accounts.google.com')) {
      return res.status(403).json({
        error: 'The Google Sheet is not publicly shared. Change permissions to "Anyone with the link can view".'
      });
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(200).send(csvData);

  } catch (error) {
    console.error('Error in monthly API:', error);
    return res.status(500).json({ error: 'Failed to process monthly sheet request', details: error.message });
  }
}