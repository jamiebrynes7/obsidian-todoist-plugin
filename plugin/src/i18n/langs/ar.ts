import type { Translations } from "@/i18n/translation";
import type { DeepPartial } from "@/utils/types";

const HUNDRED = 100;
const FEW_MIN = 3;
const FEW_MAX = 10;

// Arabic number agreement for counted nouns (hours and minutes).
const countText = (
  n: number,
  one: string,
  two: string,
  fewForm: string,
  manyForm: string,
): string => {
  const rest = n % HUNDRED;

  if (n === 1) {
    return one;
  }
  if (n === 2) {
    return two;
  }
  if (rest >= FEW_MIN && rest <= FEW_MAX) {
    return `${n} ${fewForm}`;
  }
  return `${n} ${manyForm}`;
};

const hoursText = (n: number) => countText(n, "ساعة واحدة", "ساعتان", "ساعات", "ساعة");
const minutesText = (n: number) => countText(n, "دقيقة واحدة", "دقيقتان", "دقائق", "دقيقة");

export const ar: DeepPartial<Translations> = {
  notices: {
    migrationFailed: "فشل تطبيق عمليات الترحيل. راجع وحدة التحكم لمزيد من التفاصيل.",
  },
  settings: {
    general: {
      header: "عام",
      links: {
        label: "الروابط",
        docsButtonLabel: "التوثيق",
        feedbackButtonLabel: "الملاحظات",
        donateButtonLabel: "تبرّع",
      },
      apiToken: {
        label: "رمز API",
        description: "رمز Todoist API المستخدم لجلب المهام",
        buttonLabel: "إعداد",
      },
      tokenStorage: {
        label: "تخزين الرمز",
        description: "المكان الذي تحفظ فيه الإضافة رمز Todoist API الخاص بك",
        options: {
          secrets: "أسرار Obsidian",
          file: "في ملف",
        },
      },
    },
    autoRefresh: {
      header: "التحديث التلقائي",
      toggle: {
        label: "تفعيل التحديث التلقائي",
        description: "تحديد ما إذا كان يجب تحديث الاستعلامات تلقائيًا كل فترة زمنية",
      },
      interval: {
        label: "فترة التحديث التلقائي",
        description: "الفترة الزمنية، بالثواني، التي تُحدَّث بها الاستعلامات تلقائيًا بشكل افتراضي",
      },
    },
    rendering: {
      header: "العرض",
      taskFadeAnimation: {
        label: "تفعيل حركة تلاشي المهام",
        description: "تحديد ما إذا كانت المهام تظهر وتختفي بتلاشٍ عند إنشائها أو إكمالها",
      },
      dateIcon: {
        label: "تفعيل أيقونة التواريخ",
        description: "تحديد ما إذا كانت التواريخ المعروضة تتضمن أيقونة",
      },
      projectIcon: {
        label: "تفعيل أيقونة المشروع والقسم",
        description: "تحديد ما إذا كانت المشاريع والأقسام المعروضة تتضمن أيقونة",
      },
      labelsIcon: {
        label: "تفعيل أيقونة التسمية",
        description: "تحديد ما إذا كانت التسميات المعروضة تتضمن أيقونة",
      },
    },
    taskCreation: {
      header: "إنشاء المهام",
      wrapLinksInParens: {
        label: "إضافة أقواس لروابط الصفحات",
        description:
          "عند التفعيل، تُحاط روابط صفحات Obsidian بأقواس في مهام Todoist المنشأة من الأمر",
      },
      addTaskButtonAddsPageLink: {
        label: "زر إضافة مهمة يضيف رابط الصفحة",
        description:
          "عند التفعيل، يضيف زر إضافة مهمة المضمّن في الاستعلامات رابطًا للصفحة إلى المهمة في المكان المحدد",
        options: {
          off: "معطّل",
          description: "وصف المهمة",
          content: "اسم المهمة",
        },
      },
      defaultDueDate: {
        label: "تاريخ الاستحقاق الافتراضي",
        description: "تاريخ الاستحقاق الافتراضي عند إنشاء مهام جديدة",
        options: {
          none: "بدون افتراضي",
        },
      },
      defaultProject: {
        label: "المشروع الافتراضي",
        description: "المشروع الافتراضي عند إنشاء مهام جديدة",
        placeholder: "اختر مشروعًا",
        noDefault: "صندوق الوارد",
        deletedWarning: "هذا المشروع لم يعد موجودًا",
        deleted: "محذوف",
      },
      defaultLabels: {
        label: "التسميات الافتراضية",
        description: "التسميات التي تُطبَّق افتراضيًا عند إنشاء مهام جديدة",
        buttonAddLabel: "إضافة تسمية",
        buttonNoAvailableLabels: "لا توجد تسميات متاحة",
        noLabels: "لم تُضبط أي تسميات",
        deletedWarning: "هذه التسمية لم تعد موجودة",
        deleted: "محذوفة",
      },
      defaultAddTaskAction: {
        label: "إجراء إضافة المهمة الافتراضي",
        description: "الإجراء الافتراضي عند النقر على زر إضافة مهمة",
        options: {
          add: "إضافة مهمة",
          addCopyApp: "إضافة مهمة ونسخ الرابط (التطبيق)",
          addCopyWeb: "إضافة مهمة ونسخ الرابط (الويب)",
        },
      },
    },
    advanced: {
      header: "متقدم",
      debugLogging: {
        label: "تفعيل سجل التصحيح",
        description: "تحديد ما إذا كان يجب تفعيل سجل التصحيح",
      },
      buildStamp: {
        label: "بصمة الإصدار",
        description: "بصمة إصدار هذه الإضافة",
      },
    },
    deprecation: {
      warningMessage: "هذا الإعداد مهجور وسيُزال في إصدار قادم.",
    },
  },
  createTaskModal: {
    loadingMessage: "جارٍ تحميل بيانات Todoist...",
    successNotice: "تم إنشاء المهمة بنجاح",
    errorNotice: "فشل إنشاء المهمة",
    taskNamePlaceholder: "اسم المهمة",
    descriptionPlaceholder: "الوصف",
    appendedLinkToContentMessage: "سيُضاف رابط هذه الصفحة إلى اسم المهمة",
    appendedLinkToDescriptionMessage: "سيُضاف رابط هذه الصفحة إلى وصف المهمة",
    cancelButtonLabel: "إلغاء",
    addTaskButtonLabel: "إضافة مهمة",
    addTaskAndCopyAppLabel: "إضافة مهمة ونسخ الرابط (التطبيق)",
    addTaskAndCopyWebLabel: "إضافة مهمة ونسخ الرابط (الويب)",
    actionMenuLabel: "قائمة إجراءات إضافة المهمة",
    linkCopiedNotice: "تم إنشاء المهمة ونسخ الرابط إلى الحافظة",
    linkCopyFailedNotice: "تم إنشاء المهمة، لكن فشل نسخ الرابط إلى الحافظة",
    failedToFindInboxNotice: "خطأ: تعذر العثور على مشروع صندوق الوارد",
    defaultProjectDeletedNotice: (projectName: string) =>
      `المشروع الافتراضي "${projectName}" لم يعد موجودًا. سيُستخدم صندوق الوارد بدلًا منه.`,
    defaultLabelsDeletedNotice: (labelNames: string) =>
      `التسميات الافتراضية لم تعد موجودة: ${labelNames}. ستُتجاهل التسميات المحذوفة.`,
    dateSelector: {
      buttonLabel: "تعيين تاريخ الاستحقاق",
      dialogLabel: "محدد تاريخ الاستحقاق",
      suggestionsLabel: "اقتراحات تاريخ الاستحقاق",
      datePickerLabel: "تاريخ المهمة",
      emptyDate: "تاريخ الاستحقاق",
      noDate: "بدون تاريخ",
      timeDialog: {
        timeLabel: "الوقت",
        saveButtonLabel: "حفظ",
        cancelButtonLabel: "إلغاء",
        durationLabel: "المدة",
        noDuration: "بدون مدة",
        duration: (minutes: number) => {
          const hours = Math.floor(minutes / 60);
          const mins = minutes % 60;

          if (hours === 0) {
            return minutesText(mins);
          }

          if (mins === 0) {
            return hoursText(hours);
          }

          return `${hoursText(hours)} و${minutesText(mins)}`;
        },
      },
    },
    deadlineSelector: {
      buttonLabel: "تعيين الموعد النهائي",
      dialogLabel: "محدد الموعد النهائي",
      suggestionsLabel: "اقتراحات الموعد النهائي",
      datePickerLabel: "تاريخ الموعد النهائي",
      placeholder: "الموعد النهائي",
      noDeadline: "بدون موعد نهائي",
    },
    labelSelector: {
      buttonLabel: "تعيين التسميات",
      buttonText: (num: number) => {
        return `التسميات (${num})`;
      },
      labelOptionsLabel: "خيارات التسمية",
    },
    prioritySelector: {
      buttonLabel: "تعيين الأولوية",
      optionsLabel: "خيارات أولوية المهمة",
      p1: "الأولوية 1",
      p2: "الأولوية 2",
      p3: "الأولوية 3",
      p4: "الأولوية 4",
    },
    projectSelector: {
      buttonLabel: "تعيين المشروع",
      selectorLabel: "محدد المشروع",
      optionsLabel: "خيارات المشروع",
      search: {
        label: "تصفية المشاريع",
        placeholder: "اكتب اسم مشروع",
      },
    },
    optionsSelector: {
      buttonLabel: "تعيين الخيارات",
      optionsLabel: "خيارات المهمة",
      addLinkToContent: "إضافة الرابط إلى الاسم",
      addLinkToDescription: "إضافة الرابط إلى الوصف",
      doNotAddLink: "عدم إضافة رابط",
    },
  },
  onboardingModal: {
    failureNoticeMessage: "فشل حفظ رمز API",
    explainer:
      "لاستخدام هذه الإضافة، عليك تزويدنا برمز Todoist API الخاص بك. يتيح لنا ذلك قراءة البيانات من حسابك في Todoist وكتابتها فيه.",
    todoistGuideHint: {
      before: "يمكنك اتباع ",
      linkText: "دليل Todoist",
      after: " للعثور على رمز API الخاص بك.",
    },
    tokenInputLabel: "رمز API",
    submitButtonLabel: "حفظ",
    pasteButtonLabel: "لصق من الحافظة",
  },
  query: {
    displays: {
      empty: {
        label: "لم يُرجع الاستعلام أي مهام",
      },
      error: {
        header: "خطأ",
        badRequest: "رفضت Todoist API الطلب. يرجى التحقق من صحة عامل التصفية.",
        unauthorized:
          "طلب Todoist API يفتقد بيانات الاعتماد أو أنها غير صحيحة. يرجى التحقق من رمز API في الإعدادات.",
        serverError:
          "أرجعت Todoist API خطأً. يرجى الاطلاع على صفحة حالة Todoist: https://status.todoist.net/ ثم المحاولة لاحقًا.",
        unknown: "حدث خطأ غير معروف. يرجى مراجعة وحدة التحكم في أدوات المطور لمزيد من المعلومات",
      },
      parsingError: {
        header: "خطأ: فشل تحليل الاستعلام",
        unknownErrorMessage:
          "حدث خطأ غير معروف. يرجى مراجعة وحدة التحكم في أدوات المطور لمزيد من المعلومات",
      },
    },
    contextMenu: {
      completeTaskLabel: "إكمال المهمة",
      openTaskInAppLabel: "فتح المهمة في Todoist (التطبيق)",
      openTaskInBrowserLabel: "فتح المهمة في Todoist (الويب)",
    },
    failedCloseMessage: "فشل إغلاق المهمة",
    filterError: {
      expectedTerm: "كان متوقعًا مصطلح تصفية",
      unclosedParenthesis: "قوس غير مغلق",
      unexpectedCloseParenthesis: "قوس إغلاق غير متوقع",
      expectedOperator: "كان متوقعًا '&' أو '|'",
      commaList: "قوائم عوامل التصفية المفصولة بفواصل غير مدعومة",
      danglingEscape: "كان متوقعًا حرف بعد '\\'",
      unknownTerm: (term: string) => `مصطلح تصفية غير معروف '${term}'`,
      expectedName: (prefix: string) => `كان متوقعًا اسم بعد '${prefix}'`,
      expectedSearchWords: "كانت متوقعة كلمات بعد 'search:'",
      expectedDate: (prefix: string) => `كان متوقعًا تاريخ بعد '${prefix}'`,
      unsupportedDatePhrase: (phrase: string) => `عبارة تاريخ غير مدعومة '${phrase}'`,
    },
    header: {
      errorPostfix: "(خطأ)",
      refreshTooltip: {
        lastRefreshed: (datetime: string) => `آخر تحديث: ${datetime}`,
        notRefreshed: "لم يُنفَّذ الاستعلام بعد",
      },
    },
    warning: {
      header: "تحذيرات",
      jsonQuery:
        "هذا الاستعلام مكتوب بصيغة JSON. هذه الصيغة مهجورة وستُزال في إصدار قادم. يرجى استخدام YAML بدلًا منها.",
      unknownKey: (key: string) =>
        `تم العثور على مفتاح استعلام غير متوقع '${key}'. هل هو خطأ إملائي؟`,
      dueAndTime: "تم تعيين خياري العرض 'due' و'time' معًا. سيُتجاهل الخيار 'time' عند وجود 'due'.",
      projectAndSection:
        "تم تعيين خياري العرض 'project' و'section' معًا. سيُتجاهل الخيار 'section' عند وجود 'project'.",
    },
    groupedHeaders: {
      noDueDate: "بدون تاريخ استحقاق",
      overdue: "متأخرة",
    },
  },
  commands: {
    sync: "المزامنة مع Todoist",
    addTask: "إضافة مهمة",
    addTaskPageContent: "إضافة مهمة مع الصفحة الحالية في اسم المهمة",
    addTaskPageDescription: "إضافة مهمة مع الصفحة الحالية في وصف المهمة",
  },
  tokenValidation: {
    emptyTokenError: "يجب ألا يكون رمز API فارغًا",
    invalidTokenError: "عذرًا! Todoist لا يتعرف على هذا الرمز. يرجى التحقق منه والمحاولة مرة أخرى!",
  },
  dates: {
    today: "اليوم",
    tomorrow: "غدًا",
    yesterday: "أمس",
    nextWeek: "الأسبوع القادم",
    lastWeekday: (weekday: string) => {
      return `${weekday} الماضي`;
    },
    dateTime: (date: string, time: string) => {
      return `${date} في ${time}`;
    },
    dateTimeDuration: (date: string, startTime: string, endTime: string) => {
      return `${date} في ${startTime} - ${endTime}`;
    },
    dateTimeDurationDifferentDays: (
      startDate: string,
      startTime: string,
      endDate: string,
      endTime: string,
    ): string => {
      return `${startDate} في ${startTime} - ${endDate} في ${endTime}`;
    },
    timeDuration: (startTime: string, endTime: string) => {
      return `${startTime} - ${endTime}`;
    },
    timeDurationDifferentDays: (startTime: string, endDate: string, endTime: string) => {
      return `${startTime} - ${endDate} في ${endTime}`;
    },
  },
};
