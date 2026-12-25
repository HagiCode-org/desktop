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
  /** The titles of the two legal documents the first-run wizard lists. */
  eulaTitle: string
  privacyTitle: string
  /** Declining the legal documents: the desktop app quits, the demo only closes the wizard. */
  legalDeclined: string
  /** Saving the npm mirror setting fails (the first save of the demo). */
  /** Console commands the web demo does not run (set, guide, defaults, setup). */
  consoleUnavailable: string
  /** The console help line that lists the commands the web demo does not run. */
  consoleSettingsNote: string
  mirrorSaveFailed: string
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
    eulaTitle: '最终用户许可协议',
    privacyTitle: '隐私政策',
    legalDeclined: '在桌面应用中拒绝后，应用会退出。网页演示版只会关闭向导，下次访问时仍会显示。',
    mirrorSaveFailed: '无法保存 npm 镜像设置，请重试。',
    consoleUnavailable: '网页演示中不可用',
    consoleSettingsNote: '（set、guide、defaults 与 setup 在网页演示中不可用）',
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
    eulaTitle: '最終使用者授權合約',
    privacyTitle: '隱私權政策',
    legalDeclined: '在桌面應用程式中拒絕後，應用程式會結束。網頁示範版只會關閉導覽，下次造訪時仍會顯示。',
    mirrorSaveFailed: '無法儲存 npm 鏡像設定，請再試一次。',
    consoleUnavailable: '網頁示範中無法使用',
    consoleSettingsNote: '（set、guide、defaults 與 setup 在網頁示範中無法使用）',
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
    eulaTitle: 'End User License Agreement',
    privacyTitle: 'Privacy Policy',
    legalDeclined: 'In the desktop app, declining quits the application. The demo only closes the setup, which shows again on the next visit.',
    mirrorSaveFailed: 'The npm mirror setting could not be saved. Try again.',
    consoleUnavailable: 'not available in the web demo',
    consoleSettingsNote: '(set, guide, defaults and setup are not available in the web demo)',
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
    eulaTitle: 'エンドユーザー使用許諾契約',
    privacyTitle: 'プライバシーポリシー',
    legalDeclined: 'デスクトップアプリでは、拒否するとアプリが終了します。Web デモ版ではセットアップを閉じるだけで、次回の訪問時にまた表示されます。',
    mirrorSaveFailed: 'npm ミラーの設定を保存できませんでした。もう一度お試しください。',
    consoleUnavailable: 'Web デモでは利用できません',
    consoleSettingsNote: '（set、guide、defaults、setup は Web デモでは利用できません）',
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
    eulaTitle: '최종 사용자 라이선스 계약',
    privacyTitle: '개인정보 처리방침',
    legalDeclined: '데스크톱 앱에서 거부하면 앱이 종료됩니다. 웹 데모에서는 설정 창만 닫히며, 다음 방문 때 다시 표시됩니다.',
    mirrorSaveFailed: 'npm 미러 설정을 저장하지 못했습니다. 다시 시도하세요.',
    consoleUnavailable: '웹 데모에서는 사용할 수 없습니다',
    consoleSettingsNote: '(set, guide, defaults, setup 명령은 웹 데모에서 사용할 수 없습니다)',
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
    eulaTitle: 'Endbenutzer-Lizenzvereinbarung',
    privacyTitle: 'Datenschutzerklärung',
    legalDeclined: 'In der Desktop-App beendet Ablehnen die Anwendung. Die Web-Demo schließt nur die Einrichtung, die beim nächsten Besuch wieder erscheint.',
    mirrorSaveFailed: 'Die npm-Spiegel-Einstellung konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.',
    consoleUnavailable: 'in der Web-Demo nicht verfügbar',
    consoleSettingsNote: '(set, guide, defaults und setup sind in der Web-Demo nicht verfügbar)',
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
    eulaTitle: 'Contrat de licence utilisateur final',
    privacyTitle: 'Politique de confidentialité',
    legalDeclined: 'Dans l’application de bureau, refuser ferme l’application. La démo web ferme seulement l’assistant, qui s’affichera de nouveau à la prochaine visite.',
    mirrorSaveFailed: 'Le réglage du miroir npm n’a pas pu être enregistré. Réessayez.',
    consoleUnavailable: 'non disponible dans la démo web',
    consoleSettingsNote: '(set, guide, defaults et setup ne sont pas disponibles dans la démo web)',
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
    eulaTitle: 'Contrato de licencia de usuario final',
    privacyTitle: 'Política de privacidad',
    legalDeclined: 'En la aplicación de escritorio, rechazar cierra la aplicación. La demo web solo cierra la configuración, que volverá a aparecer en la próxima visita.',
    mirrorSaveFailed: 'No se pudo guardar la configuración del espejo de npm. Inténtalo de nuevo.',
    consoleUnavailable: 'no disponible en la demo web',
    consoleSettingsNote: '(set, guide, defaults y setup no están disponibles en la demo web)',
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
    eulaTitle: 'Contrato de Licença de Usuário Final',
    privacyTitle: 'Política de Privacidade',
    legalDeclined: 'No aplicativo para desktop, recusar fecha o aplicativo. A demonstração web apenas fecha a configuração, que aparece de novo na próxima visita.',
    mirrorSaveFailed: 'Não foi possível salvar a configuração do espelho do npm. Tente novamente.',
    consoleUnavailable: 'não disponível na demo web',
    consoleSettingsNote: '(set, guide, defaults e setup não estão disponíveis na demo web)',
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
    eulaTitle: 'Лицензионное соглашение с конечным пользователем',
    privacyTitle: 'Политика конфиденциальности',
    legalDeclined: 'В настольном приложении отказ закрывает приложение. В веб-демо закрывается только мастер настройки, он снова появится при следующем визите.',
    mirrorSaveFailed: 'Не удалось сохранить настройку зеркала npm. Повторите попытку.',
    consoleUnavailable: 'недоступно в веб-демо',
    consoleSettingsNote: '(set, guide, defaults и setup недоступны в веб-демо)',
  },
}
