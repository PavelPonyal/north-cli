import type { SiteDictionary } from "./types.js";

export const ru: SiteDictionary = {
  localeName: "Русский",
  alternateLocaleName: "English",
  navigation: {
    home: "Главная",
    about: "О нас",
    product: "Продукт",
    faq: "FAQ",
    contact: "Контакты",
  },
  common: {
    brand: "North AI",
    productName: "north",
    agentName: "Atlas",
    commandLabel: "north run \"ship the refactor\"",
    homeKicker: "Терминальный coding-продукт для сильных solo-разработчиков и техлидов.",
    siteTagline: "North это shell. Atlas это агент внутри него.",
    primaryCta: "Начать trial",
    secondaryCta: "Смотреть продукт",
    tertiaryCta: "Войти",
    finalCta: "Создать аккаунт",
    languageLabel: "EN",
    footerNote: "Регистрация и billing живут на сайте, а ежедневная работа остаётся в north.",
  },
  meta: {
    home: {
      title: "North AI | north CLI и агент Atlas",
      description: "North это coding shell, а Atlas это агент внутри него. Регистрация на сайте, один вход в CLI, patch-first edits и managed trial.",
    },
    about: {
      title: "О North AI",
      description: "Как North AI строит terminal-native coding product для solo-разработчиков и техлидов.",
    },
    product: {
      title: "Продукт North AI",
      description: "Смотри, как north и Atlas соединяют shell workflows, managed auth, providers, billing и patch-first editing.",
    },
    faq: {
      title: "North AI FAQ",
      description: "Ответы про аккаунты North, trial, CLI login, providers и деплой продукта.",
    },
    contact: {
      title: "Контакты North AI",
      description: "Свяжитесь с North AI по вопросам продукта, поддержки, billing и безопасности.",
    },
  },
  home: {
    heroEyebrow: "north CLI + Atlas",
    heroTitle: "Coding shell, который ощущается как инструмент для реальной терминальной работы.",
    heroLead:
      "North держит регистрацию, billing и аккаунтное состояние на вебе, а Atlas работает внутри быстрого терминального интерфейса. В итоге продукт читает проект, вносит patch-first правки, показывает diff и оставляет контекст там, где разработчики действительно работают.",
    proof: [
      { value: "Patch-first", label: "Атомарные правки с undo-checkpoints" },
      { value: "Один вход", label: "Аккаунт на сайте и один north login в CLI" },
      { value: "15 trial credits", label: "Managed trial привязан к аккаунту и eligibility по железу" },
    ],
    showcase: [
      {
        eyebrow: "North shell",
        title: "Оставь командную строку центром тяжести.",
        body: "North даёт продуманный shell для coding-задач, а не случайный prompt box. Atlas понимает сессии, providers, slash-команды, recent workspaces и targeted verification.",
        bullets: [
          "Интерактивный shell и first-class one-shot команды",
          "Переключение provider/model прямо внутри сессии",
          "Trust-aware workspace flow и точечные проверки",
        ],
        mockup: "shell",
      },
      {
        eyebrow: "Managed trial и billing",
        title: "Держи регистрацию, trial-логику и plan state там, где пользователь этого ожидает.",
        body: "Signup происходит на сайте, а не внутри хрупкого терминального мастера. Trial balance, billing state и session sync остаются частью аккаунта, а CLI просто логинится один раз и работает дальше.",
        bullets: [
          "15 managed trial credits на первом eligible железе",
          "Стоимость моделей идёт от Claude Haiku 4.5 за 1 кредит до Claude Opus 4.6 за 4 кредита",
          "Баланс и plan state видны и на вебе, и в CLI",
        ],
        mockup: "billing",
      },
      {
        eyebrow: "North app",
        title: "Сделай веб-слой частью продукта, а не послесловием.",
        body: "Auth-страницы, device verification и onboarding используют ту же дизайн-систему, что и публичный сайт. Поэтому путь от первого впечатления до первого CLI login выглядит цельно.",
        bullets: [
          "Билингвальный публичный сайт и auth flow",
          "Device login и password login на одной модели аккаунта",
          "Чёткий путь: signup -> north login -> daily coding work",
        ],
        mockup: "auth",
      },
    ],
    operatorsTitle: "Продукт для тех, кто работает, а не наблюдает.",
    operatorsLead:
      "North концентрируется на рабочем цикле: понять репозиторий, внести patch, посмотреть diff, прогнать правильные проверки, удержать billing/account state в порядке и не выпадать из потока.",
    operators: [
      {
        title: "Repo-aware контекст",
        body: "Live workspace scan, git-aware контекст и точечное продолжение задачи вместо иллюзии, что каждый запрос начинается с нуля.",
      },
      {
        title: "Коммерческая поверхность продукта",
        body: "Signup, планы, trial state и аккаунтное состояние должны выглядеть как нормальный продукт, а не как набор env vars.",
      },
      {
        title: "Реальные workflow",
        body: "Сайт продаёт не абстрактный AI, а понятный цикл работы. Product page показывает shell, auth, billing и provider states, которые соответствуют системе.",
      },
    ],
    faqPreviewTitle: "Короткая версия",
    faqPreviewLead: "Пара вопросов, которые разработчики задают до установки.",
    faqPreview: [
      {
        question: "Где происходит signup?",
        answer: "На сайте. CLI один раз логинится и затем использует тот же managed account.",
      },
      {
        question: "Можно ли использовать внешние providers?",
        answer: "Да. Managed gateway, OpenAI-compatible и Claude-compatible режимы могут жить в одном продукте.",
      },
      {
        question: "Зачем отдельный веб-слой?",
        answer: "Потому что billing, auth, onboarding и trust messaging понятнее на вебе, чем внутри terminal-only потока.",
      },
    ],
    finalTitle: "Начни на сайте. Работай в терминале.",
    finalLead:
      "Создай аккаунт North, получи managed trial при eligible железе, затем залогинься один раз из CLI и держи остальной workflow внутри north.",
  },
  about: {
    heroEyebrow: "О North",
    heroTitle: "Мы строим coding-продукт с веб-слоем для аккаунта и терминальным execution loop.",
    heroLead:
      "North появился из простой мысли: серьёзному coding-agent продукту нужны обе части. Терминал, где идёт работа. И сайт, где живут trust, onboarding, billing и пользовательская память.",
    principles: [
      {
        title: "Developer-first поверхность",
        body: "Продукт строится вокруг настоящих coding-сессий, а не вокруг generic chatbot theatre. Отсюда diff, shell, provider control и быстрый workspace switching.",
      },
      {
        title: "Коммерческая ясность",
        body: "Signup, планы, trial status и account state должны вести себя как polished product. North оставляет эти вещи на вебе, где им и место.",
      },
      {
        title: "Осознанный ритм продукта",
        body: "Публичный сайт объясняет workflow, app занимается signup и verification, CLI исполняет задачи. У каждой поверхности есть чёткая роль.",
      },
    ],
    timeline: [
      {
        year: "v1",
        title: "north, Atlas, managed auth",
        body: "Запуск coding shell, one-time CLI login, managed trial credits, web signup и bilingual marketing surface.",
      },
      {
        year: "next",
        title: "Больше продуктовой точности",
        body: "Дожимаем session memory, release handling, docs и conversion path, не раздувая продукт до бессмысленной платформы.",
      },
      {
        year: "later",
        title: "Глубже в operator workflows",
        body: "Расширяем только проверенный loop: работа с repo, verification, review и accountable billing для серьёзных пользователей.",
      },
    ],
    closing:
      "North намеренно жёсткий в приоритетах: shell должен быть быстрым, веб-слой должен быть понятным, а весь опыт должен реально становиться daily-use инструментом.",
  },
  product: {
    heroEyebrow: "Продукт",
    heroTitle: "North это согласованная система, а не просто терминальная обёртка над моделью.",
    heroLead:
      "CLI, agent core, provider layer и hosted account surface делают разные работы. Такое разделение сохраняет продукт понятным для пользователя и поддерживаемым для команды.",
    modules: [
      {
        title: "north shell",
        body: "Интерактивные сессии, one-shot команды, slash-first управление и видимость provider/model/billing/session state прямо в рабочем интерфейсе.",
        bullets: [
          "Интерактивный shell плюс execution-команды",
          "Переключение workspace, trust state, diff preview, undo",
          "Provider и model state прямо в UI",
        ],
      },
      {
        title: "Atlas agent core",
        body: "Repo scan, patch-first edits, tool contracts и targeted verification живут в core, поэтому shell может оставаться сфокусированным на хорошем UX.",
        bullets: [
          "Git-aware workspace scan и patch apply",
          "Undo checkpoints и точечные проверки после правок",
          "Структурированные tools для fs, shell, git, web и MCP",
        ],
      },
      {
        title: "North account layer",
        body: "Сайт и auth flow берут на себя email signup, password login, device verification, trial enforcement, billing visibility и session sync.",
        bullets: [
          "Web-first signup и one-time CLI login",
          "Trial eligibility по hardware fingerprint",
          "Билингвальный публичный сайт и auth surfaces",
        ],
      },
    ],
    workflowTitle: "Типичный рабочий цикл",
    workflow: [
      "Создай аккаунт на сайте и посмотри условия managed trial.",
      "Выполни north login в терминале и подтверди device approval на вебе.",
      "Открой репозиторий, дай Atlas собрать контекст и внести patch-first правки с diff preview.",
      "Прогони точечные проверки, посмотри billing/model state и продолжай без выхода из shell.",
    ],
    surfacesTitle: "Поверхности, которые соответствуют workflow",
    surfacesLead:
      "Публичный сайт, auth, billing и CLI mockups отражают реальные части продукта, а не декоративные placeholder-иллюстрации.",
  },
  faq: {
    heroEyebrow: "FAQ",
    heroTitle: "Понятные ответы до установки.",
    heroLead: "North делает первый запуск прямым: узнал продукт на сайте, создал аккаунт на вебе, затем один раз вошёл в CLI.",
    items: [
      {
        question: "north это только терминальное приложение?",
        answer: "Нет. Терминал это execution surface, а signup, billing, trial state и хранение аккаунта живут на вебе.",
      },
      {
        question: "Почему auth на app.northai.ru?",
        answer: "Потому что password login, device approval и trial messaging гораздо понятнее на нормальной app-поверхности, чем внутри transient terminal screen.",
      },
      {
        question: "Что входит в free trial?",
        answer: "Новое eligible железо получает 15 managed trial credits. Claude Haiku 4.5 стоит 1, Claude Sonnet 4.5 стоит 2, Claude Sonnet 4.5 Thinking стоит 3, а Claude Opus 4.6 стоит 4 кредита за запрос.",
      },
      {
        question: "Можно использовать свои provider keys?",
        answer: "Да. North поддерживает managed gateway, OpenAI-compatible и Claude-compatible provider modes.",
      },
      {
        question: "Публичный сайт заменяет backend landing page?",
        answer: "Да. northai.ru становится отдельным site app, а app.northai.ru и api.northai.ru остаются на backend.",
      },
      {
        question: "Русский язык поддерживается?",
        answer: "Да. По умолчанию публичный сайт английский, а русский доступен под /ru и в соответствующем auth language toggle.",
      },
    ],
  },
  contact: {
    heroEyebrow: "Контакты",
    heroTitle: "Пиши в канал, который соответствует вопросу.",
    heroLead: "Поддержка, billing и security должны маршрутизироваться без хаоса. В v1 контактная поверхность остаётся простой и email-first.",
    cards: [
      {
        title: "Общие вопросы по продукту",
        body: "Вопросы про продукт, onboarding, roadmap и ранний доступ.",
        href: "mailto:northai.ru@gmail.com",
        label: "northai.ru@gmail.com",
        meta: "Лучший канал для продукта и партнёрств.",
      },
      {
        title: "Поддержка и billing",
        body: "Проблемы с signup, trial balance, billing state или CLI login.",
        href: "https://t.me/northaisupport",
        label: "@northaisupport",
        meta: "Пиши сюда первым, если сломан пользовательский flow.",
      },
      {
        title: "Безопасность",
        body: "Приватные сообщения по auth, account integrity или hosted service issues.",
        href: "mailto:northai.ru@gmail.com",
        label: "northai.ru@gmail.com",
        meta: "Для disclosure и чувствительных отчётов.",
      },
      {
        title: "Telegram в раннем доступе",
        body: "Telegram поддержка доступна выборочно для onboarding и pilot пользователей после регистрации.",
        meta: "Запроси доступ после создания аккаунта.",
      },
    ],
  },
  auth: {
    siteLabel: "North AI",
    eyebrow: "North account",
    registerTitle: "Создай аккаунт North",
    loginTitle: "Войди в North",
    registerLead:
      "Создай аккаунт через email, password и nickname. Trial credits выдаются только если этот hardware fingerprint ещё не получал trial.",
    loginLead:
      "Войди в аккаунт, который был создан на сайте. Device approval и CLI login работают с тем же account state.",
    bannerDefault: "Создай аккаунт North или войди, чтобы продолжить работу в Atlas.",
    bannerDevicePrefix: "Подтверди device code",
    bannerDeviceSuffix: "после входа или создания аккаунта.",
    backToSite: "На northai.ru",
    tabs: {
      register: "Создать аккаунт",
      login: "Войти",
    },
    pricingTitle: "Managed trial pricing",
    pricingLeadPrefix: "Новое eligible железо получает",
    pricingLeadSuffix: "managed trial credits. Managed-запросы списывают кредиты по весу модели.",
    labels: {
      nickname: "Никнейм",
      email: "Email",
      password: "Пароль",
    },
    buttons: {
      register: "Создать аккаунт North",
      login: "Войти в North",
    },
    hints: {
      register: "Trial будет выдан только если этот machine fingerprint ещё не получал его раньше.",
      login: "Используй тот же email и password, что и при первой регистрации.",
    },
    working: "Выполняется...",
    requestFailed: "Запрос не удался.",
    complete: "Авторизация North завершена. Можно возвращаться в терминал.",
    invalidDeviceCode: "Неверный device code",
  },
};
