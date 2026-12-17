/** Translator page strings. Merged into the main locale. */
const translatorVi = {
  translator: {
    title: 'Dịch',
    subtitle: 'Dịch tiếng Việt ⇄ tiếng Trung ngay khi bạn gõ, cả câu hay cả đoạn.',
    auto: 'Phát hiện ngôn ngữ',
    detected: '{{lang}} (tự phát hiện)',
    lang: { vi: 'Tiếng Việt', zh: 'Tiếng Trung' },
    swap: 'Đổi chiều dịch',
    placeholder: 'Nhập hoặc dán văn bản cần dịch…',
    resultPlaceholder: 'Bản dịch',
    translating: 'Đang dịch…',
    clear: 'Xóa văn bản',
    copy: 'Sao chép',
    copied: 'Đã sao chép bản dịch',
    listen: 'Nghe',
    pinyin: 'Pinyin',
    simplified: 'Giản thể',
    traditional: 'Phồn thể',
    chars: '{{count}}/{{max}} ký tự',
    tooLong: 'Văn bản dài quá {{max}} ký tự, hãy chia nhỏ để dịch.',
    machine: 'Dịch máy · {{engine}}',
    machineHint: 'Bản dịch do máy tạo ra, có thể chưa chính xác. Hãy kiểm tra lại với từ điển khi cần.',
    engine: { claude: 'Claude', google: 'Google Cloud Translation' },
    notConfigured: 'Trình dịch chưa được bật',
    notConfiguredBody:
      'Quản trị viên cần đặt ANTHROPIC_API_KEY (dịch bằng Claude) hoặc GOOGLE_TRANSLATE_API_KEY (Google Cloud Translation) trong biến môi trường của máy chủ API.',
    statsMoved: 'Thống kê ôn tập giờ nằm trong mục Thẻ ghi nhớ.',
    openStats: 'Xem thống kê',
    errors: {
      translate_daily_limit: 'Bạn đã dùng hết lượt dịch của hôm nay. Hãy quay lại vào ngày mai.',
      translate_unavailable: 'Khóa dịch trên máy chủ không hợp lệ.',
      translate_not_configured: 'Trình dịch chưa được bật trên máy chủ.',
      ai_busy: 'Dịch vụ dịch đang bận. Thử lại sau một phút.',
      ai_refused: 'AI từ chối dịch đoạn văn bản này.',
      ai_unavailable: 'Khóa AI trên máy chủ không hợp lệ.',
      generic: 'Không dịch được. Vui lòng thử lại.',
    },
    retry: 'Thử lại',
  },
};

export default translatorVi;
