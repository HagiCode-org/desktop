/** The demo's own text. Everything else on screen comes from the app's translations. */
import type { DesktopLanguageCode } from '../shared/desktop-languages.js'

export interface DemoStrings {
  title: string
  notice: string
  download: string
  reset: string
  collapse: string
  expand: string
  unsupported: string
}

export const STRINGS: Record<DesktopLanguageCode, DemoStrings> = {
  'zh-CN': {
    title: '网页演示版',
    notice: '页面里的数据均为虚构',
    download: '下载 Hagicode Desktop',
    reset: '重置',
    collapse: '收起',
    expand: '展开',
    unsupported: '网页演示版无法执行此操作，请在桌面应用中使用。',
  },
  'zh-Hant': {
    title: '網頁示範版',
    notice: '頁面中的資料皆為虛構',
    download: '下載 Hagicode Desktop',
    reset: '重設',
    collapse: '收合',
    expand: '展開',
    unsupported: '網頁示範版無法執行此操作，請在桌面應用程式中使用。',
  },
  'en-US': {
    title: 'Web demo',
    notice: 'All data here is made up',
    download: 'Download Hagicode Desktop',
    reset: 'Reset',
    collapse: 'Collapse',
    expand: 'Expand',
    unsupported: 'The web demo cannot do this. Use the desktop app.',
  },
  'ja-JP': {
    title: 'Web デモ版',
    notice: '表示されるデータはすべて架空です',
    download: 'Hagicode Desktop をダウンロード',
    reset: 'リセット',
    collapse: '折りたたむ',
    expand: '展開する',
    unsupported: 'この操作は Web デモ版では実行できません。デスクトップアプリをご利用ください。',
  },
  'ko-KR': {
    title: '웹 데모',
    notice: '화면의 데이터는 모두 가상입니다',
    download: 'Hagicode Desktop 다운로드',
    reset: '초기화',
    collapse: '접기',
    expand: '펼치기',
    unsupported: '웹 데모에서는 이 작업을 할 수 없습니다. 데스크톱 앱을 사용하세요.',
  },
  'de-DE': {
    title: 'Web-Demo',
    notice: 'Alle Daten hier sind erfunden',
    download: 'Hagicode Desktop herunterladen',
    reset: 'Zurücksetzen',
    collapse: 'Einklappen',
    expand: 'Ausklappen',
    unsupported: 'Das ist in der Web-Demo nicht möglich. Bitte verwenden Sie die Desktop-App.',
  },
  'fr-FR': {
    title: 'Démo web',
    notice: 'Toutes les données sont fictives',
    download: 'Télécharger Hagicode Desktop',
    reset: 'Réinitialiser',
    collapse: 'Réduire',
    expand: 'Développer',
    unsupported: 'La démo web ne permet pas cette action. Utilisez l’application de bureau.',
  },
  'es-ES': {
    title: 'Demo web',
    notice: 'Todos los datos son ficticios',
    download: 'Descargar Hagicode Desktop',
    reset: 'Restablecer',
    collapse: 'Contraer',
    expand: 'Expandir',
    unsupported: 'La demo web no puede hacer esto. Usa la aplicación de escritorio.',
  },
  'pt-BR': {
    title: 'Demonstração web',
    notice: 'Todos os dados são fictícios',
    download: 'Baixar o Hagicode Desktop',
    reset: 'Redefinir',
    collapse: 'Recolher',
    expand: 'Expandir',
    unsupported: 'A demonstração web não faz isso. Use o aplicativo para desktop.',
  },
  'ru-RU': {
    title: 'Веб-демо',
    notice: 'Все данные вымышлены',
    download: 'Скачать Hagicode Desktop',
    reset: 'Сбросить',
    collapse: 'Свернуть',
    expand: 'Развернуть',
    unsupported: 'В веб-демо это недоступно. Воспользуйтесь настольным приложением.',
  },
}
