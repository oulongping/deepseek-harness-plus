/** Locale bundles for the product documentation settings page. */

/** Locale keys the page renders. */
export type DocsLocaleKey = 'nav' | 'title' | 'subtitle' | 'frameTitle' | 'openInBrowser'

/** English copy. */
export const en: Record<DocsLocaleKey, string> = {
  nav: 'Product docs',
  title: 'Product documentation',
  subtitle: 'Bundled with the client for offline use.',
  frameTitle: 'Product documentation',
  openInBrowser: 'Open in browser',
}

/** Simplified Chinese copy. */
export const zh: Record<DocsLocaleKey, string> = {
  nav: '产品文档',
  title: '产品文档',
  subtitle: '文档随客户端离线提供。',
  frameTitle: '产品文档',
  openInBrowser: '在浏览器中打开',
}

/** Japanese copy. */
export const ja: Record<DocsLocaleKey, string> = {
  nav: '製品ドキュメント',
  title: '製品ドキュメント',
  subtitle: 'クライアントに同梱され、オフラインで利用できます。',
  frameTitle: '製品ドキュメント',
  openInBrowser: 'ブラウザで開く',
}

/** Spanish copy. */
export const es: Record<DocsLocaleKey, string> = {
  nav: 'Documentación',
  title: 'Documentación del producto',
  subtitle: 'Incluida con el cliente para uso sin conexión.',
  frameTitle: 'Documentación del producto',
  openInBrowser: 'Abrir en el navegador',
}

/** French copy. */
export const fr: Record<DocsLocaleKey, string> = {
  nav: 'Documentation',
  title: 'Documentation produit',
  subtitle: 'Fournie avec le client pour une utilisation hors ligne.',
  frameTitle: 'Documentation produit',
  openInBrowser: 'Ouvrir dans le navigateur',
}

/** German copy. */
export const de: Record<DocsLocaleKey, string> = {
  nav: 'Produktdoku',
  title: 'Produktdokumentation',
  subtitle: 'Für die Offline-Nutzung im Client enthalten.',
  frameTitle: 'Produktdokumentation',
  openInBrowser: 'Im Browser öffnen',
}

/** Russian copy. */
export const ru: Record<DocsLocaleKey, string> = {
  nav: 'Документация',
  title: 'Документация продукта',
  subtitle: 'Поставляется вместе с клиентом для работы офлайн.',
  frameTitle: 'Документация продукта',
  openInBrowser: 'Открыть в браузере',
}

/** Portuguese copy. */
export const pt: Record<DocsLocaleKey, string> = {
  nav: 'Documentação',
  title: 'Documentação do produto',
  subtitle: 'Incluída com o cliente para uso offline.',
  frameTitle: 'Documentação do produto',
  openInBrowser: 'Abrir no navegador',
}
