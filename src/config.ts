// 가족 공유용 클라우드(Supabase) 주소와 공개 키입니다.
// 둘 다 앱 안에 들어가도 되는 공개용 값이에요. (데이터는 supabase/schema.sql 의 규칙으로 가족만 볼 수 있게 잠겨 있어요)
// 비어 있으면 가족 공유 없이 휴대폰 안에만 저장합니다.
export const SUPABASE_URL = 'https://khsikiybnbpyneynrlne.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_0DPM8BzNdRfgrfFdJPBYag_IUTa4NN6';

// 구독 결제(RevenueCat)의 안드로이드 공개 키입니다. (RevenueCat 대시보드 → API keys → Google Play, goog_ 로 시작)
// 비어 있으면 시험용 앱에서만 '테스트 모드'로 프리미엄을 켜 볼 수 있고, 스토어용 앱에서는 구독을 살 수 없어요.
export const REVENUECAT_ANDROID_KEY = 'goog_igzNDeqbjDMxjVIobptdJxpPTft';
/** RevenueCat 에서 만든 권한(Entitlement) 이름 */
export const PREMIUM_ENTITLEMENT = 'premium';

// 앱 정보 화면과 결제 화면에 나오는 주소
export const PRIVACY_URL = 'https://moalab-web.web.app/kkomulnote/privacy.html';
/** 상호, 대표자, 사업자등록번호, 통신판매업 신고번호가 있는 회사 홈페이지 */
export const COMPANY_URL = 'https://moalab-web.web.app';
export const CONTACT_EMAIL = 'moalab.apps@gmail.com';
