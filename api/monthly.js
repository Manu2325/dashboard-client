export default async function handler(req, res) {
  const { gid = '0', action = 'csv' } = req.query;
  const sheetId = '1HHRfE4ORSBftC9WLwwpnAPwEol71BvLawoySzMoMVLE';

  try {
    // MODO 1: Detectar automáticamente todas las pestañas desde /htmlview (sin bloqueo 403)
    if (action === 'list') {
      const htmlUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/htmlview`;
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

      const tabsMap = new Map();

      // Estrategia A: Extraer desde los elementos HTML del menú inferior (#sheet-button-<gid>)
      const buttonRegex = /id=["']sheet-button-(\d+)["'][^>]*>([^<]+)</gi;
      let match;
      while ((match = buttonRegex.exec(html)) !== null) {
        const foundGid = match[1];
        const foundTitle = match[2].trim();
        if (foundTitle && !tabsMap.has(foundGid)) {
          tabsMap.set(foundGid, foundTitle);
        }
      }

      // Estrategia B: Extraer desde items.push({name: "...", ... gid=...}) en el script de htmlview
      if (tabsMap.size === 0) {
        const itemsRegex = /items\.push\(\{\s*name:\s*["']([^"']+)["'][^}]*?gid=(\d+)/gi;
        while ((match = itemsRegex.exec(html)) !== null) {
          const foundTitle = match[1].trim();
          const foundGid = match[2];
          if (foundTitle && !tabsMap.has(foundGid)) {
            tabsMap.set(foundGid, foundTitle);
          }
        }
      }

      let tabs = Array.from(tabsMap.entries()).map(([id, title]) => ({
        gid: id,
        title
      }));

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