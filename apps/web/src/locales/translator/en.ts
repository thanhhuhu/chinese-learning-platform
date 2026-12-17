import type translatorVi from './vi';

const translatorEn: typeof translatorVi = {
  translator: {
    title: 'Translate',
    subtitle: 'Vietnamese ⇄ Chinese as you type, whole sentences or paragraphs.',
    auto: 'Detect language',
    detected: '{{lang}} (detected)',
    lang: { vi: 'Vietnamese', zh: 'Chinese' },
    swap: 'Swap languages',
    placeholder: 'Type or paste text to translate…',
    resultPlaceholder: 'Translation',
    translating: 'Translating…',
    clear: 'Clear text',
    copy: 'Copy',
    copied: 'Translation copied',
    listen: 'Listen',
    pinyin: 'Pinyin',
    simplified: 'Simplified',
    traditional: 'Traditional',
    chars: '{{count}}/{{max}} characters',
    tooLong: 'The text is longer than {{max}} characters; split it to translate.',
    machine: 'Machine translation · {{engine}}',
    machineHint: 'Machine translation may be inaccurate. Check it against the dictionary when it matters.',
    engine: { claude: 'Claude', google: 'Google Cloud Translation' },
    notConfigured: 'The translator is not turned on',
    notConfiguredBody:
      'The administrator needs to set ANTHROPIC_API_KEY (Claude) or GOOGLE_TRANSLATE_API_KEY (Google Cloud Translation) in the API server environment.',
    statsMoved: 'Review statistics are now under Flashcards.',
    openStats: 'Open statistics',
    errors: {
      translate_daily_limit: 'You have used all of today\'s translations. Come back tomorrow.',
      translate_unavailable: 'The translation key on the server is not valid.',
      translate_not_configured: 'The translator is not turned on on the server.',
      ai_busy: 'The translation service is busy. Try again in a minute.',
      ai_refused: 'The AI declined to translate this text.',
      ai_unavailable: 'The AI key on the server is not valid.',
      generic: 'Could not translate. Please try again.',
    },
    retry: 'Try again',
  },
};

export default translatorEn;
