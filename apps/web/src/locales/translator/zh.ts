import type translatorVi from './vi';

const translatorZh: typeof translatorVi = {
  translator: {
    title: '翻译',
    subtitle: '越南语 ⇄ 中文，边输入边翻译，整句整段都可以。',
    auto: '检测语言',
    detected: '{{lang}}（自动检测）',
    lang: { vi: '越南语', zh: '中文' },
    swap: '互换语言',
    placeholder: '输入或粘贴要翻译的文字…',
    resultPlaceholder: '译文',
    translating: '正在翻译…',
    clear: '清除文字',
    copy: '复制',
    copied: '已复制译文',
    listen: '朗读',
    pinyin: '拼音',
    simplified: '简体',
    traditional: '繁體',
    chars: '{{count}}/{{max}} 字',
    tooLong: '文字超过 {{max}} 字，请分段翻译。',
    machine: '机器翻译 · {{engine}}',
    machineHint: '机器翻译可能不准确，重要内容请对照词典。',
    engine: { claude: 'Claude', google: 'Google Cloud Translation' },
    notConfigured: '翻译功能尚未开启',
    notConfiguredBody: '管理员需要在 API 服务器的环境变量中设置 ANTHROPIC_API_KEY（Claude）或 GOOGLE_TRANSLATE_API_KEY（Google Cloud Translation）。',
    statsMoved: '复习统计现在在“闪卡”里。',
    openStats: '查看统计',
    errors: {
      translate_daily_limit: '今天的翻译次数已用完，请明天再来。',
      translate_unavailable: '服务器上的翻译密钥无效。',
      translate_not_configured: '服务器尚未开启翻译功能。',
      ai_busy: '翻译服务繁忙，请一分钟后再试。',
      ai_refused: 'AI 拒绝翻译这段文字。',
      ai_unavailable: '服务器上的 AI 密钥无效。',
      generic: '翻译失败，请重试。',
    },
    retry: '重试',
  },
};

export default translatorZh;
