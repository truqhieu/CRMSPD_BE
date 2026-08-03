/** Nguồn kênh marketing chuẩn GĐ1 (CSKH Trực page). */
export const CHANNEL_SOURCES = [
  'FB VMSPD',
  'FB BS BẢO',
  'FB BS TUẤN',
  'TIKTOK BS BẢO',
  'Nhập tay',
] as const;

export type ChannelSource = (typeof CHANNEL_SOURCES)[number];

export const LEAD_TAG_OPTIONS = [
  { code: 'APPOINTMENT', name: 'Hẹn lịch' },
  { code: 'POTENTIAL', name: 'Tiềm năng' },
  { code: 'REF_HIGH_COST', name: 'Tham khảo - chi phí cao' },
  { code: 'REF_MANY_PLACES', name: 'Tham khảo - đã chữa nhiều nơi' },
  { code: 'NO_CONNECT', name: 'Không kết nối' },
  { code: 'NO_NEED', name: 'Chưa có nhu cầu' },
  { code: 'FAR_AWAY', name: 'Ở xa' },
  { code: 'SPAM', name: 'Spam' },
  { code: 'WRONG_NUMBER', name: 'Sai số' },
] as const;

export const CANCEL_REASONS = [
  'Khách bận',
  'Sai SĐT',
  'Đổi ý',
  'Không liên lạc được',
  'Khác',
] as const;

export const NO_PURCHASE_REASONS = [
  'Giá cao',
  'Chưa phù hợp',
  'Hỏi gia đình',
  'Đã mua chỗ khác',
  'Khác',
] as const;

export const PRODUCTS = [
  'Gói 5 buổi',
  'Gói 10 buổi',
  'Gói 20 buổi',
  'Gói trị liệu cột sống',
  'Khác',
] as const;

export const DISEASE_OPTIONS = [
  'Đau lưng',
  'Đau cổ vai gáy',
  'Thoát vị đĩa đệm',
  'Xương khớp',
  'Thoái hóa khớp',
] as const;

export const PROVINCE_OPTIONS = [
  'Hà Nội',
  'TP.HCM',
  'Đà Nẵng',
  'Nam Định',
  'Hải Phòng',
  'Hưng Yên',
  'Bắc Ninh',
] as const;
