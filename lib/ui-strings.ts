// UI strings for Sentence Counter — tool labels, states, errors, aria-labels.
// Every string the site's own code writes for a visitor comes from here by key.

export type UiLanguage = "en" | "zh" | "es" | "fr" | "de";

export type UiStrings = {
  skipToContent: string;
  brandTagline: string;
  // Tool — controls
  chooseFile: string;
  chooseFileHint: string;
  dropHint: string;
  useSample: string;
  useSampleShort: string;
  clearText: string;
  runText: string;
  runEmpty: string;
  runNotReady: string;
  inputLabel: string;
  inputHint: string;
  optionsLabel: string;
  optionsHint: string;
  optionReadability: string;
  optionLongSentences: string;
  optionLongSentencesHint: string;
  // Tool — output
  countSentences: string;
  countWords: string;
  countCharacters: string;
  countParagraphs: string;
  averageSentenceLength: string;
  readingEase: string;
  readingGrade: string;
  longSentenceCount: string;
  // Tool — states
  working: string;
  idle: string;
  idleResult: string;
  errorTitle: string;
  retry: string;
  fileTooLarge: string;
  emptyInput: string;
  notAFile: string;
  // Footer / chrome
  footerNote: string;
  navPricing: string;
  menuOpen: string;
  menuClose: string;
  // Paywall cards
  waitOfferTitle: string;
  waitOfferBody: string;
  offerTitle: string;
  offerBullets: string[];
  offerTerms: string;
  offerButton: string;
  offerSecondary: string;
  limitFree: string;
  limitPaid: string;
  limitWorkaround: string;
  notNow: string;
};

const strings: Record<UiLanguage, UiStrings> = {
  en: {
    skipToContent: "Skip to content",
    brandTagline: "Count sentences, words and characters — right now, in your browser.",
    chooseFile: "Choose a text file",
    chooseFileHint: "or drop one here",
    dropHint: "or drop a file here",
    useSample: "Try a sample text",
    useSampleShort: "Try a sample",
    clearText: "Clear",
    runText: "Count now",
    runEmpty: "Count now",
    runNotReady: "Add some text first",
    inputLabel: "Paste your text",
    inputHint: "Nothing leaves this page — the count runs here, on your device.",
    optionsLabel: "What to measure",
    optionsHint: "",
    optionReadability: "Readability",
    optionLongSentences: "Long sentences",
    optionLongSentencesHint: "",
    countSentences: "Sentences",
    countWords: "Words",
    countCharacters: "Characters",
    countParagraphs: "Paragraphs",
    averageSentenceLength: "Average sentence length",
    readingEase: "Reading ease",
    readingGrade: "Grade level",
    longSentenceCount: "Long sentences",
    working: "Counting…",
    idle: "Ready",
    idleResult: "Your counts will appear here.",
    errorTitle: "That did not work",
    retry: "Try again",
    fileTooLarge: "That file is too large. Paste the text instead, or use a smaller file.",
    emptyInput: "Add some text to count.",
    notAFile: "That is not a text file. Try a .txt or .md file, or paste your text.",
    footerNote: "Counts run in your browser. Nothing is uploaded.",
    navPricing: "Pricing",
    menuOpen: "Open menu",
    menuClose: "Close menu",
    waitOfferTitle: "Waiting on your count?",
    waitOfferBody: "Pro adds comparing up to 5 documents and 100 custom reports a month.",
    offerTitle: "You have hit the free limit",
    offerBullets: ["Compare up to 5 documents side by side", "Build up to 100 custom reports a month", "Commercial use included"],
    offerTerms: "$7/month · renewed monthly · cancel anytime",
    offerButton: "Get Pro — $7/month",
    offerSecondary: "See what Pro includes",
    limitFree: "Free plan",
    limitPaid: "Pro plan",
    limitWorkaround: "Trim the text and count again.",
    notNow: "Not now",
  },
  zh: {
    skipToContent: "跳到正文",
    brandTagline: "在浏览器里数句子、词和字符——立刻开始。",
    chooseFile: "选择文本文件",
    chooseFileHint: "或把文件拖到这里",
    dropHint: "或把文件拖到这里",
    useSample: "试用示例文本",
    useSampleShort: "试用示例",
    clearText: "清空",
    runText: "开始统计",
    runEmpty: "开始统计",
    runNotReady: "先粘贴文本",
    inputLabel: "粘贴你的文本",
    inputHint: "文字不会离开这一页——统计在你的设备上完成。",
    optionsLabel: "要统计什么",
    optionsHint: "",
    optionReadability: "可读性",
    optionLongSentences: "长句",
    optionLongSentencesHint: "",
    countSentences: "句子",
    countWords: "词",
    countCharacters: "字符",
    countParagraphs: "段落",
    averageSentenceLength: "平均句长",
    readingEase: "阅读易度",
    readingGrade: "年级水平",
    longSentenceCount: "长句",
    working: "统计中…",
    idle: "就绪",
    idleResult: "统计结果会显示在这里。",
    errorTitle: "出了点问题",
    retry: "重试",
    fileTooLarge: "文件太大。请直接粘贴文本，或用小一点的文件。",
    emptyInput: "先添加要统计的文本。",
    notAFile: "这不是文本文件。试试 .txt 或 .md 文件，或直接粘贴文本。",
    footerNote: "统计在浏览器中完成，不上传任何内容。",
    navPricing: "定价",
    menuOpen: "打开菜单",
    menuClose: "关闭菜单",
    waitOfferTitle: "统计还在进行？",
    waitOfferBody: "Pro 增加最多 5 份文档对比和每月 100 份自定义报告。",
    offerTitle: "你已达到免费额度",
    offerBullets: ["并排对比最多 5 份文档", "每月生成最多 100 份自定义报告", "包含商业使用许可"],
    offerTerms: "$7/月 · 按月续费 · 可随时取消",
    offerButton: "升级到 Pro",
    offerSecondary: "查看 Pro 包含什么",
    limitFree: "免费版",
    limitPaid: "Pro 版",
    limitWorkaround: "缩短文本后重新统计。",
    notNow: "暂不",
  },
  es: {
    skipToContent: "Ir al contenido",
    brandTagline: "Cuenta oraciones, palabras y caracteres — al instante, en tu navegador.",
    chooseFile: "Elegir archivo de texto",
    chooseFileHint: "o arrástralo aquí",
    dropHint: "o arrastra un archivo aquí",
    useSample: "Probar un texto de ejemplo",
    useSampleShort: "Probar ejemplo",
    clearText: "Borrar",
    runText: "Contar ahora",
    runEmpty: "Contar ahora",
    runNotReady: "Añade algo de texto",
    inputLabel: "Pega tu texto",
    inputHint: "Nada sale de esta página — el conteo se hace aquí, en tu dispositivo.",
    optionsLabel: "Qué medir",
    optionsHint: "",
    optionReadability: "Legibilidad",
    optionLongSentences: "Oraciones largas",
    optionLongSentencesHint: "",
    countSentences: "Oraciones",
    countWords: "Palabras",
    countCharacters: "Caracteres",
    countParagraphs: "Párrafos",
    averageSentenceLength: "Longitud media de oración",
    readingEase: "Facilidad de lectura",
    readingGrade: "Nivel educativo",
    longSentenceCount: "Oraciones largas",
    working: "Contando…",
    idle: "Listo",
    idleResult: "Tus conteos aparecerán aquí.",
    errorTitle: "Algo salió mal",
    retry: "Intentar de nuevo",
    fileTooLarge: "Ese archivo es demasiado grande. Pega el texto o usa uno más pequeño.",
    emptyInput: "Añade texto para contar.",
    notAFile: "Eso no es un archivo de texto. Prueba un .txt o .md, o pega tu texto.",
    footerNote: "El conteo se hace en tu navegador. No se sube nada.",
    navPricing: "Precios",
    menuOpen: "Abrir menú",
    menuClose: "Cerrar menú",
    waitOfferTitle: "Esperando tu conteo?",
    waitOfferBody: "Pro añade la comparación de hasta 5 documentos y 100 informes personalizados al mes.",
    offerTitle: "Has alcanzado el límite gratuito",
    offerBullets: ["Compara hasta 5 documentos lado a lado", "Genera hasta 100 informes personalizados al mes", "Incluye uso comercial"],
    offerTerms: "$7/mes · renovación mensual · cancela cuando quieras",
    offerButton: "Desbloquear Pro",
    offerSecondary: "Ver qué incluye Pro",
    limitFree: "Plan gratuito",
    limitPaid: "Plan Pro",
    limitWorkaround: "Recorta el texto y vuelve a contar.",
    notNow: "Ahora no",
  },
  fr: {
    skipToContent: "Aller au contenu",
    brandTagline: "Comptez les phrases, les mots et les caractères — tout de suite, dans votre navigateur.",
    chooseFile: "Choisir un fichier texte",
    chooseFileHint: "ou glissez-le ici",
    dropHint: "ou glissez un fichier ici",
    useSample: "Essayer un texte d'exemple",
    useSampleShort: "Essayer un exemple",
    clearText: "Effacer",
    runText: "Compter",
    runEmpty: "Compter",
    runNotReady: "Ajoutez du texte",
    inputLabel: "Collez votre texte",
    inputHint: "Rien ne quitte cette page — le compte se fait ici, sur votre appareil.",
    optionsLabel: "Ce que vous mesurez",
    optionsHint: "",
    optionReadability: "Lisibilité",
    optionLongSentences: "Phrases longues",
    optionLongSentencesHint: "",
    countSentences: "Phrases",
    countWords: "Mots",
    countCharacters: "Caractères",
    countParagraphs: "Paragraphes",
    averageSentenceLength: "Longueur moyenne des phrases",
    readingEase: "Facilité de lecture",
    readingGrade: "Niveau scolaire",
    longSentenceCount: "Phrases longues",
    working: "Comptage…",
    idle: "Prêt",
    idleResult: "Vos comptes apparaîtront ici.",
    errorTitle: "Quelque chose a échoué",
    retry: "Réessayer",
    fileTooLarge: "Ce fichier est trop grand. Collez le texte ou utilisez un fichier plus petit.",
    emptyInput: "Ajoutez du texte à compter.",
    notAFile: "Ce n'est pas un fichier texte. Essayez un .txt ou .md, ou collez votre texte.",
    footerNote: "Le compte se fait dans votre navigateur. Rien n'est envoyé.",
    navPricing: "Tarifs",
    menuOpen: "Ouvrir le menu",
    menuClose: "Fermer le menu",
    waitOfferTitle: "Attente sur votre compte ?",
    waitOfferBody: "Pro ajoute la comparaison jusqu'à 5 documents et 100 rapports personnalisés par mois.",
    offerTitle: "Vous avez atteint la limite gratuite",
    offerBullets: ["Comparez jusqu'à 5 documents côte à côte", "Générez jusqu'à 100 rapports personnalisés par mois", "Usage commercial inclus"],
    offerTerms: "$7/mois · renouvellement mensuel · annulez à tout moment",
    offerButton: "Débloquer Pro",
    offerSecondary: "Voir ce que Pro inclut",
    limitFree: "Plan gratuit",
    limitPaid: "Plan Pro",
    limitWorkaround: "Raccourcissez le texte et recomptez.",
    notNow: "Pas maintenant",
  },
  de: {
    skipToContent: "Zum Inhalt springen",
    brandTagline: "Zählen Sie Sätze, Wörter und Zeichen — sofort, in Ihrem Browser.",
    chooseFile: "Textdatei wählen",
    chooseFileHint: "oder hier ablegen",
    dropHint: "oder Datei hier ablegen",
    useSample: "Beispieltext ausprobieren",
    useSampleShort: "Beispiel",
    clearText: "Löschen",
    runText: "Jetzt zählen",
    runEmpty: "Jetzt zählen",
    runNotReady: "Text hinzufügen",
    inputLabel: "Text einfügen",
    inputHint: "Nichts verlässt diese Seite — die Zählung läuft hier, auf Ihrem Gerät.",
    optionsLabel: "Was gemessen wird",
    optionsHint: "",
    optionReadability: "Lesbarkeit",
    optionLongSentences: "Lange Sätze",
    optionLongSentencesHint: "",
    countSentences: "Sätze",
    countWords: "Wörter",
    countCharacters: "Zeichen",
    countParagraphs: "Absätze",
    averageSentenceLength: "Durchschnittliche Satzlänge",
    readingEase: "Lesefreundlichkeit",
    readingGrade: "Klassenstufe",
    longSentenceCount: "Lange Sätze",
    working: "Zähle…",
    idle: "Bereit",
    idleResult: "Ihre Zahlen erscheinen hier.",
    errorTitle: "Etwas ist schiefgelaufen",
    retry: "Erneut versuchen",
    fileTooLarge: "Diese Datei ist zu groß. Fügen Sie den Text ein oder nehmen Sie eine kleinere Datei.",
    emptyInput: "Text zum Zählen hinzufügen.",
    notAFile: "Das ist keine Textdatei. Versuchen Sie eine .txt- oder .md-Datei oder fügen Sie Ihren Text ein.",
    footerNote: "Die Zählung läuft in Ihrem Browser. Nichts wird hochgeladen.",
    navPricing: "Preise",
    menuOpen: "Menü öffnen",
    menuClose: "Menü schließen",
    waitOfferTitle: "Warten auf Ihre Zählung?",
    waitOfferBody: "Pro bietet den Vergleich von bis zu 5 Dokumenten und 100 individuelle Berichte pro Monat.",
    offerTitle: "Sie haben das Gratislimit erreicht",
    offerBullets: ["Bis zu 5 Dokumente nebeneinander vergleichen", "Bis zu 100 individuelle Berichte pro Monat", "Kommerzielle Nutzung inklusive"],
    offerTerms: "$7/Monat · monatlich verlängert · jederzeit kündbar",
    offerButton: "Pro freischalten",
    offerSecondary: "Ansehen, was Pro enthält",
    limitFree: "Gratis-Tarif",
    limitPaid: "Pro-Tarif",
    limitWorkaround: "Text kürzen und neu zählen.",
    notNow: "Jetzt nicht",
  },
};

export function uiStringsFor(language: UiLanguage = "en"): UiStrings {
  return strings[language] ?? strings.en;
}

export type UiStringsType = UiStrings;

export default strings;
