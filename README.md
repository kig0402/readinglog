# 독서로그 (ReadingLog)

삼성 갤럭시 S25 화면 비율과 한 손 조작에 최적화된 개인 맞춤형 독서 관리 앱입니다.

## 고정 주소 및 패키지 정보
- **웹 앱(고정 URL):** https://kig0402.github.io/readinglog/
- **최신 Android APK (고정 다운로드 URL):** https://github.com/kig0402/readinglog/releases/download/latest-apk/readinglog.apk
- **Android 패키지명(`applicationId`):** `com.ilgu.readinglog`
- **업데이트 방식:** 고정 릴리스 서명키 + 빌드별 `versionCode` 자동 증가 (기존 앱 삭제 없이 덮어쓰기 업데이트 가능)

## 주요 기능
1. **3탭 네비게이션:** `독서중`(병렬 독서) · `캘린더`(월간/연간 통계, 캘린더/목록 뷰, 다중 필터) · `보관함`(전체/완독/중도포기 별도보기, 본문·AI 기록 통합 검색)
2. **예스24 Open API + Google Books 보조 검색:** Android 네이티브 HTTP 브릿지(CORS 완전 우회)로 예스24 도서 검색·상세·목차 자동 입력을 지원하며, API 키 없이도 Google Books로 즉시 도서 검색 가능
3. **문학 / 비문학 전용 워크스페이스:**
   - 문학: 등장인물 카드, 주요 사건 로그, 전체 줄거리, 나의 감상, 밑줄, AI 작품 토론
   - 비문학: 불러온 목차 Gemini 정제 / 카메라·이미지 Gemini Vision OCR, 아코디언 챕터별 요약·단상, 최종 전체 요약, 밑줄, AI 종합 검토
4. **중도포기 기록 보존 & 복귀:** 포기일·중단 지점·포기 사유·선택 별점 보존 및 [다시 읽기] 원클릭 복귀
5. **Firebase 실시간 동기화 & JSON 백업/복원:** 기존 `하루todo` 프로젝트(`harutodo-bf5c7`)의 `haru_users/{uid}/reading_*` 전용 컬렉션으로 완전 분리 동기화(API 키 포함)
