/** The demo's own text. Everything else on screen comes from the app's translations. */
import type { DesktopLanguageCode } from '../shared/desktop-languages.js'

export interface DemoStrings {
  title: string
  notice: string
  download: string
  reset: string
  collapse: string
  expand: string
  /** An action the browser cannot do at all. */
  unsupported: string
  /** Opening a folder on this computer (logs, version folders): refused, with the reason. */
  openFolder: string
  /** A version that is installed but cannot be switched to for a reason the app does not name. */
  switchRefused: string
  /** Uninstalling the version the service runs. */
  uninstallActive: string
  /** Uninstalling a version whose files another program holds. */
  uninstallLocked: string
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
    openFolder: '网页演示版无法打开这台电脑上的文件夹（日志或版本目录），请在桌面应用中打开。',
    switchRefused: '网页演示版无法切换到此版本，它的运行时与演示环境不兼容。',
    uninstallActive: '正在使用的版本不能卸载，请先切换到其他版本。',
    uninstallLocked: '此版本的文件正被其他程序占用，请关闭占用的程序后重试。',
  },
  'zh-Hant': {
    title: '網頁示範版',
    notice: '頁面中的資料皆為虛構',
    download: '下載 Hagicode Desktop',
    reset: '重設',
    collapse: '收合',
    expand: '展開',
    unsupported: '網頁示範版無法執行此操作，請在桌面應用程式中使用。',
    openFolder: '網頁示範版無法開啟這台電腦上的資料夾（日誌或版本目錄），請在桌面應用程式中開啟。',
    switchRefused: '網頁示範版無法切換到此版本，它的執行環境與示範環境不相容。',
    uninstallActive: '目前使用中的版本不能解除安裝，請先切換到其他版本。',
    uninstallLocked: '此版本的檔案正被其他程式占用，請關閉占用的程式後再試。',
  },
  'en-US': {
    title: 'Web demo',
    notice: 'All data here is made up',
    download: 'Download Hagicode Desktop',
    reset: 'Reset',
    collapse: 'Collapse',
    expand: 'Expand',
    unsupported: 'The web demo cannot do this. Use the desktop app.',
    openFolder: 'The web demo cannot open folders on this computer, such as logs or version folders. Use the desktop app.',
    switchRefused: 'The web demo cannot switch to this version: its runtime does not match the demo environment.',
    uninstallActive: 'The active version cannot be uninstalled. Switch to another version first.',
    uninstallLocked: 'The files of this version are in use by another program. Close it and try again.',
  },
  'ja-JP': {
    title: 'Web デモ版',
    notice: '表示されるデータはすべて架空です',
    download: 'Hagicode Desktop をダウンロード',
    reset: 'リセット',
    collapse: '折りたたむ',
    expand: '展開する',
    unsupported: 'この操作は Web デモ版では実行できません。デスクトップアプリをご利用ください。',
    openFolder: 'Web デモ版では、このコンピューター上のフォルダ（ログやバージョンのフォルダ）を開けません。デスクトップアプリをご利用ください。',
    switchRefused: 'この版は実行環境がデモ環境と合わないため、Web デモ版では切り替えられません。',
    uninstallActive: '使用中のバージョンはアンインストールできません。先に別のバージョンに切り替えてください。',
    uninstallLocked: 'このバージョンのファイルは別のプログラムが使用中です。そのプログラムを閉じてから再試行してください。',
  },
  'ko-KR': {
    title: '웹 데모',
    notice: '화면의 데이터는 모두 가상입니다',
    download: 'Hagicode Desktop 다운로드',
    reset: '초기화',
    collapse: '접기',
    expand: '펼치기',
    unsupported: '웹 데모에서는 이 작업을 할 수 없습니다. 데스크톱 앱을 사용하세요.',
    openFolder: '웹 데모에서는 이 컴퓨터의 폴더(로그 또는 버전 폴더)를 열 수 없습니다. 데스크톱 앱을 사용하세요.',
    switchRefused: '이 버전은 런타임이 데모 환경과 맞지 않아 웹 데모에서 전환할 수 없습니다.',
    uninstallActive: '사용 중인 버전은 제거할 수 없습니다. 먼저 다른 버전으로 전환하세요.',
    uninstallLocked: '이 버전의 파일을 다른 프로그램이 사용 중입니다. 해당 프로그램을 닫고 다시 시도하세요.',
  },
  'de-DE': {
    title: 'Web-Demo',
    notice: 'Alle Daten hier sind erfunden',
    download: 'Hagicode Desktop herunterladen',
    reset: 'Zurücksetzen',
    collapse: 'Einklappen',
    expand: 'Ausklappen',
    unsupported: 'Das ist in der Web-Demo nicht möglich. Bitte verwenden Sie die Desktop-App.',
    openFolder: 'Die Web-Demo kann keine Ordner auf diesem Computer öffnen, etwa Log- oder Versionsordner. Bitte verwenden Sie die Desktop-App.',
    switchRefused: 'Die Web-Demo kann auf diese Version nicht umschalten: Ihre Laufzeit passt nicht zur Demo-Umgebung.',
    uninstallActive: 'Die aktive Version kann nicht deinstalliert werden. Wechseln Sie zuerst zu einer anderen Version.',
    uninstallLocked: 'Die Dateien dieser Version werden von einem anderen Programm verwendet. Schließen Sie es und versuchen Sie es erneut.',
  },
  'fr-FR': {
    title: 'Démo web',
    notice: 'Toutes les données sont fictives',
    download: 'Télécharger Hagicode Desktop',
    reset: 'Réinitialiser',
    collapse: 'Réduire',
    expand: 'Développer',
    unsupported: 'La démo web ne permet pas cette action. Utilisez l’application de bureau.',
    openFolder: 'La démo web ne peut pas ouvrir de dossiers sur cet ordinateur, comme les journaux ou les dossiers de version. Utilisez l’application de bureau.',
    switchRefused: 'La démo web ne peut pas basculer sur cette version : son environnement d’exécution ne correspond pas à celui de la démo.',
    uninstallActive: 'La version active ne peut pas être désinstallée. Passez d’abord à une autre version.',
    uninstallLocked: 'Les fichiers de cette version sont utilisés par un autre programme. Fermez-le et réessayez.',
  },
  'es-ES': {
    title: 'Demo web',
    notice: 'Todos los datos son ficticios',
    download: 'Descargar Hagicode Desktop',
    reset: 'Restablecer',
    collapse: 'Contraer',
    expand: 'Expandir',
    unsupported: 'La demo web no puede hacer esto. Usa la aplicación de escritorio.',
    openFolder: 'La demo web no puede abrir carpetas de este equipo, como las de registros o versiones. Usa la aplicación de escritorio.',
    switchRefused: 'La demo web no puede cambiar a esta versión: su entorno de ejecución no coincide con el de la demo.',
    uninstallActive: 'No se puede desinstalar la versión activa. Cambia primero a otra versión.',
    uninstallLocked: 'Otro programa está usando los archivos de esta versión. Ciérralo e inténtalo de nuevo.',
  },
  'pt-BR': {
    title: 'Demonstração web',
    notice: 'Todos os dados são fictícios',
    download: 'Baixar o Hagicode Desktop',
    reset: 'Redefinir',
    collapse: 'Recolher',
    expand: 'Expandir',
    unsupported: 'A demonstração web não faz isso. Use o aplicativo para desktop.',
    openFolder: 'A demonstração web não pode abrir pastas deste computador, como as de registros ou versões. Use o aplicativo para desktop.',
    switchRefused: 'A demonstração web não pode mudar para esta versão: o ambiente de execução dela não corresponde ao da demonstração.',
    uninstallActive: 'Não é possível desinstalar a versão ativa. Troque primeiro para outra versão.',
    uninstallLocked: 'Os arquivos desta versão estão em uso por outro programa. Feche-o e tente novamente.',
  },
  'ru-RU': {
    title: 'Веб-демо',
    notice: 'Все данные вымышлены',
    download: 'Скачать Hagicode Desktop',
    reset: 'Сбросить',
    collapse: 'Свернуть',
    expand: 'Развернуть',
    unsupported: 'В веб-демо это недоступно. Воспользуйтесь настольным приложением.',
    openFolder: 'Веб-демо не может открывать папки на этом компьютере, например папки журналов или версий. Воспользуйтесь настольным приложением.',
    switchRefused: 'Веб-демо не может переключиться на эту версию: её среда выполнения не совпадает со средой демо.',
    uninstallActive: 'Активную версию нельзя удалить. Сначала переключитесь на другую версию.',
    uninstallLocked: 'Файлы этой версии заняты другой программой. Закройте её и повторите попытку.',
  },
}
