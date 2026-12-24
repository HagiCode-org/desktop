/** The demo's own text. Everything else on screen comes from the app's translations. */
import type { DesktopLanguageCode } from '../shared/desktop-languages.js'

export interface DemoStrings {
  notice: string
  download: string
  reset: string
  hide: string
  unsupported: string
}

export const STRINGS: Record<DesktopLanguageCode, DemoStrings> = {
  'zh-CN': {
    notice: '网页演示版，数据均为虚构',
    download: '下载 Hagicode Desktop',
    reset: '重置',
    hide: '隐藏',
    unsupported: '网页演示版无法执行此操作，请在桌面应用中使用。',
  },
  'zh-Hant': {
    notice: '網頁示範版，資料皆為虛構',
    download: '下載 Hagicode Desktop',
    reset: '重設',
    hide: '隱藏',
    unsupported: '網頁示範版無法執行此操作，請在桌面應用程式中使用。',
  },
  'en-US': {
    notice: 'Web demo with made-up data',
    download: 'Download Hagicode Desktop',
    reset: 'Reset',
    hide: 'Hide',
    unsupported: 'The web demo cannot do this. Use the desktop app.',
  },
  'ja-JP': {
    notice: '架空のデータを使った Web デモ版です',
    download: 'Hagicode Desktop をダウンロード',
    reset: 'リセット',
    hide: '非表示',
    unsupported: 'この操作は Web デモ版では実行できません。デスクトップアプリをご利用ください。',
  },
  'ko-KR': {
    notice: '가상 데이터를 사용하는 웹 데모입니다',
    download: 'Hagicode Desktop 다운로드',
    reset: '초기화',
    hide: '숨기기',
    unsupported: '웹 데모에서는 이 작업을 할 수 없습니다. 데스크톱 앱을 사용하세요.',
  },
  'de-DE': {
    notice: 'Web-Demo mit erfundenen Daten',
    download: 'Hagicode Desktop herunterladen',
    reset: 'Zurücksetzen',
    hide: 'Ausblenden',
    unsupported: 'Das ist in der Web-Demo nicht möglich. Bitte verwenden Sie die Desktop-App.',
  },
  'fr-FR': {
    notice: 'Démo web avec des données fictives',
    download: 'Télécharger Hagicode Desktop',
    reset: 'Réinitialiser',
    hide: 'Masquer',
    unsupported: 'La démo web ne permet pas cette action. Utilisez l’application de bureau.',
  },
  'es-ES': {
    notice: 'Demo web con datos ficticios',
    download: 'Descargar Hagicode Desktop',
    reset: 'Restablecer',
    hide: 'Ocultar',
    unsupported: 'La demo web no puede hacer esto. Usa la aplicación de escritorio.',
  },
  'pt-BR': {
    notice: 'Demonstração web com dados fictícios',
    download: 'Baixar o Hagicode Desktop',
    reset: 'Redefinir',
    hide: 'Ocultar',
    unsupported: 'A demonstração web não faz isso. Use o aplicativo para desktop.',
  },
  'ru-RU': {
    notice: 'Веб-демо с вымышленными данными',
    download: 'Скачать Hagicode Desktop',
    reset: 'Сбросить',
    hide: 'Скрыть',
    unsupported: 'В веб-демо это недоступно. Воспользуйтесь настольным приложением.',
  },
}
